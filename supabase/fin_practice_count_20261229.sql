-- ============================================================
--  노진교회 — 재정 청구 연습 횟수 (2026-12-29)
--  목사님 말씀: 다섯 번쯤 연습한 뒤 「활성화하기」를 누르면 실제 청구가 열리게.
--  · 횟수만 센다. 연습으로 적은 내용은 서버에 오지 않는다.
--  · fin_claims_open() = 실제 청구를 열었는지. 지금은 닫힘(false). 예산 공동의회 통과 뒤 목사님 말씀이 있을 때 바꾼다.
--    이 파일은 실제 청구 권한 fin_can_claim() 을 바꾸지 않는다. 활성화를 실제 권한에 잇는 일은 그때 따로 한다.
--  여러 번 실행해도 안전하다.
-- ============================================================
alter table public.fin_practice add column if not exists done int not null default 0;
alter table public.fin_practice add column if not exists last_at timestamptz;

create or replace function public.fin_claims_open()
returns boolean language sql immutable set search_path = public as $$ select false $$;

create or replace function public.fin_practice_me()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('done', done, 'goal', 5, 'open', public.fin_claims_open()) from public.fin_practice where user_id = auth.uid()
$$;

-- 청구서를 끝까지 한 번 올릴 때마다 1. 잇달아 누른 것은 한 번으로 친다(15초)
create or replace function public.fin_practice_done()
returns json language plpgsql security definer set search_path = public as $$
begin
  update public.fin_practice set done = done + 1, last_at = now()
   where user_id = auth.uid() and (last_at is null or last_at < now() - interval '15 seconds');
  return public.fin_practice_me();
end $$;

-- 누가 몇 번 했는지: 담임목사만
create or replace function public.fin_practice_list()
returns json language sql stable security definer set search_path = public as $$
  select case when public.am_owner() then
    coalesce((select json_agg(json_build_object('name', coalesce(m.member_name, '이름 없음'), 'done', p.done, 'last_at', p.last_at) order by p.done desc, m.member_name)
                from public.fin_practice p left join public.member_links m on m.user_id = p.user_id), '[]'::json)
  else '[]'::json end
$$;

revoke all on function public.fin_claims_open(), public.fin_practice_me(), public.fin_practice_done(), public.fin_practice_list() from public, anon;
grant execute on function public.fin_claims_open(), public.fin_practice_me(), public.fin_practice_done(), public.fin_practice_list() to authenticated;
