-- ============================================================
--  노진교회 — 재정 청구 권한: 부서 회계·위원장만 (2026-12-19)
--  목사님 말씀: "부서 회계들에게만 권한을 주고 회계, 위원장만 이 기능 쓸 수 있게 하자"
--  · member_links 에 claim_role(회계·위원장)·claim_dept(부서) 칸을 더한다.
--  · fin_can_claim() = 최고 운영자(담임목사) 또는 claim_role 이 '회계'·'위원장'인 사람.
--    → 영수증 올리기(receipt.html)·재정부 청구(claims.html)·영수증 보관함 넣기가 모두 이 함수 하나를 본다.
--  · fin_is_staff()(재정부: 모든 청구 보기·확인·지급)는 그대로 담임목사만 — 재정부원 명단이 정해지면 따로.
--  · 권한 주기는 교적관리 ▸ 권한 관리 ▸ 「권한 바꾸기」 창의 「재정 청구」(관리자만).
--  여러 번 실행해도 안전하다. Supabase ▸ SQL Editor 에 통째로 붙여 넣고 Run.
-- ============================================================

alter table public.member_links add column if not exists claim_role text;
alter table public.member_links add column if not exists claim_dept text;
alter table public.member_links drop constraint if exists member_links_claim_role_chk;
alter table public.member_links add constraint member_links_claim_role_chk
  check (claim_role is null or claim_role in ('회계', '위원장'));

-- 청구할 수 있는 사람: 담임목사 + 부서 회계·위원장
create or replace function public.fin_can_claim()
returns boolean language sql security definer stable
set search_path = public as $$
  select public.am_owner()
      or exists(select 1 from public.member_links m
                 where m.user_id = auth.uid() and m.claim_role in ('회계', '위원장'))
$$;
revoke all on function public.fin_can_claim() from public, anon;
grant execute on function public.fin_can_claim() to authenticated;

-- 관리자용: 재정 청구 권한을 받은 사람들 [{uid, role, dept}]
create or replace function public.list_claim_access()
returns json language sql security definer stable
set search_path = public as $$
  select case when public.is_admin()
    then coalesce((select json_agg(json_build_object('uid', user_id, 'role', claim_role, 'dept', claim_dept))
                     from public.member_links where claim_role is not null), '[]'::json)
    else '[]'::json end
$$;
revoke all on function public.list_claim_access() from public, anon;
grant execute on function public.list_claim_access() to authenticated;

-- 관리자용: 재정 청구 권한 주기/거두기 (p_role 이 null·'' 이면 거둠)
create or replace function public.set_claim_access(p_uid uuid, p_role text, p_dept text)
returns json language plpgsql security definer
set search_path = public as $$
declare r text := nullif(trim(coalesce(p_role, '')), '');
begin
  if not public.is_admin() then
    return json_build_object('ok', false, 'error', '관리자만 가능합니다.');
  end if;
  if r is not null and r not in ('회계', '위원장') then
    return json_build_object('ok', false, 'error', '회계·위원장 가운데 하나만 고를 수 있습니다.');
  end if;
  if r is not null and nullif(trim(coalesce(p_dept, '')), '') is null then
    return json_build_object('ok', false, 'error', '어느 부서의 회계·위원장인지 부서 이름을 적어 주세요.');
  end if;
  insert into public.member_links(user_id, updated_at) values (p_uid, now())
    on conflict (user_id) do update set updated_at = now();
  update public.member_links
     set claim_role = r,
         claim_dept = case when r is null then null else trim(p_dept) end,
         updated_at = now()
   where user_id = p_uid;
  return json_build_object('ok', true);
end $$;
revoke all on function public.set_claim_access(uuid, text, text) from public, anon;
grant execute on function public.set_claim_access(uuid, text, text) to authenticated;

-- 본인 청구 자리(영수증 올리기 화면이 「○○부 회계」로 보여 줌)
create or replace function public.fin_my_claim_role()
returns json language sql security definer stable
set search_path = public as $$
  select json_build_object('owner', public.am_owner(),
                           'role', (select claim_role from public.member_links where user_id = auth.uid()),
                           'dept', (select claim_dept from public.member_links where user_id = auth.uid()))
$$;
revoke all on function public.fin_my_claim_role() from public, anon;
grant execute on function public.fin_my_claim_role() to authenticated;

-- ── 지출 청구서 양식(2026-12-19 목사님 최종본과 같게): 영수증 줄마다 항목·결제, 청구서마다 메모 ──
--    항목 = 비품·시설보수 / 목활비 / 차량유지보수 / 주유비 / 기타
alter table public.fin_claim_lines add column if not exists cat text;
alter table public.fin_claim_lines add column if not exists pay text;
alter table public.fin_claim_lines add column if not exists memo text;   -- 청구서 「비고」 칸(청구한 분이 적음)
alter table public.fin_claims add column if not exists memo text;

create or replace function public.fin_claim_submit(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cid bigint; no text; tot bigint := 0; e jsonb; b record; nm text := public.fin_my_name(); yr text := to_char(now() at time zone 'Asia/Seoul', 'YYYY'); seq int;
begin
  if not public.fin_can_claim() then raise exception '청구 권한이 없습니다.'; end if;
  if coalesce(trim(p->>'title'),'') = '' then raise exception '무엇에 썼는지 적어 주세요.'; end if;
  if coalesce(trim(p->>'bank_account'),'') = '' then raise exception '받을 계좌를 적어 주세요.'; end if;
  if jsonb_array_length(coalesce(p->'lines','[]')) = 0 then raise exception '영수증을 한 장 이상 넣어 주세요.'; end if;
  for e in select * from jsonb_array_elements(p->'lines') loop
    if coalesce((e->>'amt')::bigint, 0) <= 0 then raise exception '금액이 0원인 줄이 있습니다.'; end if;
    if nullif(e->>'img_hash','') is not null and exists (select 1 from public.fin_claim_lines l join public.fin_claims c on c.id = l.claim_id
         where c.status <> 9 and l.img_hash = e->>'img_hash') then
      raise exception '같은 영수증 사진이 이미 청구되어 있습니다. 그 줄을 빼 주세요.';
    end if;
    if nullif(e->>'img_path','') is not null and split_part(e->>'img_path', '/', 1) <> auth.uid()::text then
      raise exception '사진 경로가 맞지 않습니다.';
    end if;
    tot := tot + (e->>'amt')::bigint;
  end loop;
  select g.name as dept, m.name as item into b from public.budget m
    left join public.budget g on g.code = substr(m.code, 1, 3) || '0000' and g.code <> m.code
    where m.code = nullif(p->>'budget_code','') and m.atype = '지출';
  perform pg_advisory_xact_lock(hashtext('fin_claim_no'));
  select coalesce(max(split_part(claim_no, '-', 3)::int), 0) + 1 into seq from public.fin_claims where claim_no like 'C-' || yr || '-%';
  no := 'C-' || yr || '-' || lpad(seq::text, 4, '0');
  insert into public.fin_claims (claim_no, claimant, claimant_name, budget_code, dept, item, title, bank_account, total, memo)
  values (no, auth.uid(), nm, case when b.item is null then null else p->>'budget_code' end,
          coalesce(b.dept, case when b.item is null then '예산 항목 정하기 전' end), coalesce(b.item, '기타 지출'),
          trim(p->>'title'), trim(p->>'bank_account'), tot, nullif(trim(coalesce(p->>'memo','')), ''))
  returning id into cid;
  insert into public.fin_claim_lines (claim_id, rdate, store, amount, img_path, img_hash, note, cat, pay, memo)
  select cid, nullif(x->>'date','')::date, x->>'store', (x->>'amt')::bigint, nullif(x->>'img_path',''), nullif(x->>'img_hash',''), x->>'note',
         case when x->>'cat' in ('비품·시설보수', '목활비', '차량유지보수', '주유비', '기타') then x->>'cat' else '기타' end,
         nullif(trim(coalesce(x->>'pay','')), ''), nullif(trim(coalesce(x->>'memo','')), '')
    from jsonb_array_elements(p->'lines') x;
  insert into public.fin_claim_log (claim_id, who_name, act) values (cid, nm, '제출');
  return jsonb_build_object('ok', true, 'id', cid, 'claim_no', no, 'total', tot);
end $$;
revoke all on function public.fin_claim_submit(jsonb) from public, anon;
grant execute on function public.fin_claim_submit(jsonb) to authenticated;

-- 청구서 결재란: 담임목사 본인 청구면 재정부장 전결로 찍으려고 — 최고 운영자 uid (청구·재정부만)
create or replace function public.fin_owner_uids()
returns json language sql security definer stable
set search_path = public as $$
  select case when public.fin_can_claim() or public.fin_is_staff()
    then coalesce((select json_agg(uid) from public.site_owners), '[]'::json) else '[]'::json end
$$;
revoke all on function public.fin_owner_uids() from public, anon;
grant execute on function public.fin_owner_uids() to authenticated;

-- 확인: 권한 받은 사람 수(처음엔 0), 함수 있는지(5)
select (select count(*) from public.member_links where claim_role is not null) as claim_users,
       (select count(*) from pg_proc where proname in ('fin_can_claim', 'list_claim_access', 'set_claim_access', 'fin_my_claim_role', 'fin_owner_uids')) as functions_5;
