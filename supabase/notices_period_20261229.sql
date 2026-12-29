-- 공지사항에 갈래와 공지 기간 칸을 더한다 (2026-12-29 목사님). 여러 번 실행해도 안전하고, 있던 글은 그대로다.
alter table public.notices add column if not exists category  text;
alter table public.notices add column if not exists starts_on date;
alter table public.notices add column if not exists ends_on   date;
alter table public.notices drop constraint if exists notices_period_ok;
alter table public.notices add constraint notices_period_ok check (starts_on is null or ends_on is null or starts_on <= ends_on);
notify pgrst, 'reload schema';
select (select count(*) from public.notices) as notices,
       (select string_agg(tgname, ', ') from pg_trigger where tgrelid = 'public.notices'::regclass and not tgisinternal) as triggers,
       (select string_agg(column_name, ', ' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='notices') as cols;
