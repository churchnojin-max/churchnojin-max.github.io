-- ════════════════════════════════════════════════════════════════════
-- 지출 가운데 '담임목사만 보는 줄' (2026-12-26 목사님: "지출 340건은 나만 볼 수 있는 쪽으로")
--   expenses.owner_only = true 인 줄은 최고 운영자(am_owner)만 보고 고친다. 관리자·재정 권한·재정부장에게도 안 보인다.
--   막는 곳 셋: ① 표(RLS) ② 변경 기록 finance_audit ③ 온라인 재정부 장부·통계(fin_book)
-- 있는 자료는 건드리지 않는다. 여러 번 돌려도 된다.
-- ════════════════════════════════════════════════════════════════════
alter table public.expenses add column if not exists owner_only boolean not null default false;
drop policy if exists expenses_owner_only on public.expenses;
create policy expenses_owner_only on public.expenses as restrictive for all to authenticated
  using (not owner_only or public.am_owner()) with check (not owner_only or public.am_owner());
drop policy if exists finance_audit_owner_only on public.finance_audit;
create policy finance_audit_owner_only on public.finance_audit as restrictive for select to authenticated
  using (coalesce(snapshot->>'owner_only','false') <> 'true' or public.am_owner());

create or replace function public.fin_book(p_from date, p_to date, p_practice boolean, p_fund text)
returns table (src text, id bigint, typ text, d date, hang text, acct text, party text, amount bigint, memo text, method text, fund text, batch_id bigint, row_id bigint)
language sql stable security definer set search_path = public as $$
  select 'o', o.id, '수입', o.offer_date, coalesce(a.hang,'기타수입'), coalesce(nullif(o.category,''),'(항목 없음)'), o.giver, o.amount::bigint, o.memo, o.method, coalesce(o.fund,'일반회계'), o.batch_id,
         (select r.id from public.fin_rows r where o.batch_id is not null and r.batch_id = o.batch_id and r.ledger_id = o.id and r.typ = '수입')
    from public.offerings o left join public.fin_accts a on a.typ = '수입' and a.moku = o.category
   where not p_practice and o.offer_date between p_from and p_to and (p_fund is null or coalesce(o.fund,'일반회계') = p_fund)
  union all
  select 'e', e.id, '지출', e.exp_date, coalesce(a.hang, nullif(e.category,''), '기타'), coalesce(nullif(e.account,''),'(항목 없음)'), e.payee, e.amount::bigint, e.memo, e.method, coalesce(e.fund,'일반회계'), e.batch_id,
         (select r.id from public.fin_rows r where e.batch_id is not null and r.batch_id = e.batch_id and r.ledger_id = e.id and r.typ = '지출')
    from public.expenses e left join public.fin_accts a on a.typ = '지출' and a.moku = e.account
   where not p_practice and (not e.owner_only or public.am_owner()) and e.exp_date between p_from and p_to and (p_fund is null or coalesce(e.fund,'일반회계') = p_fund)
  union all
  select 'p', r.id, r.typ, r.d, coalesce(nullif(r.hang,''), a.hang, '기타'), r.acct, r.party, r.amount, r.memo, r.method, b.fund, b.id, r.id
    from public.fin_rows r join public.fin_batches b on b.id = r.batch_id left join public.fin_accts a on a.typ = r.typ and a.moku = r.acct
   where p_practice and b.practice and b.status = 'posted' and not r.skip and r.d between p_from and p_to and (p_fund is null or b.fund = p_fund)
$$;
revoke all on function public.fin_book(date,date,boolean,text) from public, anon, authenticated;
