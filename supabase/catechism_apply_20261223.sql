-- 소요리문답 교육 신청 (2026-12-23 목사님) — 다른 교회 교인이 가입 없이 신청. 이름·휴대폰·다니는 교회·직분.
--   표는 아무도 직접 읽고 쓰지 못하고(RLS, 정책 없음) 아래 함수로만. 명단은 최고 운영자(담임목사)만.
--   새 신청은 tools/login_watch.py 가 5분마다 보고 '신청 N건'만 텔레그램으로. 여러 번 실행해도 안전하다.
create table if not exists public.catechism_apply (
  id bigserial primary key, name text not null, phone text not null, church text not null, office text not null,
  notified boolean not null default false, created_at timestamptz not null default now()
);
create table if not exists public.catechism_state (id int primary key check (id = 1), closed boolean not null default false);
insert into public.catechism_state values (1, false) on conflict do nothing;
alter table public.catechism_apply enable row level security;
alter table public.catechism_state enable row level security;
revoke all on public.catechism_apply, public.catechism_state from public, anon, authenticated;
revoke all on sequence public.catechism_apply_id_seq from public, anon, authenticated;

create or replace function public.catechism_open() returns boolean
language sql stable security definer set search_path = public as $$ select not closed from public.catechism_state where id = 1; $$;

create or replace function public.catechism_submit(p_name text, p_phone text, p_church text, p_office text, p_agree boolean)
returns json language plpgsql security definer set search_path = public as $$
declare v_phone text := regexp_replace(coalesce(p_phone,''), '[^0-9]', '', 'g');
begin
  perform pg_advisory_xact_lock(20261223);
  if not public.catechism_open() then raise exception '신청이 마감되었습니다.'; end if;
  if p_agree is not true then raise exception '개인정보 동의에 표시해 주세요.'; end if;
  if length(btrim(coalesce(p_name,''))) < 2 then raise exception '이름을 적어 주세요.'; end if;
  if v_phone !~ '^01[016789][0-9]{7,8}$' then raise exception '휴대폰 번호를 정확히 적어 주세요(예: 010-1234-5678).'; end if;
  if length(btrim(coalesce(p_church,''))) < 2 then raise exception '다니시는 교회를 적어 주세요.'; end if;
  if length(btrim(coalesce(p_office,''))) < 1 then raise exception '직분을 골라 주세요.'; end if;
  v_phone := substr(v_phone,1,3) || '-' || substr(v_phone,4,length(v_phone)-7) || '-' || right(v_phone,4);
  -- 장난으로 쏟아 넣는 것 막기
  if (select count(*) from public.catechism_apply where phone = v_phone) >= 3
     or (select count(*) from public.catechism_apply where created_at > now() - interval '1 hour') >= 40 then
    raise exception '지금은 신청을 더 받을 수 없습니다. 교회로 연락해 주세요.';
  end if;
  insert into public.catechism_apply (name, phone, church, office)
  values (left(btrim(p_name),40), v_phone, left(btrim(p_church),60), left(btrim(p_office),20));
  return json_build_object('ok', true);
end $$;

create or replace function public.catechism_list() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if public.am_owner() is not true then raise exception '담임목사만 볼 수 있습니다.'; end if;
  return json_build_object('open', public.catechism_open(), 'rows', coalesce((select json_agg(json_build_object(
    'id', id, 'name', name, 'phone', phone, 'church', church, 'office', office, 'at', created_at) order by id) from public.catechism_apply), '[]'::json));
end $$;

create or replace function public.catechism_set_open(p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.am_owner() is not true then raise exception '담임목사만 할 수 있습니다.'; end if;
  update public.catechism_state set closed = not p_open where id = 1;
end $$;

create or replace function public.catechism_delete(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.am_owner() is not true then raise exception '담임목사만 할 수 있습니다.'; end if;
  delete from public.catechism_apply where id = p_id;
end $$;

revoke all on function public.catechism_open(), public.catechism_submit(text,text,text,text,boolean), public.catechism_list(),
  public.catechism_set_open(boolean), public.catechism_delete(bigint) from public, anon, authenticated;
grant execute on function public.catechism_open(), public.catechism_submit(text,text,text,text,boolean) to anon, authenticated;
grant execute on function public.catechism_list(), public.catechism_set_open(boolean), public.catechism_delete(bigint) to authenticated;
grant select, update on public.catechism_apply to service_role;
