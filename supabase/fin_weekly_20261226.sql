-- ════════════════════════════════════════════════════════════════════
-- 이번 주 헌금 전체 입력하기 (2026-12-26 목사님)
--   재정부가 헌금 내역서를 휴대폰으로 찍어 올리면 → 읽어서 확인 → [목사님께 보내기] → 담임목사가 확인해야 장부(offerings)에 들어간다.
--   알림(텔레그램)·주보 명단은 사무실 PC 가 notified·listed 칸을 보고 한다.
--   실제 장부 시작 날짜(fin_start)와 상관없이 쓴다. 있는 자료는 건드리지 않는다. 여러 번 돌려도 된다.
-- ════════════════════════════════════════════════════════════════════
alter table public.fin_batches add column if not exists weekly boolean not null default false;
alter table public.fin_batches add column if not exists sent_at timestamptz;
alter table public.fin_batches add column if not exists notified boolean not null default false;
alter table public.fin_batches add column if not exists listed boolean not null default false;

-- 내역서에 붙어 적힌 이름 다듬기: 홍길동성춘향 → 홍길동·성춘향, 홍길동(성미) → 홍길동·성미, 홍길동생일 → 홍길동(생일), 노진2구역 → 2구역
create or replace function public.fin_name_tidy(p text, known text[])
returns text language plpgsql immutable set search_path = public as $$
declare n text := regexp_replace(regexp_replace(coalesce(p,''),'\s','','g'),'[,，、/&]','·','g'); suf text := ''; m text[]; i int;
begin
  m := regexp_match(n, '^(.{2,})\(([가-힣]{2,4})\)$');
  if m is not null then
    if m[2] in ('생일','심방','감사','가정','가족') then n := m[1]; suf := '(' || m[2] || ')'; else n := m[1] || '·' || m[2]; end if;
  end if;
  m := regexp_match(n, '^(.{2,})(생일|심방)$');
  if suf = '' and m is not null then n := m[1]; suf := '(' || m[2] || ')'; end if;
  n := regexp_replace(n, '^노진(\d+구역)$', '\1');
  if n !~ '[·()]' and not n = any(known) then
    for i in 2..least(4, length(n) - 2) loop
      if left(n,i) = any(known) and substr(n,i+1) = any(known) then n := left(n,i) || '·' || substr(n,i+1); exit; end if;
    end loop;
  end if;
  return nullif(n || suf, '');
end $$;

create or replace function public.fin_weekly_send(p jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare bid bigint; known text[]; ds int; n int; s bigint; d1 date; bad text;
begin
  perform public.fin_need();
  bid := (public.fin_batch_save(p || jsonb_build_object('practice', false, 'summary', false, 'kind', 'photo', 'replaces', null))->>'id')::bigint;
  if exists (select 1 from public.fin_batches where id = bid and practice) then raise exception '연습장 자료는 보낼 수 없습니다.'; end if;
  select string_agg(ord::text, ', ' order by ord) into bad from public.fin_rows x where batch_id = bid and not skip
     and (typ is distinct from '수입' or d is null or acct is null or amount <= 0 or not exists (select 1 from public.fin_accts a where a.typ = '수입' and a.moku = x.acct));
  if bad is not null then raise exception '날짜·항목·금액을 다시 봐야 할 줄이 있습니다: %번째 줄', left(bad, 60); end if;
  select count(distinct d), count(*), coalesce(sum(amount),0), min(d) into ds, n, s, d1 from public.fin_rows where batch_id = bid and not skip;
  if n = 0 then raise exception '보낼 줄이 없습니다.'; end if;
  if ds <> 1 then raise exception '날짜가 두 가지 이상입니다. 한 주일씩 보내 주세요.'; end if;
  if d1 > (now() at time zone 'Asia/Seoul')::date then raise exception '아직 오지 않은 날짜입니다(%).', d1; end if;
  known := array(select distinct x from (select name x from public.gyojeok
      union all select unnest(regexp_split_to_array(giver, '[·,()\s]+')) from public.offerings where giver ~ '[·,(]') z
      where length(x) between 2 and 4 and x not in ('생일','심방','감사','가정','가족'));
  update public.fin_rows set party = public.fin_name_tidy(party, known) where batch_id = bid;
  update public.fin_batches set weekly = true, sent_at = now(), notified = false, listed = false, period_from = d1, period_to = d1 where id = bid;
  perform public.fin_log('목사님께 보냄', bid, null, null, jsonb_build_object('줄', n, '수입', s));
  return json_build_object('ok', true, 'id', bid, 'rows', n, 'income', s);
end $$;

-- 확인을 기다리는 이번 주 헌금
create or replace function public.fin_weekly_list()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fin_need();
  return coalesce((select json_agg(x order by x.id desc) from (
    select b.id, b.title, b.kind, b.fund, b.status, b.weekly, b.sent_at, b.created_by, b.created_name, b.created_at, b.posted_at, b.stated_in, s.n, s.income, 0 as expense, s.dmin, s.dmax
      from public.fin_batches b left join lateral (select count(*) n, coalesce(sum(amount),0) income, min(d) dmin, max(d) dmax from public.fin_rows where batch_id = b.id and not skip) s on true
     where b.weekly and (b.status = 'draft' or (b.status = 'posted' and b.posted_at > now() - interval '8 days')) order by b.id desc limit 20) x), '[]'::json);
end $$;

create or replace function public.fin_batch_post(p_id bigint, p_force boolean default false)
returns json language plpgsql security definer set search_path = public as $$
declare b public.fin_batches; o public.fin_batches; r public.fin_rows; st date; c json; n int := 0; i_sum bigint := 0; e_sum bigint := 0; bad text; lid bigint;
begin
  perform pg_advisory_xact_lock(hashtext('fin_post'));
  select * into b from public.fin_batches where id = p_id for update;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  perform public.fin_mine(b);
  if b.status <> 'draft' then raise exception '이미 처리된 자료입니다.'; end if;
  if b.weekly and public.fin_role() is distinct from 'owner' then raise exception '이번 주 헌금은 담임목사님이 확인하신 뒤 장부에 들어갑니다.'; end if;
  select string_agg(ord::text, ', ' order by ord) into bad from (select ord from public.fin_rows x where batch_id = p_id and not skip
     and (typ is null or typ not in ('수입','지출') or d is null or acct is null or amount = 0 or not exists (select 1 from public.fin_accts a where a.typ = x.typ and a.moku = x.acct)) order by ord limit 10) q;
  if bad is not null then raise exception '날짜·항목·금액이 빠졌거나 항목표에 없는 줄이 있습니다: %번째 줄', bad; end if;
  if not exists (select 1 from public.fin_rows where batch_id = p_id and not skip) then raise exception '올릴 줄이 없습니다.'; end if;
  if not b.practice and not b.weekly then
    select value::date into st from public.app_settings where key = 'fin_start';
    if exists (select 1 from public.fin_rows where batch_id = p_id and not skip and d < st) then
      raise exception '실제 장부는 %부터 적습니다. 그 전 날짜가 들어 있습니다(연습은 연습장에서).', to_char(st,'YYYY년 FMMM월 FMDD일'); end if;
  end if;
  if b.weekly then   -- 확인하면서 날짜를 고쳤을 수 있다
    if (select count(distinct d) from public.fin_rows where batch_id = p_id and not skip) <> 1 then raise exception '날짜가 두 가지 이상이거나 없습니다. 한 주일씩 넣어 주세요.'; end if;
    update public.fin_batches set period_from = q.d, period_to = q.d from (select min(d) d from public.fin_rows where batch_id = p_id and not skip) q where id = p_id;
  end if;
  c := public.fin_batch_check(p_id);
  if not p_force and (json_array_length(c->'rows') > 0 or json_array_length(c->'files') > 0) then return json_build_object('ok', false, 'check', c); end if;
  if b.replaces is not null then
    select * into o from public.fin_batches where id = b.replaces for update;
    perform public.fin_mine(o);
    perform public.fin_need('head');
    if o.status = 'posted' then perform public.fin_withdraw_int(o, '새 자료(#' || b.id || ')로 바꿈'); end if;
  end if;
  for r in select * from public.fin_rows where batch_id = p_id and not skip order by ord loop
    if not b.practice then
      lid := public.fin_ledger_put(b, r);
      update public.fin_rows set ledger_id = lid where id = r.id;
    end if;
    n := n + 1; if r.typ = '수입' then i_sum := i_sum + r.amount; else e_sum := e_sum + r.amount; end if;
  end loop;
  update public.fin_batches set status = 'posted', posted_at = now(), posted_name = public.fin_who(), updated_at = now() where id = p_id;
  perform public.fin_log('장부에 올림', p_id, null, case when p_force and json_array_length(c->'rows') > 0 then '겹침 확인하고 올림' end, jsonb_build_object('줄',n,'수입',i_sum,'지출',e_sum));
  return json_build_object('ok', true, 'rows', n, 'income', i_sum, 'expense', e_sum);
end $$;

-- 겹침 확인: 「이름(생일)」과 「이름 생일」처럼 적는 모양만 다른 것도 같은 줄로 본다
create or replace function public.fin_batch_check(p_id bigint)
returns json language plpgsql stable security definer set search_path = public as $$
declare b public.fin_batches; other json; hits json;
begin
  perform public.fin_need();
  select * into b from public.fin_batches where id = p_id;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  select json_agg(json_build_object('id',id,'title',title,'status',status)) into other from public.fin_batches
    where id <> b.id and id is distinct from b.replaces and practice = b.practice and b.file_hash is not null and file_hash = b.file_hash and status = 'posted';
  with rr as (
    select r.*, row_number() over (partition by typ, d, acct, amount, regexp_replace(coalesce(party,''),'[\s()·,]','','g') order by ord) as nth from public.fin_rows r where batch_id = b.id and not skip and d is not null
  ), bk as materialized (
    select * from public.fin_book(coalesce(least(b.period_from,(select min(d) from rr)),'2000-01-01'), coalesce(greatest(b.period_to,(select max(d) from rr)),'2000-01-01'), b.practice, b.fund)
     where batch_id is distinct from b.id and batch_id is distinct from b.replaces
  ), h as (
    select rr.id, rr.ord, 'exact' as why, null::bigint as amt from rr
     where rr.nth <= (select count(*) from bk where bk.typ = rr.typ and bk.d = rr.d and bk.acct = rr.acct and bk.amount = rr.amount
       and (regexp_replace(coalesce(bk.party,''),'[\s()·,]','','g') = regexp_replace(coalesce(rr.party,''),'[\s()·,]','','g') or (rr.typ = '지출' and (coalesce(rr.party,'')='' or coalesce(bk.party,'')=''))))
    union all
    select rr.id, rr.ord, 'sum', s.t from rr cross join lateral (
      select sum(bk.amount) t from bk where bk.typ = rr.typ and bk.acct = rr.acct
        and bk.d between case when b.summary then coalesce(b.period_from, rr.d) else rr.d end and case when b.summary then coalesce(b.period_to, rr.d) else rr.d end) s
     where s.t is not null and (b.summary or (rr.typ = '수입' and coalesce(rr.party,'') = ''))
  )
  select json_agg(json_build_object('row',id,'ord',ord,'why',why,'amt',amt) order by ord) into hits
    from (select distinct on (id) * from h order by id, why) z;
  return json_build_object('files', coalesce(other,'[]'::json), 'rows', coalesce(hits,'[]'::json),
    'day', case when b.weekly then (select coalesce(sum(amount),0) from public.offerings where offer_date = b.period_from and batch_id is distinct from b.id) end);
end $$;

revoke all on function public.fin_name_tidy(text,text[]) from public, anon, authenticated;
revoke all on function public.fin_weekly_send(jsonb) from public, anon, authenticated;
revoke all on function public.fin_weekly_list() from public, anon, authenticated;
revoke all on function public.fin_batch_post(bigint,boolean) from public, anon;
grant execute on function public.fin_weekly_send(jsonb), public.fin_weekly_list(), public.fin_batch_post(bigint,boolean) to authenticated;
