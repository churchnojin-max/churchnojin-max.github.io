-- 교회 서류 발급 신청 (2026-12-12 목사님: 고유번호증·총회 소속증명서 같은 교회 서류를
-- 성도가 홈페이지에서 신청 → 목사님이 보고 승인 → 그 성도가 내려받기)
--
--   신청할 수 있는 사람 : 교적 인증을 마친 정회원(정지된 계정 X). 발행 사유를 꼭 적는다.
--   승인                : 최고 운영자(목사님)만. 새 신청은 사무실 PC LoginWatch(5분마다)가 텔레그램으로 알린다.
--   내려받기            : 승인된 때부터 7일 안에 2번까지. 받을 때마다 횟수가 줄고 기록(church_doc_log)이 남는다.
--   파일 접근           : 서류 파일은 그대로 비공개 저장소 church-docs. 신청자는 [내려받기]를 누른 그 순간(2분)만
--                         자기 승인 건의 파일 하나에 열람 주소를 받을 수 있다(저장소 규칙 doc_req_can_read).
--   서류 자체(church_docs)는 신청자에게 보이지 않는다 — 이름 목록만 doc_req_catalog 로.
-- 이 파일은 여러 번 실행해도 됩니다. church_docs_20261126.sql 을 먼저 실행한 뒤여야 합니다.

-- ① 신청 표
create table if not exists public.doc_requests (
  id            bigint generated always as identity primary key,
  uid           uuid not null references auth.users(id) on delete cascade,
  doc_key       text not null,                 -- church_docs.doc_key (bizno · presb …)
  doc_name      text not null,                 -- 신청 때 서류 이름(표시용)
  purpose       text not null,                 -- 발행 사유
  status        text not null default '대기' check (status in ('대기', '승인', '거절', '취소')),
  created_at    timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid,
  decide_note   text,                          -- 거절 까닭 등(신청자에게 보임)
  expires_at    timestamptz,                   -- 승인 + 7일
  max_takes     int not null default 2,
  takes         int not null default 0,
  last_take_at  timestamptz,
  notified      boolean not null default false -- 텔레그램 알림 보냈나
);
create index if not exists doc_requests_uid_idx on public.doc_requests (uid, created_at desc);
create index if not exists doc_requests_status_idx on public.doc_requests (status, created_at desc);
alter table public.doc_requests enable row level security;
revoke all on public.doc_requests from anon, authenticated;   -- 홈페이지에서는 아래 함수로만

-- ② 신청할 수 있나 (정회원 · 정지 아님)
create or replace function public.doc_req_can_apply()
returns boolean language sql stable security definer set search_path = public as $$
  select auth.uid() is not null
     and not exists (select 1 from public.profiles p where p.id = auth.uid() and (p.suspended_at is not null or p.merged_into is not null))
     and exists (select 1 from public.member_links m where m.user_id = auth.uid() and m.member_status = '정회원');
$$;
revoke all on function public.doc_req_can_apply() from public, anon;
grant execute on function public.doc_req_can_apply() to authenticated;

-- ②-2 신청할 수 있는 서류 = 고유번호증(bizno) · 노회 소속 증명서(presb) · 이름에 '소속'과 '증명'이 든 서류(총회 소속증명서 등)
--      통장 사본·정관은 신청 대상이 아니다.
create or replace function public.doc_req_allowed(p_key text, p_name text)
returns boolean language sql immutable as $$
  select p_key in ('bizno', 'presb') or (coalesce(p_name, '') like '%소속%' and coalesce(p_name, '') like '%증명%');
$$;

-- ③ 신청할 수 있는 서류 목록 (지금 판만, 파일 정보는 주지 않음)
create or replace function public.doc_req_catalog()
returns table (doc_key text, name text, issued date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.doc_req_can_apply() then return; end if;
  return query select d.doc_key, d.name, d.issued from public.church_docs d
    where d.current and public.doc_req_allowed(d.doc_key, d.name) order by d.doc_key;
end $$;
revoke all on function public.doc_req_catalog() from public, anon;
grant execute on function public.doc_req_catalog() to authenticated;

-- ④ 신청하기
create or replace function public.doc_req_apply(p_doc_key text, p_purpose text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_name text; v_id bigint;
begin
  if not public.doc_req_can_apply() then raise exception '교적 인증을 마친 정회원만 신청할 수 있습니다'; end if;
  if length(btrim(coalesce(p_purpose, ''))) < 4 then raise exception '발행 사유를 적어 주세요'; end if;
  if length(p_purpose) > 300 then raise exception '발행 사유는 300자 안으로 적어 주세요'; end if;
  select d.name into v_name from public.church_docs d where d.doc_key = p_doc_key and d.current and public.doc_req_allowed(d.doc_key, d.name) limit 1;
  if v_name is null then raise exception '신청할 수 없는 서류입니다'; end if;
  if exists (select 1 from public.doc_requests r where r.uid = auth.uid() and r.doc_key = p_doc_key and r.status = '대기') then
    raise exception '이 서류는 이미 신청해 두셨습니다. 목사님 승인을 기다려 주세요';
  end if;
  if (select count(*) from public.doc_requests r where r.uid = auth.uid() and r.created_at > now() - interval '1 day') >= 5 then
    raise exception '하루에 다섯 번까지만 신청할 수 있습니다';
  end if;
  insert into public.doc_requests (uid, doc_key, doc_name, purpose) values (auth.uid(), p_doc_key, v_name, btrim(p_purpose))
  returning id into v_id;
  insert into public.church_doc_log (uid, action, detail) values (auth.uid(), '발급 신청', v_name);
  return v_id;
end $$;
revoke all on function public.doc_req_apply(text, text) from public, anon;
grant execute on function public.doc_req_apply(text, text) to authenticated;

-- ⑤ 내 신청 목록
create or replace function public.doc_req_mine()
returns table (id bigint, doc_name text, purpose text, status text, created_at timestamptz, decided_at timestamptz,
               decide_note text, expires_at timestamptz, takes_left int)
language sql stable security definer set search_path = public as $$
  select r.id, r.doc_name, r.purpose, r.status, r.created_at, r.decided_at, r.decide_note, r.expires_at,
         greatest(r.max_takes - r.takes, 0)
  from public.doc_requests r where r.uid = auth.uid() order by r.created_at desc limit 30;
$$;
revoke all on function public.doc_req_mine() from public, anon;
grant execute on function public.doc_req_mine() to authenticated;

-- ⑥ 내 신청 취소 (대기 중일 때만)
create or replace function public.doc_req_cancel(p_id bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.doc_requests set status = '취소', decided_at = now() where id = p_id and uid = auth.uid() and status = '대기';
  if not found then raise exception '취소할 수 없는 신청입니다'; end if;
end $$;
revoke all on function public.doc_req_cancel(bigint) from public, anon;
grant execute on function public.doc_req_cancel(bigint) to authenticated;

-- ⑦ 신청 목록 (최고 운영자만) — 신청자 이름·직분·교적 이름 함께
create or replace function public.doc_req_list()
returns table (id bigint, name text, role text, member_name text, doc_name text, purpose text, status text,
               created_at timestamptz, decided_at timestamptz, decide_note text, expires_at timestamptz, takes int, max_takes int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.site_owners o where o.uid = auth.uid()) then raise exception '최고 운영자만 볼 수 있습니다'; end if;
  return query
    select r.id, coalesce(p.name, '')::text, coalesce(p.role, '')::text, coalesce(m.member_name, '')::text, r.doc_name, r.purpose, r.status,
           r.created_at, r.decided_at, r.decide_note, r.expires_at, r.takes, r.max_takes
    from public.doc_requests r left join public.profiles p on p.id = r.uid left join public.member_links m on m.user_id = r.uid
    order by (r.status = '대기') desc, r.created_at desc limit 60;
end $$;
revoke all on function public.doc_req_list() from public, anon;
grant execute on function public.doc_req_list() to authenticated;

-- ⑧ 승인·거절 (최고 운영자만)
create or replace function public.doc_req_decide(p_id bigint, p_ok boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.doc_requests;
begin
  if not exists (select 1 from public.site_owners o where o.uid = auth.uid()) then raise exception '최고 운영자만 승인할 수 있습니다'; end if;
  select * into r from public.doc_requests where id = p_id;
  if r.id is null or r.status <> '대기' then raise exception '대기 중인 신청이 아닙니다'; end if;
  update public.doc_requests set
    status = case when p_ok then '승인' else '거절' end,
    decided_at = now(), decided_by = auth.uid(), decide_note = nullif(btrim(coalesce(p_note, '')), ''),
    expires_at = case when p_ok then now() + interval '7 days' else null end
  where id = p_id;
  insert into public.church_doc_log (uid, action, target, detail)
  values (auth.uid(), case when p_ok then '발급 승인' else '발급 거절' end, r.uid, r.doc_name);
end $$;
revoke all on function public.doc_req_decide(bigint, boolean, text) from public, anon;
grant execute on function public.doc_req_decide(bigint, boolean, text) to authenticated;

-- ⑨ 내려받기 한 번 쓰기 — 횟수를 하나 쓰고, 2분 동안 그 파일 하나만 열람 주소를 받을 수 있게 한다.
--    돌려주는 것: 파일 경로·파일 이름·서류 이름·신청자 이름·발행 사유(파일에 찍을 글씨용)
create or replace function public.doc_req_take(p_id bigint)
returns json language plpgsql security definer set search_path = public as $$
declare r public.doc_requests; d public.church_docs; v_name text;
begin
  select * into r from public.doc_requests where id = p_id and uid = auth.uid() for update;
  if r.id is null then raise exception '신청을 찾지 못했습니다'; end if;
  if not public.doc_req_can_apply() then raise exception '정회원만 내려받을 수 있습니다'; end if;
  if r.status <> '승인' then raise exception '승인된 신청이 아닙니다'; end if;
  if r.expires_at is null or r.expires_at < now() then raise exception '내려받을 수 있는 기간(승인 후 7일)이 지났습니다. 다시 신청해 주세요'; end if;
  if r.takes >= r.max_takes then raise exception '내려받기 횟수(%번)를 다 쓰셨습니다. 다시 신청해 주세요', r.max_takes; end if;
  select * into d from public.church_docs where doc_key = r.doc_key and current order by uploaded_at desc limit 1;
  if d.id is null then raise exception '서류 파일이 아직 없습니다. 목사님께 말씀해 주세요'; end if;
  update public.doc_requests set takes = takes + 1, last_take_at = now() where id = p_id;
  select coalesce(nullif(m.member_name, ''), p.name, '') into v_name
    from public.profiles p left join public.member_links m on m.user_id = p.id where p.id = auth.uid();
  insert into public.church_doc_log (uid, action, doc_id, detail) values (auth.uid(), '발급 내려받기', d.id, d.name || ' (' || (r.takes + 1) || '/' || r.max_takes || ')');
  return json_build_object('file_key', d.file_key, 'file_name', d.file_name, 'mime', d.mime, 'doc_name', d.name,
                           'who', coalesce(v_name, ''), 'purpose', r.purpose, 'takes_left', r.max_takes - r.takes - 1);
end $$;
revoke all on function public.doc_req_take(bigint) from public, anon;
grant execute on function public.doc_req_take(bigint) to authenticated;

-- ⑩ 저장소 규칙: 방금(2분 안) 내려받기를 쓴 승인 건의 그 파일만 읽기
create or replace function public.doc_req_can_read(p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.doc_requests r join public.church_docs d on d.doc_key = r.doc_key and d.current
    where r.uid = auth.uid() and r.status = '승인' and r.expires_at > now()
      and r.last_take_at > now() - interval '2 minutes' and d.file_key = p_name);
$$;
revoke all on function public.doc_req_can_read(text) from public, anon;
grant execute on function public.doc_req_can_read(text) to authenticated;

drop policy if exists church_docs_req_read on storage.objects;
create policy church_docs_req_read on storage.objects for select to authenticated
  using (bucket_id = 'church-docs' and public.doc_req_can_read(name));

-- 확인
select (select count(*) from information_schema.tables where table_schema = 'public' and table_name = 'doc_requests') as table_ok,
       (select count(*) from pg_policies where policyname = 'church_docs_req_read') as policy_ok,
       (select count(*) from public.church_docs where current and public.doc_req_allowed(doc_key, name)) as docs_ready;
