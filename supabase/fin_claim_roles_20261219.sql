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

-- 확인: 권한 받은 사람 수(처음엔 0), 함수 있는지
select (select count(*) from public.member_links where claim_role is not null) as claim_users,
       (select count(*) from pg_proc where proname in ('fin_can_claim', 'list_claim_access', 'set_claim_access', 'fin_my_claim_role')) as functions_4;
