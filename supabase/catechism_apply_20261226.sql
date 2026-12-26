-- 소요리문답 교육 신청 고침 (2026-12-26 목사님): 어느 교회인지 알 수 있게 '교회 주소'·'담임목사 성함'을 꼭 받고,
--   명단에 '확인함'과 '다시 신청'(같은 이름·번호로 앞서 신청한 적 있음) 표시. 여러 번 실행해도 안전하다.
--   ★ 새 화면(catechism.html)이 올라간 뒤 맨 아래 줄(옛 신청 길 닫기)을 따로 실행한다.
alter table public.catechism_apply add column if not exists church_addr text not null default '';
alter table public.catechism_apply add column if not exists pastor text not null default '';
alter table public.catechism_apply add column if not exists checked boolean not null default false;

create or replace function public.catechism_submit(p_name text, p_phone text, p_church text, p_office text, p_addr text, p_pastor text, p_agree boolean)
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
  if length(btrim(coalesce(p_addr,''))) < 4 then raise exception '교회 주소를 적어 주세요(예: 화성시 장안면).'; end if;
  if length(btrim(coalesce(p_pastor,''))) < 2 then raise exception '담임목사 성함을 적어 주세요.'; end if;
  v_phone := substr(v_phone,1,3) || '-' || substr(v_phone,4,length(v_phone)-7) || '-' || right(v_phone,4);
  -- 장난으로 쏟아 넣는 것 막기
  if (select count(*) from public.catechism_apply where phone = v_phone) >= 3
     or (select count(*) from public.catechism_apply where created_at > now() - interval '1 hour') >= 40 then
    raise exception '지금은 신청을 더 받을 수 없습니다. 교회로 연락해 주세요.';
  end if;
  insert into public.catechism_apply (name, phone, church, office, church_addr, pastor)
  values (left(btrim(p_name),40), v_phone, left(btrim(p_church),60), left(btrim(p_office),20),
    left(btrim(p_addr),120), left(btrim(p_pastor),40));
  return json_build_object('ok', true);
end $$;

create or replace function public.catechism_list() returns json
language plpgsql stable security definer set search_path = public as $$
begin
  if public.am_owner() is not true then raise exception '담임목사만 볼 수 있습니다.'; end if;
  return json_build_object('open', public.catechism_open(), 'rows', coalesce((select json_agg(json_build_object(
    'id', a.id, 'name', a.name, 'phone', a.phone, 'church', a.church, 'office', a.office, 'addr', a.church_addr, 'pastor', a.pastor, 'checked', a.checked,
    'again', exists(select 1 from public.catechism_apply b where b.id < a.id and b.phone = a.phone and b.name = a.name), 'at', a.created_at) order by a.id)
    from public.catechism_apply a), '[]'::json));
end $$;

create or replace function public.catechism_check(p_id bigint, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if public.am_owner() is not true then raise exception '담임목사만 할 수 있습니다.'; end if;
  update public.catechism_apply set checked = coalesce(p_on, false) where id = p_id;
end $$;

revoke all on function public.catechism_submit(text,text,text,text,text,text,boolean), public.catechism_list(), public.catechism_check(bigint,boolean) from public, anon, authenticated;
grant execute on function public.catechism_submit(text,text,text,text,text,text,boolean) to anon, authenticated;
grant execute on function public.catechism_list(), public.catechism_check(bigint,boolean) to authenticated;
notify pgrst, 'reload schema';

-- 새 화면이 올라간 뒤 따로:  drop function if exists public.catechism_submit(text,text,text,text,boolean);
