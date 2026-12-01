-- ════════════════════════════════════════════════════════════════════
-- 재정부 전산화 실제판 1단계 (2026-12-01 목사님: "실제 홈페이지판 진행, 일단 나만 보이게")
--   영수증 청구 → 재정부 확인 → 담임목사 최종 결재 → 지급 완료(지출 장부 expenses 에 저절로) / 반려
--   헌금 계수(봉투 명세 + 권종별 현금 대조 + 계수자 두 분 서명 → 헌금 장부 offerings 에 저절로)
--   영수증 사진: 비공개 보관함 receipts — 넣기만 되고 고치기·지우기는 아무도 못 함(5년 보관)
--
-- 지금은 최고 운영자(site_owners, 담임목사)만 쓴다. 성도·재정부에게 열 때는 아래 두 함수만 바꾸면 된다:
--   fin_can_claim() : 청구서를 낼 수 있는 사람   → 예) 정회원
--   fin_is_staff()  : 모든 청구를 보고 확인·지급·계수하는 재정부 → 예) public.is_finance()
--   최종 결재(approve)는 늘 최고 운영자(담임목사)만.
-- 이 파일은 여러 번 돌려도 된다(있으면 건너뜀/바꿔 씀).
-- ════════════════════════════════════════════════════════════════════

-- ① 문지기 함수 ------------------------------------------------------------
create or replace function public.fin_can_claim()
returns boolean language sql stable security definer set search_path = public as $$
  select public.am_owner();          -- 2026-12-01 시험 기간: 목사님만
$$;
create or replace function public.fin_is_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select public.am_owner();          -- 2026-12-01 시험 기간: 목사님만 (열 때: public.am_owner() or public.is_finance())
$$;
revoke all on function public.fin_can_claim() from public, anon;
revoke all on function public.fin_is_staff() from public, anon;
grant execute on function public.fin_can_claim() to authenticated;
grant execute on function public.fin_is_staff() to authenticated;

-- ② 표 ------------------------------------------------------------------
create table if not exists public.fin_claims (
  id            bigserial primary key,
  claim_no      text unique,                       -- C-2026-0001
  claimant      uuid not null default auth.uid(),
  claimant_name text,
  budget_code   text,                              -- budget.code (지출 목). 없으면 '예산 항목 정하기 전'
  dept          text,                              -- 낼 때의 항(부서) 이름
  item          text,                              -- 낼 때의 목(항목) 이름 = 지급 때 expenses.account
  title         text not null,
  bank_account  text,                              -- 받을 계좌(청구한 분·재정부만 봄)
  total         bigint not null default 0,
  status        smallint not null default 1,       -- 1 제출 · 2 재정부 확인 · 3 최종 결재 · 4 지급 완료 · 9 반려
  paid_at       date,
  expense_id    bigint,                            -- 지급 때 만든 expenses.id
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create table if not exists public.fin_claim_lines (
  id        bigserial primary key,
  claim_id  bigint not null references public.fin_claims(id) on delete restrict,
  rdate     date,
  store     text,
  amount    bigint not null default 0,
  img_path  text,                                  -- receipts 보관함 안 경로
  img_hash  text,                                  -- 같은 사진 두 번 청구 막기
  note      text
);
create index if not exists fin_claim_lines_claim on public.fin_claim_lines(claim_id);
create index if not exists fin_claim_lines_hash on public.fin_claim_lines(img_hash);
create table if not exists public.fin_claim_log (
  id        bigserial primary key,
  claim_id  bigint not null references public.fin_claims(id) on delete restrict,
  at        timestamptz not null default now(),
  who       uuid default auth.uid(),
  who_name  text,
  act       text not null,                         -- 제출·재정부 확인·최종 결재·지급 완료·반려
  memo      text,
  sig       text                                   -- 손글씨 서명(PNG data URL)
);
create index if not exists fin_claim_log_claim on public.fin_claim_log(claim_id);

create table if not exists public.fin_counts (     -- 헌금 계수 한 번
  id          bigserial primary key,
  count_date  date not null,
  service     text,
  envelopes   jsonb not null default '[]',         -- [{name,key,kind,via,amt}]
  cash        jsonb not null default '{}',         -- {"50000":3,...}
  loose       bigint not null default 0,           -- 봉투 없는 현금(헌금함)
  counted     bigint not null default 0,           -- 실제 센 현금
  total       bigint not null default 0,           -- 이번 헌금 총액(현금+계좌)
  counter1    text, sig1 text,
  counter2    text, sig2 text,
  jubo        text,                                -- 주보용 명단(이름만)
  offering_ids bigint[],                           -- 장부(offerings)에 넣은 줄
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now()
);

alter table public.fin_claims      enable row level security;
alter table public.fin_claim_lines enable row level security;
alter table public.fin_claim_log   enable row level security;
alter table public.fin_counts      enable row level security;

-- 읽기만 정책으로, 쓰기는 모두 아래 함수(차례·권한을 함수가 지킴)로만
drop policy if exists fin_claims_sel on public.fin_claims;
create policy fin_claims_sel on public.fin_claims for select to authenticated
  using (public.fin_is_staff() or (claimant = auth.uid() and public.fin_can_claim()));
drop policy if exists fin_claim_lines_sel on public.fin_claim_lines;
create policy fin_claim_lines_sel on public.fin_claim_lines for select to authenticated
  using (exists (select 1 from public.fin_claims c where c.id = claim_id));
drop policy if exists fin_claim_log_sel on public.fin_claim_log;
create policy fin_claim_log_sel on public.fin_claim_log for select to authenticated
  using (exists (select 1 from public.fin_claims c where c.id = claim_id));
drop policy if exists fin_counts_sel on public.fin_counts;
create policy fin_counts_sel on public.fin_counts for select to authenticated
  using (public.fin_is_staff());
revoke all on public.fin_claims, public.fin_claim_lines, public.fin_claim_log, public.fin_counts from anon;
revoke insert, update, delete on public.fin_claims, public.fin_claim_lines, public.fin_claim_log, public.fin_counts from authenticated;
grant select on public.fin_claims, public.fin_claim_lines, public.fin_claim_log, public.fin_counts to authenticated;

-- ③ 영수증 사진 보관함(비공개) — 넣기·보기만. 고치기·지우기 정책은 일부러 두지 않는다(5년 보관, 목사님 포함 아무도 못 지움)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 3145728, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
drop policy if exists receipts_insert on storage.objects;
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.fin_can_claim()
              and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists receipts_select on storage.objects;
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (public.fin_is_staff()
         or ((storage.foldername(name))[1] = auth.uid()::text and public.fin_can_claim())));

-- ④ 함수들 --------------------------------------------------------------
create or replace function public.fin_my_name()
returns text language sql stable security definer set search_path = public as $$
  select coalesce(nullif(trim((select name from public.profiles where id = auth.uid())), ''), '이름 없음');
$$;

-- 같은 사진·같은 날 같은 금액이 이미 청구됐는지(반려된 것 빼고). 누가 냈는지는 이름만 알려 줌
-- p_lines: [{hash, date, amt}] → [{i, msg}]
create or replace function public.fin_dup_check(p_lines jsonb)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r jsonb := '[]'; e jsonb; i int := 0; hit record;
begin
  if not public.fin_can_claim() then raise exception '청구 권한이 없습니다.'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_lines, '[]')) loop
    select c.claim_no, c.claimant_name into hit from public.fin_claim_lines l join public.fin_claims c on c.id = l.claim_id
      where c.status <> 9 and nullif(e->>'hash','') is not null and l.img_hash = e->>'hash' limit 1;
    if found then
      r := r || jsonb_build_object('i', i, 'msg', '같은 사진이 이미 청구되었습니다 (' || hit.claim_no || ' ' || coalesce(hit.claimant_name,'') || ')');
    else
      select c.claim_no, c.claimant_name into hit from public.fin_claim_lines l join public.fin_claims c on c.id = l.claim_id
        where c.status <> 9 and coalesce((e->>'amt')::bigint, 0) > 0 and l.amount = (e->>'amt')::bigint
          and nullif(e->>'date','') is not null and l.rdate = (e->>'date')::date limit 1;
      if found then
        r := r || jsonb_build_object('i', i, 'msg', '같은 날 같은 금액 영수증이 이미 있습니다 (' || hit.claim_no || ' ' || coalesce(hit.claimant_name,'') || ') — 두 번 올린 것은 아닌지 확인');
      end if;
    end if;
    i := i + 1;
  end loop;
  return r;
end $$;

-- 청구서 내기. p: {budget_code, title, bank_account, lines:[{date,store,amt,img_path,img_hash,note}]}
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
  insert into public.fin_claims (claim_no, claimant, claimant_name, budget_code, dept, item, title, bank_account, total)
  values (no, auth.uid(), nm, case when b.item is null then null else p->>'budget_code' end,
          coalesce(b.dept, case when b.item is null then '예산 항목 정하기 전' end), coalesce(b.item, '기타 지출'),
          trim(p->>'title'), trim(p->>'bank_account'), tot)
  returning id into cid;
  insert into public.fin_claim_lines (claim_id, rdate, store, amount, img_path, img_hash, note)
  select cid, nullif(x->>'date','')::date, x->>'store', (x->>'amt')::bigint, nullif(x->>'img_path',''), nullif(x->>'img_hash',''), x->>'note'
    from jsonb_array_elements(p->'lines') x;
  insert into public.fin_claim_log (claim_id, who_name, act) values (cid, nm, '제출');
  return jsonb_build_object('ok', true, 'id', cid, 'claim_no', no, 'total', tot);
end $$;

-- 결재 차례 밟기. p_act: confirm(재정부 확인 1→2) · approve(최종 결재 2→3, 담임목사만) · pay(지급 완료 3→4, 지출 장부에 기록) · reject(반려)
create or replace function public.fin_claim_act(p_id bigint, p_act text, p_sig text default null, p_memo text default null, p_paid date default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c public.fin_claims; nm text := public.fin_my_name(); eid bigint; d date;
begin
  select * into c from public.fin_claims where id = p_id for update;
  if not found then raise exception '청구서를 찾지 못했습니다.'; end if;
  if p_act = 'confirm' then
    if not public.fin_is_staff() then raise exception '재정부만 확인할 수 있습니다.'; end if;
    if c.status <> 1 then raise exception '확인할 차례가 아닙니다.'; end if;
    update public.fin_claims set status = 2, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, sig, memo) values (p_id, nm, '재정부 확인', p_sig, p_memo);
  elsif p_act = 'approve' then
    if not public.am_owner() then raise exception '최종 결재는 담임목사님만 할 수 있습니다.'; end if;
    if c.status <> 2 then raise exception '결재할 차례가 아닙니다.'; end if;
    update public.fin_claims set status = 3, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, sig, memo) values (p_id, nm, '최종 결재', p_sig, p_memo);
  elsif p_act = 'pay' then
    if not public.fin_is_staff() then raise exception '재정부만 지급 처리할 수 있습니다.'; end if;
    if c.status <> 3 then raise exception '지급할 차례가 아닙니다(최종 결재 먼저).'; end if;
    d := coalesce(p_paid, (now() at time zone 'Asia/Seoul')::date);
    insert into public.expenses (exp_date, account, category, payee, amount, method, memo)
    values (d, c.item, c.dept, c.claimant_name, c.total, '계좌이체', c.claim_no || ' ' || c.title)
    returning id into eid;
    update public.fin_claims set status = 4, paid_at = d, expense_id = eid, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, memo) values (p_id, nm, '지급 완료 (계좌이체 ' || d || ')', p_memo);
  elsif p_act = 'reject' then
    if not public.fin_is_staff() and not public.am_owner() then raise exception '반려할 권한이 없습니다.'; end if;
    if c.status not in (1, 2, 3) then raise exception '반려할 수 없는 상태입니다.'; end if;
    if coalesce(trim(p_memo), '') = '' then raise exception '반려 까닭을 적어 주세요.'; end if;
    update public.fin_claims set status = 9, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, memo) values (p_id, nm, '반려', p_memo);
  else
    raise exception '알 수 없는 처리입니다.';
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- 헌금 계수 마감: 대조가 맞고 두 분 서명이 있어야 함 → offerings 에 봉투마다 한 줄(+헌금함 현금은 주일헌금 한 줄)
-- p: {date, service, envelopes:[{name,key,kind,via,amt}], cash:{}, loose, counter1, sig1, counter2, sig2, jubo}
create or replace function public.fin_count_close(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare cnt bigint := 0; envc bigint := 0; envo bigint := 0; e jsonb; k text; ids bigint[] := '{}'; oid bigint; fid bigint; d date := (p->>'date')::date; svc text := nullif(p->>'service','');
begin
  if not public.fin_is_staff() then raise exception '재정부만 계수를 마감할 수 있습니다.'; end if;
  if d is null then raise exception '날짜를 넣어 주세요.'; end if;
  if coalesce(trim(p->>'counter1'),'') = '' or coalesce(trim(p->>'counter2'),'') = '' then raise exception '계수자 두 분의 이름이 필요합니다.'; end if;
  if trim(p->>'counter1') = trim(p->>'counter2') then raise exception '계수자 두 분은 서로 다른 분이어야 합니다.'; end if;
  if coalesce(p->>'sig1','') = '' or coalesce(p->>'sig2','') = '' then raise exception '계수자 두 분의 서명이 필요합니다.'; end if;
  for k in select jsonb_object_keys(coalesce(p->'cash','{}')) loop
    cnt := cnt + k::bigint * coalesce((p->'cash'->>k)::bigint, 0);
  end loop;
  for e in select * from jsonb_array_elements(coalesce(p->'envelopes','[]')) loop
    if coalesce((e->>'amt')::bigint,0) <= 0 then continue; end if;
    if e->>'via' = '계좌' then envo := envo + (e->>'amt')::bigint; else envc := envc + (e->>'amt')::bigint; end if;
  end loop;
  envc := envc + coalesce((p->>'loose')::bigint, 0);
  if cnt <> envc then raise exception '센 현금(%원)과 봉투·헌금함 합계(%원)가 다릅니다. 다시 세어 주세요.', cnt, envc; end if;
  for e in select * from jsonb_array_elements(coalesce(p->'envelopes','[]')) loop
    if coalesce((e->>'amt')::bigint,0) <= 0 then continue; end if;
    insert into public.offerings (offer_date, category, service, giver, member_key, amount, method, memo, source)
    values (d, e->>'kind', svc, coalesce(nullif(trim(e->>'name'),''), '무명'), nullif(e->>'key',''), (e->>'amt')::bigint,
            case when e->>'via' = '계좌' then '계좌이체' else '현금' end, '헌금 계수 ' || d, '계수')
    returning id into oid;
    ids := ids || oid;
  end loop;
  if coalesce((p->>'loose')::bigint, 0) > 0 then
    insert into public.offerings (offer_date, category, service, giver, amount, method, memo, source)
    values (d, '주일헌금', svc, '헌금함(무기명)', (p->>'loose')::bigint, '현금', '헌금 계수 ' || d || ' 봉투 없는 현금', '계수')
    returning id into oid;
    ids := ids || oid;
  end if;
  insert into public.fin_counts (count_date, service, envelopes, cash, loose, counted, total, counter1, sig1, counter2, sig2, jubo, offering_ids)
  values (d, svc, coalesce(p->'envelopes','[]'), coalesce(p->'cash','{}'), coalesce((p->>'loose')::bigint,0), cnt, envc + envo,
          trim(p->>'counter1'), p->>'sig1', trim(p->>'counter2'), p->>'sig2', p->>'jubo', ids)
  returning id into fid;
  return jsonb_build_object('ok', true, 'id', fid, 'rows', coalesce(array_length(ids, 1), 0), 'total', envc + envo);
end $$;

revoke all on function public.fin_my_name() from public, anon;
revoke all on function public.fin_dup_check(jsonb) from public, anon;
revoke all on function public.fin_claim_submit(jsonb) from public, anon;
revoke all on function public.fin_claim_act(bigint, text, text, text, date) from public, anon;
revoke all on function public.fin_count_close(jsonb) from public, anon;
grant execute on function public.fin_my_name() to authenticated;
grant execute on function public.fin_dup_check(jsonb) to authenticated;
grant execute on function public.fin_claim_submit(jsonb) to authenticated;
grant execute on function public.fin_claim_act(bigint, text, text, text, date) to authenticated;
grant execute on function public.fin_count_close(jsonb) to authenticated;

-- ⑤ 메뉴에 보이기: my_perms 에 두 칸 더함(layout.js 의 "!canClaims" 는 관리자라도 이 값이 있어야만 보임)
create or replace function public.my_perms()
returns json language sql security definer stable
set search_path = public as $$
  select json_build_object(
    'isAdmin',     public.is_admin(),
    'canFinance',  public.is_finance(),
    'canGyojeok',  public.can_gyojeok(),
    'canHomepage', public.can_homepage(),
    'canWorship',  public.can_worship(),
    'canAffairs',  public.can_affairs(),
    'canBoard',    public.can_board(),
    'isOwner',     public.am_owner(),
    'canClaims',   public.fin_can_claim(),
    'finStaff',    public.fin_is_staff(),
    'status',      coalesce((select member_status from public.member_links where user_id = auth.uid()), '준회원')
  )
$$;
