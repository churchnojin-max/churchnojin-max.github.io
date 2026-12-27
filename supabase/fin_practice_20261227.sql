-- ============================================================
--  노진교회 — 재정 청구 「연습하기」 권한 (2026-12-27)
--  목사님 말씀: 위원장들에게 먼저 연습만 열어 주자. 실제 청구는 예산이 통과된 뒤에.
--  · fin_practice 표: 연습 화면(claims-practice.html)을 볼 수 있는 사람. kind = '위원장'(청구만) · '전체'(결재함까지)
--  · 이 표는 연습 메뉴를 보이는 데만 쓴다. 실제 청구 권한(fin_can_claim)·재정부 권한(fin_is_staff)과는 상관이 없다.
--  · 명단은 여기 적지 않는다(표에만 있음). 거두려면 그 줄을 지운다.
--  여러 번 실행해도 안전하다.
-- ============================================================
create table if not exists public.fin_practice (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  kind       text not null default '위원장' check (kind in ('위원장', '전체')),
  created_at timestamptz not null default now()
);
alter table public.fin_practice enable row level security;   -- 정책을 두지 않는다: 아무도 직접 읽거나 쓰지 못하고 아래 함수로만
revoke all on public.fin_practice from public, anon, authenticated;
grant select, insert, update, delete on public.fin_practice to service_role;

create or replace function public.fin_practice_kind()
returns text language sql stable security definer set search_path = public as $$
  select case when public.am_owner() then '전체'
              else (select kind from public.fin_practice where user_id = auth.uid()) end
$$;
revoke all on function public.fin_practice_kind() from public, anon;
grant execute on function public.fin_practice_kind() to authenticated;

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
    'practice',    public.fin_practice_kind(),
    'status',      coalesce((select member_status from public.member_links where user_id = auth.uid()), '준회원')
  )
$$;
