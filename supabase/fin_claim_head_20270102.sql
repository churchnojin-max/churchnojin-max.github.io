-- ============================================================
--  노진교회 — 담임목사 본인 청구는 재정부장 전결 (2027-01-02)
--  목사님 말씀: "이게 내가 청구하는 거니까 내가 사인할 수 없잖아" · "신성찬 집사님한테 권한도 주고"
--  · fin_claim_staff() = 담임목사 + 재정부장(fin_roles 의 head). 청구를 보고 확인·지급·반려하는 사람.
--  · 본인이 낸 청구는 본인이 확인·결재하지 못한다. 담임목사 청구는 재정부장이 확인하면 바로 지급 차례(3)로 간다.
--  · 헌금 계수(fin_is_staff)와 청구 내기(fin_can_claim)는 그대로 담임목사만. 메뉴 칸 finStaff=청구 결재, finCount=헌금 계수.
--  · 「재정부에 남길 메모」와 줄마다 항목·결제·비고가 저장되게 칸을 더한다(지금까지는 적어도 저장되지 않았음).
--  되돌리기: fin_claims_20261201.sql 의 정책·fin_claim_act, fin_practice_20261227.sql 의 my_perms 를 다시 실행. 여러 번 실행해도 안전하다.
-- ============================================================
alter table public.fin_claims      add column if not exists memo text;
alter table public.fin_claim_lines add column if not exists cat  text;
alter table public.fin_claim_lines add column if not exists pay  text;
alter table public.fin_claim_lines add column if not exists memo text;

create or replace function public.fin_claim_staff()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.fin_role() in ('owner', 'head'), false)
$$;
revoke all on function public.fin_claim_staff() from public, anon;
grant execute on function public.fin_claim_staff() to authenticated;

create or replace function public.fin_owner_uids()
returns json language sql stable security definer set search_path = public as $$
  select case when public.fin_can_claim() or public.fin_claim_staff()
    then coalesce((select json_agg(uid) from public.site_owners), '[]'::json) else '[]'::json end
$$;
revoke all on function public.fin_owner_uids() from public, anon;
grant execute on function public.fin_owner_uids() to authenticated;

alter policy fin_claims_sel on public.fin_claims
  using (public.fin_claim_staff() or (claimant = auth.uid() and public.fin_can_claim()));
alter policy receipts_select on storage.objects
  using (bucket_id = 'receipts' and (public.fin_claim_staff()
         or ((storage.foldername(name))[1] = auth.uid()::text and public.fin_can_claim())));

CREATE OR REPLACE FUNCTION public.fin_claim_act(p_id bigint, p_act text, p_sig text DEFAULT NULL::text, p_memo text DEFAULT NULL::text, p_paid date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c public.fin_claims; nm text := public.fin_my_name(); eid bigint; d date; own boolean;
begin
  select * into c from public.fin_claims where id = p_id for update;
  if not found then raise exception '청구서를 찾지 못했습니다.'; end if;
  own := exists (select 1 from public.site_owners s where s.uid = c.claimant);   -- 담임목사 본인 청구 = 재정부장 전결
  if p_act in ('confirm', 'approve') and c.claimant = auth.uid() then
    raise exception '본인이 낸 청구는 본인이 확인·결재할 수 없습니다. 재정부장이 전결합니다.';
  end if;
  if p_act = 'confirm' then
    if not public.fin_claim_staff() then raise exception '재정부만 확인할 수 있습니다.'; end if;
    if c.status <> 1 then raise exception '확인할 차례가 아닙니다.'; end if;
    update public.fin_claims set status = case when own then 3 else 2 end, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, sig, memo) values (p_id, nm, '재정부 확인', p_sig, case when own then concat_ws(' · ', '담임목사 본인 청구 재정부장 전결', nullif(trim(coalesce(p_memo, '')), '')) else p_memo end);
  elsif p_act = 'approve' then
    if not public.am_owner() then raise exception '최종 결재는 담임목사님만 할 수 있습니다.'; end if;
    if c.status <> 2 then raise exception '결재할 차례가 아닙니다.'; end if;
    update public.fin_claims set status = 3, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, sig, memo) values (p_id, nm, '최종 결재', p_sig, p_memo);
  elsif p_act = 'pay' then
    if not public.fin_claim_staff() then raise exception '재정부만 지급 처리할 수 있습니다.'; end if;
    if c.status <> 3 then raise exception '지급할 차례가 아닙니다(최종 결재 먼저).'; end if;
    d := coalesce(p_paid, (now() at time zone 'Asia/Seoul')::date);
    insert into public.expenses (exp_date, account, category, payee, amount, method, memo)
    values (d, c.item, c.dept, c.claimant_name, c.total, '계좌이체', c.claim_no || ' ' || c.title)
    returning id into eid;
    update public.fin_claims set status = 4, paid_at = d, expense_id = eid, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, memo) values (p_id, nm, '지급 완료 (계좌이체 ' || d || ')', p_memo);
  elsif p_act = 'reject' then
    if not public.fin_claim_staff() then raise exception '반려할 권한이 없습니다.'; end if;
    if c.status not in (1, 2, 3) then raise exception '반려할 수 없는 상태입니다.'; end if;
    if coalesce(trim(p_memo), '') = '' then raise exception '반려 까닭을 적어 주세요.'; end if;
    update public.fin_claims set status = 9, updated_at = now() where id = p_id;
    insert into public.fin_claim_log (claim_id, who_name, act, memo) values (p_id, nm, '반려', p_memo);
  else
    raise exception '알 수 없는 처리입니다.';
  end if;
  return jsonb_build_object('ok', true);
end $function$;

CREATE OR REPLACE FUNCTION public.fin_claim_submit(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
end $function$;

CREATE OR REPLACE FUNCTION public.my_perms()
 RETURNS json
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    'finStaff',    public.fin_claim_staff(),
    'finCount',    public.fin_is_staff(),
    'finRole',     public.fin_role(),
    'practice',    public.fin_practice_kind(),
    'status',      coalesce((select member_status from public.member_links where user_id = auth.uid()), '준회원')
  )
$function$;

select '재정부장 전결 준비 끝' as result;
