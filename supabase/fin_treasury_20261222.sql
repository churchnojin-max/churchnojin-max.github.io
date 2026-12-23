-- ════════════════════════════════════════════════════════════════════
-- 온라인 재정부 (2026-12-22 목사님) — treasury.html · js/treasury.js
--   재정부가 뽑은 엑셀·워드·한글·PDF·사진을 올리면 표로 바꿔 '올린 묶음(batch)'으로 담고,
--   고쳐서 [장부에 올리기] → 수입은 offerings, 지출은 expenses 에 들어간다(재정관리 결산과 같은 장부).
--   내리기·다시 올리기·한 줄 고치기·빼기는 모두 까닭과 함께 fin_hist 에 남고, 아무도 지울 수 없다.
--   권한: 담임목사(최고 운영자) / 재정부장(head) / 재정부원(member) — 목사님만 준다(fin_role_set).
--     재정부원 = 입력만(자료 넣기·올리기). 장부에 올라간 것을 고치기·빼기·내리기·바꾸기는 재정부장과 담임목사만(2026-12-23).
--     고친 줄에는 '얼마 → 얼마'가 누가·언제·까닭과 함께 장부에 따라다닌다(fin_changes).
--   실제 장부는 app_settings.fin_start(2027-01-01)부터. 그 전·연습은 '연습장'(실제 장부에 안 들어감).
-- 있는 표의 자료는 고치지 않는다(칸 두 개만 더함). 여러 번 돌려도 된다.
-- ════════════════════════════════════════════════════════════════════

-- ① 표 -------------------------------------------------------------------
create table if not exists public.fin_roles (
  uid        uuid primary key,
  role       text not null check (role in ('head','member')),
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);
create table if not exists public.fin_accts (
  id    bigserial primary key,
  typ   text not null check (typ in ('수입','지출')),
  hang  text not null,
  moku  text not null,
  sort  int not null default 999,
  alias text[] not null default '{}',
  unique (typ, moku)
);
create table if not exists public.fin_batches (
  id          bigserial primary key,
  title       text not null,
  kind        text not null default 'file',      -- file 파일 · photo 장부 사진 · receipt 영수증 사진 · hand 직접 적기
  summary     boolean not null default false,    -- 기간 합계만 있는 결산서인지
  fund        text not null default '일반회계',
  practice    boolean not null default false,
  status      text not null default 'draft' check (status in ('draft','posted','withdrawn','discarded')),
  period_from date, period_to date,
  file_name   text, file_paths text[] not null default '{}', file_hash text,
  stated_in   bigint, stated_out bigint,         -- 자료에 적힌 합계(대조용)
  replaces    bigint references public.fin_batches(id),
  note        text,
  created_by  uuid not null default auth.uid(), created_name text,
  created_at  timestamptz not null default now(), updated_at timestamptz not null default now(),
  posted_at   timestamptz, posted_name text
);
create table if not exists public.fin_rows (
  id        bigserial primary key,
  batch_id  bigint not null references public.fin_batches(id) on delete restrict,
  ord       int not null default 0,
  typ       text, d date, hang text, acct text, party text,
  amount    bigint not null default 0,
  memo      text, method text,
  skip      boolean not null default false,
  orig      jsonb,                               -- 처음 읽은 값(고친 것과 견주기)
  ledger_id bigint
);
create index if not exists fin_rows_batch on public.fin_rows(batch_id);
create table if not exists public.fin_hist (
  id bigserial primary key, at timestamptz not null default now(),
  uid uuid default auth.uid(), who text, act text not null,
  batch_id bigint, row_id bigint, reason text, detail jsonb
);
create index if not exists fin_hist_batch on public.fin_hist(batch_id);
create table if not exists public.fin_closed (
  ym text primary key check (ym ~ '^\d{4}-\d{2}$'),
  at timestamptz not null default now(), who text, income bigint, expense bigint
);
alter table public.offerings add column if not exists batch_id bigint;
alter table public.offerings add column if not exists fund text default '일반회계';
alter table public.expenses  add column if not exists batch_id bigint;
alter table public.expenses  add column if not exists fund text default '일반회계';
create index if not exists offerings_batch on public.offerings(batch_id) where batch_id is not null;
create index if not exists expenses_batch  on public.expenses(batch_id)  where batch_id is not null;

-- 표는 직접 못 보고 못 고친다. 모두 아래 함수로만.
do $$ declare t text; begin
  foreach t in array array['fin_roles','fin_accts','fin_batches','fin_rows','fin_hist','fin_closed'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

insert into public.app_settings(key, value) values ('fin_start', '2027-01-01') on conflict (key) do nothing;

-- 항목표: 재정부 프로그램(사무장365)의 항·목 + 홈페이지 계정 이름. alias = 재정부 프로그램에서 쓰는 다른 이름
insert into public.fin_accts(typ, hang, moku, sort, alias) values
 ('수입','주일헌금','십일조헌금',10,'{십일조,십일조헌금}'), ('수입','주일헌금','주일헌금',11,'{주정헌금,주일,헌금함}'),
 ('수입','주일헌금','감사헌금',12,'{감사}'), ('수입','주일헌금','주일학교헌금',13,'{주일학교,교회학교헌금}'),
 ('수입','절기헌금','부활절헌금',20,'{부활주일감사,부활절감사,부활절}'), ('수입','절기헌금','맥추감사',21,'{맥추감사헌금,맥추절}'),
 ('수입','절기헌금','추수감사',22,'{추수감사헌금,추수감사절}'), ('수입','절기헌금','성탄절헌금',23,'{성탄절감사,성탄감사,성탄헌금,성탄절}'),
 ('수입','절기헌금','신년감사',24,'{신년감사헌금,신년헌금}'), ('수입','절기헌금','송구영신헌금',25,'{송구영신}'),
 ('수입','목적헌금','선교헌금',30,'{선교}'), ('수입','목적헌금','일천번헌금',31,'{일천번,일천번제,일천번제헌금}'),
 ('수입','목적헌금','차량헌금',32,'{차량}'), ('수입','목적헌금','구역헌금',33,'{구역}'), ('수입','목적헌금','세례교인헌금',34,'{세례교인}'),
 ('수입','목적헌금','특별헌금',35,'{}'), ('수입','목적헌금','헌신헌금',36,'{헌신예배헌금}'), ('수입','목적헌금','구제헌금',37,'{구제}'),
 ('수입','목적헌금','대심방헌금',38,'{심방헌금,심방감사}'), ('수입','목적헌금','부흥회헌금',39,'{사경회헌금}'), ('수입','목적헌금','기타헌금',40,'{}'),
 ('수입','기타수입','특별수입',50,'{}'), ('수입','기타수입','이자수입',51,'{예금이자,이자}'), ('수입','기타수입','기타수입',52,'{환불,잡수입}'),
 ('지출','예배비','성가대비',110,'{찬양대비}'), ('지출','예배비','예배장식비',111,'{꽃꽂이}'), ('지출','예배비','특별예배비',112,'{}'),
 ('지출','교육비','사무행정비',120,'{행정비}'), ('지출','교육비','주일학교 교육',121,'{주일학교교육비,주일학교}'), ('지출','교육비','청지기 교육',122,'{청지기교육비}'),
 ('지출','전도비','전도,선교비',130,'{전도선교비,선교비,전도비}'), ('지출','전도비','상회비',131,'{노회비}'), ('지출','전도비','심방비',132,'{}'), ('지출','전도비','부흥회비',133,'{사경회비}'),
 ('지출','목회비','목사사례비',140,'{사례비,담임목사사례비}'), ('지출','목회비','목회활동비',141,'{목활비}'), ('지출','목회비','목회도서비',142,'{도서비}'),
 ('지출','목회비','목회수양비',143,'{}'), ('지출','목회비','은급비',144,'{}'), ('지출','목회비','원로목사사례비',145,'{}'), ('지출','목회비','후생비',146,'{}'), ('지출','목회비','자녀교육비',147,'{}'),
 ('지출','관리운영비','공공요금',150,'{전기요금,전기료,수도요금,통신비}'), ('지출','관리운영비','시설,비품관리비',151,'{시설비품관리비,비품·시설보수}'), ('지출','관리운영비','비품수리비',152,'{}'),
 ('지출','관리운영비','식당운영비',153,'{식비}'), ('지출','관리운영비','연료비',154,'{}'), ('지출','관리운영비','자동차관리비',155,'{차량유지비,차량유지보수,주유비}'),
 ('지출','관리운영비','부지이용비',156,'{}'), ('지출','관리운영비','차량헌금',157,'{}'),
 ('지출','친교비','경조비',160,'{}'), ('지출','친교비','교회행사비',161,'{행사비}'), ('지출','친교비','선물',162,'{선물비}'), ('지출','친교비','접대비',163,'{}'),
 ('지출','기타','구역지출',170,'{}'), ('지출','기타','기타지출',171,'{기타}'), ('지출','기타','예비비',172,'{}')
on conflict (typ, moku) do nothing;

-- ② 권한 -----------------------------------------------------------------
create or replace function public.fin_role()
returns text language sql stable security definer set search_path = public as $$
  select case when public.am_owner() then 'owner'
    else (select r.role from public.fin_roles r join public.profiles p on p.id = r.uid
           where r.uid = auth.uid() and p.suspended_at is null and p.merged_into is null) end
$$;
create or replace function public.fin_need(p_level text default 'member')
returns text language plpgsql stable security definer set search_path = public as $$
declare r text := public.fin_role();
begin
  if r is null then raise exception '재정부 권한이 없습니다. 담임목사님께 말씀해 주세요.'; end if;
  if p_level = 'head'  and r not in ('head','owner') then raise exception '재정부장만 할 수 있습니다.'; end if;
  if p_level = 'owner' and r <> 'owner' then raise exception '담임목사님만 할 수 있습니다.'; end if;
  return r;
end $$;
create or replace function public.fin_who()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select nullif(trim(member_name),'') from public.member_links where user_id = auth.uid()),
                  (select nullif(trim(name),'') from public.profiles where id = auth.uid()), '이름 없음')
$$;
create or replace function public.fin_log(p_act text, p_batch bigint, p_row bigint, p_reason text, p_detail jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.fin_hist(who, act, batch_id, row_id, reason, detail)
  values (public.fin_who(), p_act, p_batch, p_row, nullif(trim(coalesce(p_reason,'')),''), p_detail)
$$;

create or replace function public.fin_people()
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fin_need('owner');
  return coalesce((select json_agg(x order by (x.role is null), x.role, x.name) from (
    select p.id as uid, coalesce(nullif(l.member_name,''), p.name) as name, g.role as office, r.role, r.updated_at
      from public.profiles p join public.member_links l on l.user_id = p.id
      left join public.fin_roles r on r.uid = p.id
      left join public.gyojeok g on g.member_key = l.member_key and coalesce(l.member_key,'') <> ''
     where (l.member_status = '정회원' or r.role is not null) and p.suspended_at is null and p.merged_into is null
       and not exists (select 1 from public.site_owners o where o.uid = p.id)) x), '[]'::json);
end $$;
create or replace function public.fin_role_set(p_uid uuid, p_role text)
returns json language plpgsql security definer set search_path = public as $$
declare old text; nm text; nr text := nullif(trim(coalesce(p_role,'')),'');
begin
  perform public.fin_need('owner');
  if nr is not null and nr not in ('head','member') then raise exception '권한은 부장·부원 가운데 하나입니다.'; end if;
  if nr is not null and not exists (select 1 from public.member_links where user_id = p_uid and member_status = '정회원') then
    raise exception '정회원에게만 줄 수 있습니다.'; end if;
  select role into old from public.fin_roles where uid = p_uid;
  if old is not distinct from nr then return json_build_object('ok', true); end if;
  if nr is null then delete from public.fin_roles where uid = p_uid;
  else insert into public.fin_roles(uid, role) values (p_uid, nr)
       on conflict (uid) do update set role = excluded.role, updated_at = now(), updated_by = auth.uid(); end if;
  select coalesce(nullif(l.member_name,''), p.name) into nm from public.profiles p left join public.member_links l on l.user_id = p.id where p.id = p_uid;
  perform public.fin_log(case when nr is null then '권한 거둠' else '권한 줌' end, null, null, null, jsonb_build_object('이름', nm, '전', old, '후', nr));
  insert into public.access_log(actor, target, what, detail) values (auth.uid(), p_uid, '권한', jsonb_build_object('fin_role', jsonb_build_array(old, nr)));
  return json_build_object('ok', true);
end $$;

-- ③ 월 마감: 마감한 달의 날짜·금액·항목은 어느 화면에서도 못 바꾼다(교적 연결·메모는 됨) -----------------
create or replace function public.fin_is_closed(p_d date)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.fin_closed where ym = to_char(p_d, 'YYYY-MM'))
$$;
create or replace function public.fin_closed_guard()
returns trigger language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; k text; dk text := case when tg_table_name = 'offerings' then 'offer_date' else 'exp_date' end; hit boolean := false;
begin
  if tg_op <> 'INSERT' then o := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then n := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then
    foreach k in array array[dk,'amount','category','account','fund'] loop
      if o->k is distinct from n->k then hit := true; end if;
    end loop;
    if not hit then return new; end if;
  end if;
  if (o is not null and public.fin_is_closed((o->>dk)::date)) or (n is not null and public.fin_is_closed((n->>dk)::date)) then
    raise exception '%월은 마감되어 장부를 바꿀 수 없습니다. 담임목사님이 마감을 풀어야 합니다.', to_char(coalesce((n->>dk)::date, (o->>dk)::date), 'YYYY년 MM');
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists trg_fin_closed on public.offerings;
create trigger trg_fin_closed before insert or update or delete on public.offerings for each row execute function public.fin_closed_guard();
drop trigger if exists trg_fin_closed on public.expenses;
create trigger trg_fin_closed before insert or update or delete on public.expenses for each row execute function public.fin_closed_guard();

-- ④ 한 장부로 모아 보기(함수 안에서만 씀) --------------------------------------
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
   where not p_practice and e.exp_date between p_from and p_to and (p_fund is null or coalesce(e.fund,'일반회계') = p_fund)
  union all
  select 'p', r.id, r.typ, r.d, coalesce(nullif(r.hang,''), a.hang, '기타'), r.acct, r.party, r.amount, r.memo, r.method, b.fund, b.id, r.id
    from public.fin_rows r join public.fin_batches b on b.id = r.batch_id left join public.fin_accts a on a.typ = r.typ and a.moku = r.acct
   where p_practice and b.practice and b.status = 'posted' and not r.skip and r.d between p_from and p_to and (p_fund is null or b.fund = p_fund)
$$;

-- ⑤ 첫 화면에 필요한 것 ---------------------------------------------------
create or replace function public.fin_boot()
returns json language plpgsql stable security definer set search_path = public as $$
declare r text := public.fin_need();
begin
  return json_build_object('role', r, 'name', public.fin_who(), 'uid', auth.uid(),
    'today', (now() at time zone 'Asia/Seoul')::date,
    'start', (select value from public.app_settings where key = 'fin_start'),
    'accts', (select json_agg(json_build_object('typ',typ,'hang',hang,'moku',moku,'alias',alias) order by typ, sort, id) from public.fin_accts),
    'funds', (select json_agg(f order by f <> '일반회계', f) from (select distinct fund f from public.fin_batches where status <> 'discarded' union select '일반회계' union select '일천번헌금' union select '차량헌금') q),
    'budget', (select coalesce(json_agg(json_build_object('typ',atype,'moku',name,'amt',budget)),'[]') from public.budget where budget > 0),
    'closed', (select coalesce(json_agg(c order by c.ym),'[]') from public.fin_closed c),
    'carry', (select coalesce(json_object_agg(substr(key,11), value),'{}') from public.app_settings where key like 'carryover\_%'));
end $$;
create or replace function public.fin_acct_add(p_typ text, p_hang text, p_moku text)
returns json language plpgsql security definer set search_path = public as $$
begin
  perform public.fin_need();
  if coalesce(trim(p_moku),'') = '' or coalesce(trim(p_hang),'') = '' then raise exception '항과 목 이름을 적어 주세요.'; end if;
  insert into public.fin_accts(typ,hang,moku) values (p_typ, trim(p_hang), trim(p_moku)) on conflict (typ,moku) do nothing;
  perform public.fin_log('항목 더함', null, null, null, jsonb_build_object('구분',p_typ,'항',p_hang,'목',p_moku));
  return json_build_object('ok', true);
end $$;
create or replace function public.fin_carry_set(p_year int, p_amt bigint)
returns json language plpgsql security definer set search_path = public as $$
declare old text; k text := 'carryover_' || p_year;
begin
  perform public.fin_need('head');
  if p_year not between 2020 and 2100 then raise exception '연도를 확인해 주세요.'; end if;
  if exists (select 1 from public.fin_closed where ym like p_year || '-%') then raise exception '마감한 달이 있는 해의 이월금은 바꿀 수 없습니다.'; end if;
  select value into old from public.app_settings where key = k;
  insert into public.app_settings(key, value) values (k, p_amt::text) on conflict (key) do update set value = excluded.value;
  perform public.fin_log('이월금 정함', null, null, null, jsonb_build_object('연도',p_year,'전',old,'후',p_amt));
  return json_build_object('ok', true);
end $$;

-- ⑥ 올린 묶음 -------------------------------------------------------------
create or replace function public.fin_mine(p_b public.fin_batches)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if public.fin_need() = 'member' and p_b.created_by <> auth.uid() then
    raise exception '다른 분(%)이 올린 자료는 재정부장이나 담임목사님만 바꿀 수 있습니다.', coalesce(p_b.created_name,''); end if;
end $$;

create or replace function public.fin_batch_save(p jsonb)
returns json language plpgsql security definer set search_path = public as $$
declare b public.fin_batches; was boolean := false; o public.fin_rows; nr jsonb; keep bigint[] := '{}'; bid bigint := nullif(p->>'id','')::bigint; n int := jsonb_array_length(coalesce(p->'rows','[]')); x text;
begin
  perform public.fin_need();
  if n > 5000 then raise exception '한 번에 5,000줄까지 올릴 수 있습니다. 파일을 나눠 주세요.'; end if;
  if coalesce(trim(p->>'title'),'') = '' then raise exception '자료 이름을 적어 주세요.'; end if;
  for x in select jsonb_array_elements_text(coalesce(p->'file_paths','[]')) loop
    if bid is null and split_part(x,'/',1) <> auth.uid()::text then raise exception '파일 경로가 맞지 않습니다.'; end if;
  end loop;
  if bid is not null then
    select * into b from public.fin_batches where id = bid for update;
    if not found then raise exception '자료를 찾지 못했습니다.'; end if;
    perform public.fin_mine(b);
    if b.status <> 'draft' then raise exception '이미 장부에 올린 자료입니다. 한 줄씩 고치거나 내린 뒤 고쳐 주세요.'; end if;
    update public.fin_batches set title = trim(p->>'title'), fund = coalesce(nullif(trim(p->>'fund'),''),'일반회계'),
      period_from = nullif(p->>'period_from','')::date, period_to = nullif(p->>'period_to','')::date, summary = coalesce((p->>'summary')::boolean, false),
      stated_in = nullif(p->>'stated_in','')::bigint, stated_out = nullif(p->>'stated_out','')::bigint, note = nullif(p->>'note',''), updated_at = now() where id = bid;
    was := b.posted_at is not null;   -- 한 번 장부에 올랐던 자료: 내린 뒤 고친 것도 줄마다 '전 → 후'를 남긴다
    if was then
      for o in select * from public.fin_rows where batch_id = bid order by ord loop
        nr := null; select e.v into nr from jsonb_array_elements(coalesce(p->'rows','[]')) e(v) where e.v->>'id' = o.id::text limit 1;
        if nr is null or (coalesce((nr->>'skip')::boolean,false) and not o.skip) then
          if not o.skip then perform public.fin_log('한 줄 뺌', bid, o.id, '내린 뒤 고침', to_jsonb(o) - 'orig'); end if;
        elsif (nullif(nr->>'amount','')::bigint, nullif(nr->>'d','')::date, nullif(trim(nr->>'acct'),''), nullif(trim(nr->>'party'),'')) is distinct from (o.amount, o.d, o.acct, o.party) then
          perform public.fin_log('한 줄 고침', bid, o.id, '내린 뒤 고침', jsonb_build_object(
            '전', jsonb_build_object('d',o.d,'acct',o.acct,'party',o.party,'amount',o.amount,'memo',o.memo),
            '후', jsonb_build_object('d',nr->>'d','acct',nr->>'acct','party',nr->>'party','amount',nullif(nr->>'amount','')::bigint,'memo',nr->>'memo')));
        end if;
      end loop;
    end if;
    keep := array(select id from public.fin_rows where batch_id = bid);
    delete from public.fin_rows where batch_id = bid;
  else
    if nullif(p->>'replaces','') is not null then
      perform public.fin_need('head');
      select * into b from public.fin_batches where id = (p->>'replaces')::bigint;
      if not found then raise exception '바꿀 자료를 찾지 못했습니다.'; end if;
      perform public.fin_mine(b);
      if b.practice <> coalesce((p->>'practice')::boolean,false) then raise exception '연습 자료와 실제 자료를 서로 바꿀 수 없습니다.'; end if;
    end if;
    insert into public.fin_batches(title, kind, summary, fund, practice, period_from, period_to, file_name, file_paths, file_hash, stated_in, stated_out, replaces, note, created_name)
    values (trim(p->>'title'), coalesce(p->>'kind','file'), coalesce((p->>'summary')::boolean,false), coalesce(nullif(trim(p->>'fund'),''),'일반회계'), coalesce((p->>'practice')::boolean,false),
      nullif(p->>'period_from','')::date, nullif(p->>'period_to','')::date, p->>'file_name',
      array(select jsonb_array_elements_text(coalesce(p->'file_paths','[]'))), nullif(p->>'file_hash',''),
      nullif(p->>'stated_in','')::bigint, nullif(p->>'stated_out','')::bigint, nullif(p->>'replaces','')::bigint, nullif(p->>'note',''), public.fin_who())
    returning id into bid;
    perform public.fin_log('자료 넣음', bid, null, null, jsonb_build_object('줄',n,'파일',p->>'file_name'));
  end if;
  insert into public.fin_rows(id, batch_id, ord, typ, d, hang, acct, party, amount, memo, method, skip, orig)
  select case when nullif(r->>'id','')::bigint = any(keep) then (r->>'id')::bigint else nextval(pg_get_serial_sequence('public.fin_rows','id')) end, bid, i::int, nullif(r->>'typ',''), nullif(r->>'d','')::date, nullif(trim(r->>'hang'),''), nullif(trim(r->>'acct'),''), nullif(trim(r->>'party'),''),
         coalesce(nullif(r->>'amount','')::bigint,0), nullif(trim(r->>'memo'),''), nullif(r->>'method',''), coalesce((r->>'skip')::boolean,false), r->'orig'
    from jsonb_array_elements(coalesce(p->'rows','[]')) with ordinality t(r,i);
  return json_build_object('ok', true, 'id', bid);
end $$;

-- 장부와 겹치는지: [{row, why}] — exact 같은 줄이 이미 있음 / sum 그 날(기간) 그 항목이 이미 장부에 있는데 이쪽은 합계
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
    select r.*, row_number() over (partition by typ, d, acct, amount, regexp_replace(coalesce(party,''),'\s','','g') order by ord) as nth from public.fin_rows r where batch_id = b.id and not skip and d is not null
  ), bk as materialized (
    select * from public.fin_book(coalesce(least(b.period_from,(select min(d) from rr)),'2000-01-01'), coalesce(greatest(b.period_to,(select max(d) from rr)),'2000-01-01'), b.practice, b.fund)
     where batch_id is distinct from b.id and batch_id is distinct from b.replaces
  ), h as (
    select rr.id, rr.ord, 'exact' as why, null::bigint as amt from rr
     where rr.nth <= (select count(*) from bk where bk.typ = rr.typ and bk.d = rr.d and bk.acct = rr.acct and bk.amount = rr.amount
       and (regexp_replace(coalesce(bk.party,''),'\s','','g') = regexp_replace(coalesce(rr.party,''),'\s','','g') or (rr.typ = '지출' and (coalesce(rr.party,'')='' or coalesce(bk.party,'')=''))))
    union all
    select rr.id, rr.ord, 'sum', s.t from rr cross join lateral (
      select sum(bk.amount) t from bk where bk.typ = rr.typ and bk.acct = rr.acct
        and bk.d between case when b.summary then coalesce(b.period_from, rr.d) else rr.d end and case when b.summary then coalesce(b.period_to, rr.d) else rr.d end) s
     where s.t is not null and (b.summary or (rr.typ = '수입' and coalesce(rr.party,'') = ''))
  )
  select json_agg(json_build_object('row',id,'ord',ord,'why',why,'amt',amt) order by ord) into hits
    from (select distinct on (id) * from h order by id, why) z;
  return json_build_object('files', coalesce(other,'[]'::json), 'rows', coalesce(hits,'[]'::json));
end $$;

-- 헌금자 이름 → 교적(딱 한 분일 때만). 두 이름이면 가장 먼저
create or replace function public.fin_member_key(p_name text)
returns text language plpgsql stable security definer set search_path = public as $$
declare nms text[]; k text;
begin
  nms := array(select trim(x) from regexp_split_to_table(regexp_replace(coalesce(p_name,''), '[()]', ' ', 'g'), '[·・,、/&＆\s]+') x where trim(x) <> '');
  if array_length(nms,1) is null or array_length(nms,1) > 6 then return null; end if;
  select g.member_key into k from public.gyojeok g join unnest(nms) with ordinality n(nm,i) on n.nm = g.name
   where coalesce(g.member_key,'') <> '' and (select count(*) from public.gyojeok g2 where g2.name = g.name) = 1
   order by (array_length(nms,1) > 1 and coalesce(g.head,'') not in ('', g.name)), n.i limit 1;
  return k;
end $$;

create or replace function public.fin_ledger_put(p_b public.fin_batches, p_r public.fin_rows)
returns bigint language plpgsql security definer set search_path = public as $$
declare lid bigint; h text;
begin
  if p_r.typ = '수입' then
    insert into public.offerings(offer_date, category, giver, member_key, amount, method, memo, source, batch_id, fund)
    values (p_r.d, p_r.acct, coalesce(p_r.party,''), public.fin_member_key(p_r.party), p_r.amount, p_r.method, p_r.memo, '재정부', p_b.id, p_b.fund) returning id into lid;
  else
    select hang into h from public.fin_accts where typ = '지출' and moku = p_r.acct;
    insert into public.expenses(exp_date, account, category, payee, amount, method, memo, batch_id, fund)
    values (p_r.d, p_r.acct, coalesce(p_r.hang, h), p_r.party, p_r.amount, p_r.method, p_r.memo, p_b.id, p_b.fund) returning id into lid;
  end if;
  return lid;
end $$;

create or replace function public.fin_withdraw_int(p_b public.fin_batches, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not p_b.practice then
    delete from public.offerings where batch_id = p_b.id;
    delete from public.expenses  where batch_id = p_b.id;
  end if;
  update public.fin_rows set ledger_id = null where batch_id = p_b.id;
  update public.fin_batches set status = 'withdrawn', updated_at = now() where id = p_b.id;
  perform public.fin_log('내림', p_b.id, null, p_reason, null);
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
  select string_agg(ord::text, ', ' order by ord) into bad from (select ord from public.fin_rows x where batch_id = p_id and not skip
     and (typ is null or typ not in ('수입','지출') or d is null or acct is null or amount = 0 or not exists (select 1 from public.fin_accts a where a.typ = x.typ and a.moku = x.acct)) order by ord limit 10) q;
  if bad is not null then raise exception '날짜·항목·금액이 빠졌거나 항목표에 없는 줄이 있습니다: %번째 줄', bad; end if;
  if not exists (select 1 from public.fin_rows where batch_id = p_id and not skip) then raise exception '올릴 줄이 없습니다.'; end if;
  if not b.practice then
    select value::date into st from public.app_settings where key = 'fin_start';
    if exists (select 1 from public.fin_rows where batch_id = p_id and not skip and d < st) then
      raise exception '실제 장부는 %부터 적습니다. 그 전 날짜가 들어 있습니다(연습은 연습장에서).', to_char(st,'YYYY년 FMMM월 FMDD일'); end if;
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

-- 내리기(withdraw) · 다시 고칠 수 있게 되돌리기(reopen) · 안 쓰는 자료 치우기(discard)
create or replace function public.fin_batch_act(p_id bigint, p_act text, p_reason text default null)
returns json language plpgsql security definer set search_path = public as $$
declare b public.fin_batches;
begin
  select * into b from public.fin_batches where id = p_id for update;
  if not found then raise exception '자료를 찾지 못했습니다.'; end if;
  perform public.fin_mine(b);
  if p_act = 'withdraw' then
    perform public.fin_need('head');
    if b.status <> 'posted' then raise exception '장부에 올라가 있는 자료가 아닙니다.'; end if;
    if coalesce(trim(p_reason),'') = '' then raise exception '내리는 까닭을 적어 주세요.'; end if;
    perform public.fin_withdraw_int(b, p_reason);
  elsif p_act = 'reopen' then
    if b.status not in ('withdrawn','discarded') then raise exception '내린 자료만 다시 고칠 수 있습니다.'; end if;
    update public.fin_batches set status = 'draft', updated_at = now() where id = p_id;
    perform public.fin_log('다시 고치기', p_id, null, p_reason, null);
  elsif p_act = 'discard' then
    if b.status not in ('draft','withdrawn') then raise exception '장부에 올라간 자료는 먼저 내려 주세요.'; end if;
    update public.fin_batches set status = 'discarded', updated_at = now() where id = p_id;
    perform public.fin_log('치움', p_id, null, p_reason, null);
  else raise exception '알 수 없는 처리입니다.'; end if;
  return json_build_object('ok', true);
end $$;

-- 장부에 올린 뒤 한 줄 고치기 / 빼기(p = {remove:true})
create or replace function public.fin_row_edit(p_row bigint, p jsonb, p_reason text)
returns json language plpgsql security definer set search_path = public as $$
declare r public.fin_rows; n public.fin_rows; b public.fin_batches; st date; cnt int;
begin
  perform public.fin_need('head');
  select * into r from public.fin_rows where id = p_row for update;
  if not found then raise exception '줄을 찾지 못했습니다.'; end if;
  select * into b from public.fin_batches where id = r.batch_id for update;
  perform public.fin_mine(b);
  if b.status <> 'posted' or r.skip then raise exception '장부에 있는 줄이 아닙니다.'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception '고치는 까닭을 적어 주세요.'; end if;
  if coalesce((p->>'remove')::boolean,false) then
    if not b.practice then
      if r.typ = '수입' then delete from public.offerings where id = r.ledger_id and batch_id = b.id; else delete from public.expenses where id = r.ledger_id and batch_id = b.id; end if;
    end if;
    update public.fin_rows set skip = true, ledger_id = null where id = p_row;
    perform public.fin_log('한 줄 뺌', b.id, p_row, p_reason, to_jsonb(r) - 'orig');
    return json_build_object('ok', true);
  end if;
  n := r;
  if p ? 'd'      then n.d := nullif(p->>'d','')::date; end if;
  if p ? 'acct'   then n.acct := nullif(trim(p->>'acct'),''); end if;
  if p ? 'party'  then n.party := nullif(trim(p->>'party'),''); end if;
  if p ? 'amount' then n.amount := coalesce(nullif(p->>'amount','')::bigint,0); end if;
  if p ? 'memo'   then n.memo := nullif(trim(p->>'memo'),''); end if;
  if n.d is null or n.amount = 0 then raise exception '날짜와 금액을 적어 주세요.'; end if;
  select hang into n.hang from public.fin_accts where typ = n.typ and moku = n.acct;
  if not found then raise exception '항목표에 없는 항목입니다.'; end if;
  if not b.practice then
    select value::date into st from public.app_settings where key = 'fin_start';
    if n.d < st then raise exception '실제 장부 시작일보다 앞선 날짜입니다.'; end if;
    if r.typ = '수입' then
      update public.offerings set offer_date = n.d, category = n.acct, giver = coalesce(n.party,''), amount = n.amount, memo = n.memo,
        member_key = case when n.party is distinct from r.party then public.fin_member_key(n.party) else member_key end where id = r.ledger_id and batch_id = b.id;
    else
      update public.expenses set exp_date = n.d, account = n.acct, category = n.hang, payee = n.party, amount = n.amount, memo = n.memo where id = r.ledger_id and batch_id = b.id;
    end if;
    get diagnostics cnt = row_count;
    if cnt <> 1 then raise exception '장부에서 이 줄을 찾지 못했습니다. 재정관리에서 이미 지운 것 같습니다.'; end if;
  end if;
  update public.fin_rows set d = n.d, hang = n.hang, acct = n.acct, party = n.party, amount = n.amount, memo = n.memo where id = p_row;
  perform public.fin_log('한 줄 고침', b.id, p_row, p_reason, jsonb_build_object(
    '전', jsonb_build_object('d',r.d,'acct',r.acct,'party',r.party,'amount',r.amount,'memo',r.memo),
    '후', jsonb_build_object('d',n.d,'acct',n.acct,'party',n.party,'amount',n.amount,'memo',n.memo)));
  return json_build_object('ok', true);
end $$;

-- 한 줄이 지금까지 어떻게 고쳐졌나: [{at,who,reason,before,after}]
create or replace function public.fin_changes(p_row bigint)
returns json language sql stable security definer set search_path = public as $$
  select json_agg(json_build_object('at',at,'who',who,'reason',reason,'before',detail->'전','after',detail->'후') order by id)
    from public.fin_hist where row_id = p_row and act = '한 줄 고침'
$$;
create index if not exists fin_hist_row on public.fin_hist(row_id) where row_id is not null;

create or replace function public.fin_batch_list(p_practice boolean)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fin_need();
  return coalesce((select json_agg(x order by x.id desc) from (
    select b.id, b.title, b.kind, b.fund, b.status, b.summary, b.period_from, b.period_to, b.file_name, b.created_by, b.created_name, b.created_at, b.posted_at, b.posted_name, b.replaces,
      s.n, s.income, s.expense, s.dmin, s.dmax
      from public.fin_batches b left join lateral (select count(*) n, coalesce(sum(amount) filter (where typ='수입'),0) income, coalesce(sum(amount) filter (where typ='지출'),0) expense, min(d) dmin, max(d) dmax
        from public.fin_rows where batch_id = b.id and not skip) s on true
     where b.practice = p_practice order by b.id desc limit 1000) x), '[]'::json);
end $$;
create or replace function public.fin_batch_get(p_id bigint)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fin_need();
  return (select json_build_object('batch', to_jsonb(b),
     'rows', (select coalesce(json_agg(to_jsonb(r) || jsonb_build_object('chg', public.fin_changes(r.id)) order by r.ord, r.id),'[]') from public.fin_rows r where r.batch_id = b.id),
     'hist', (select coalesce(json_agg(json_build_object('at',h.at,'who',h.who,'act',h.act,'reason',h.reason,'detail',h.detail) order by h.id desc),'[]') from public.fin_hist h where h.batch_id = b.id))
    from public.fin_batches b where b.id = p_id);
end $$;

-- ⑦ 장부·통계 -------------------------------------------------------------
create or replace function public.fin_ledger(p jsonb)
returns json language plpgsql stable security definer set search_path = public as $$
declare q text := nullif(trim(p->>'q'),''); lim int := least(coalesce((p->>'limit')::int,100),20000); off int := coalesce((p->>'offset')::int,0);
begin
  perform public.fin_need();
  return (with f as materialized (
    select * from public.fin_book((p->>'from')::date, (p->>'to')::date, coalesce((p->>'practice')::boolean,false), nullif(p->>'fund',''))
     where (nullif(p->>'typ','') is null or typ = p->>'typ') and (nullif(p->>'acct','') is null or acct = p->>'acct')
       and (q is null or concat_ws(' ', acct, hang, party, memo, amount::text) ilike '%' || replace(replace(replace(q,'\','\\'),'%','\%'),'_','\_') || '%' or amount::text = replace(q,',','')))
    select json_build_object('n', (select count(*) from f), 'income', (select coalesce(sum(amount),0) from f where typ='수입'), 'expense', (select coalesce(sum(amount),0) from f where typ='지출'),
      'rows', coalesce((select json_agg(z) from (select f.*, public.fin_changes(f.row_id) as chg from f order by d desc, typ, src, id desc limit lim offset off) z),'[]'::json)));
end $$;
create or replace function public.fin_stats(p_from date, p_to date, p_unit text, p_practice boolean, p_fund text default null)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fin_need();
  if p_to < p_from or p_to - p_from > 366 * 15 then raise exception '기간을 확인해 주세요.'; end if;
  return coalesce((select json_agg(json_build_object('p',p,'typ',typ,'hang',hang,'acct',acct,'amt',amt,'n',n)) from (
    select case p_unit when 'week' then (d - extract(dow from d)::int) when 'year' then date_trunc('year',d)::date else date_trunc('month',d)::date end as p,
      typ, hang, acct, sum(amount) amt, count(*) n
      from public.fin_book(p_from, p_to, p_practice, nullif(p_fund,'')) group by 1,2,3,4 order by 1) z), '[]'::json);
end $$;
create or replace function public.fin_month_close(p_ym text, p_close boolean, p_reason text default null)
returns json language plpgsql security definer set search_path = public as $$
declare a date := (p_ym || '-01')::date; z date := (a + interval '1 month - 1 day')::date; i bigint; e bigint;
begin
  perform public.fin_need(case when p_close then 'head' else 'owner' end);
  if p_close then
    if z >= (now() at time zone 'Asia/Seoul')::date then raise exception '그 달이 지난 뒤에 마감할 수 있습니다.'; end if;
    if a < (select date_trunc('month', value::date) from public.app_settings where key = 'fin_start') then raise exception '실제 장부를 시작하기 전 달입니다.'; end if;
    if exists (select 1 from public.fin_batches b join public.fin_rows r on r.batch_id = b.id where b.status = 'draft' and not b.practice and not r.skip and r.d between a and z) then
      raise exception '아직 장부에 올리지 않은 이 달 자료가 있습니다. 올리거나 치운 뒤 마감해 주세요.'; end if;
    select coalesce(sum(amount) filter (where typ='수입'),0), coalesce(sum(amount) filter (where typ='지출'),0) into i, e from public.fin_book(a, z, false, null);
    insert into public.fin_closed(ym, who, income, expense) values (p_ym, public.fin_who(), i, e) on conflict (ym) do nothing;
    perform public.fin_log('월 마감', null, null, p_reason, jsonb_build_object('달',p_ym,'수입',i,'지출',e));
  else
    if coalesce(trim(p_reason),'') = '' then raise exception '마감을 푸는 까닭을 적어 주세요.'; end if;
    delete from public.fin_closed where ym = p_ym;
    perform public.fin_log('마감 풂', null, null, p_reason, jsonb_build_object('달',p_ym));
  end if;
  return json_build_object('ok', true);
end $$;
create or replace function public.fin_hist_list(p_limit int default 200)
returns json language plpgsql stable security definer set search_path = public as $$
begin
  perform public.fin_need();
  return coalesce((select json_agg(z) from (select h.at, h.who, h.act, h.reason, h.detail, h.batch_id, b.title, b.practice from public.fin_hist h left join public.fin_batches b on b.id = h.batch_id
    order by h.id desc limit least(p_limit, 1000)) z), '[]'::json);
end $$;

-- ⑧ 부를 수 있는 함수만 연다 ----------------------------------------------
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('fin_role','fin_need','fin_who','fin_log','fin_people','fin_role_set','fin_is_closed','fin_closed_guard','fin_book','fin_boot','fin_acct_add','fin_carry_set',
      'fin_mine','fin_batch_save','fin_batch_check','fin_member_key','fin_ledger_put','fin_withdraw_int','fin_batch_post','fin_batch_act','fin_row_edit','fin_changes','fin_batch_list','fin_batch_get','fin_ledger','fin_stats','fin_month_close','fin_hist_list') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname not in ('fin_need','fin_who','fin_log','fin_is_closed','fin_closed_guard','fin_book','fin_mine','fin_member_key','fin_ledger_put','fin_withdraw_int','fin_changes') then
      execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;

-- ⑨ 원본 보관함(비공개): 넣기·보기만. 고치기·지우기는 아무도 못 함(5년 보관) ------------------
insert into storage.buckets (id, name, public, file_size_limit) values ('fin-docs', 'fin-docs', false, 15728640) on conflict (id) do nothing;
drop policy if exists fin_docs_insert on storage.objects;
create policy fin_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fin-docs' and public.fin_role() is not null and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists fin_docs_select on storage.objects;
create policy fin_docs_select on storage.objects for select to authenticated using (bucket_id = 'fin-docs' and public.fin_role() is not null);

-- ⑩ 메뉴: my_perms 에 finRole 더함(2026-12-01 판 그대로 + 한 칸)
create or replace function public.my_perms()
returns json language sql security definer stable set search_path = public as $$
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
    'finRole',     public.fin_role(),
    'status',      coalesce((select member_status from public.member_links where user_id = auth.uid()), '준회원')
  )
$$;
select '온라인 재정부 준비 끝' as result, (select count(*) from public.fin_accts) as accounts;
