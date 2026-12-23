-- 목회자 보안함 (2026-12-23): 담임목사(최고 운영자, site_owners)만 보고 올리고 지우는 비공개 문서 칸.
-- 더하기만 하는 SQL. 여러 번 실행해도 된다. 관리자·재정부도 못 본다.
create table if not exists public.owner_files (
  id bigint generated always as identity primary key,
  folder text not null default '기타', title text not null, note text,
  path text not null unique, file_name text not null, size bigint, created_at timestamptz not null default now()
);
create table if not exists public.owner_file_log (
  id bigint generated always as identity primary key, at timestamptz not null default now(), act text not null, title text, device text
);
alter table public.owner_files enable row level security;
alter table public.owner_file_log enable row level security;
revoke all on public.owner_files, public.owner_file_log from anon, authenticated;
grant select, insert, update, delete on public.owner_files to authenticated;
grant select, insert on public.owner_file_log to authenticated;          -- 연 기록은 고치거나 지울 수 없다
do $$ begin
  if not exists (select 1 from pg_policies where policyname = 'owner_files_owner') then
    create policy owner_files_owner on public.owner_files for all to authenticated using (public.am_owner()) with check (public.am_owner());
    create policy owner_log_read on public.owner_file_log for select to authenticated using (public.am_owner());
    create policy owner_log_add on public.owner_file_log for insert to authenticated with check (public.am_owner());
  end if;
end $$;
insert into storage.buckets (id, name, public, file_size_limit) values ('owner-vault', 'owner-vault', false, 31457280)
on conflict (id) do update set public = false;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and policyname = 'owner_vault_owner') then
    create policy owner_vault_owner on storage.objects for all to authenticated
      using (bucket_id = 'owner-vault' and public.am_owner()) with check (bucket_id = 'owner-vault' and public.am_owner());
  end if;
end $$;
notify pgrst, 'reload schema';
