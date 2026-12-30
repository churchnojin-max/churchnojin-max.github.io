-- 선교사님 사역 내용: 정한 날까지는 누구나, 그 뒤에는 로그인한 성도만 (2026-12-30 목사님)
-- 내용은 church_settings key='missions_private' 에 그대로 두고, share.until 이 적힌 것만 내준다.
-- share.open 이 있으면 로그인하지 않은 분께는 그 내용만 보인다.
create or replace function public.mission_shared(p_id text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare it jsonb;
begin
  select data->'items'->p_id into it from church_settings where key = 'missions_private';
  if it is null or it->'share'->>'until' is null then return jsonb_build_object('locked', true); end if;
  if public.is_full_member() then return it - 'share'; end if;
  if now() < (it->'share'->>'until')::timestamptz then return coalesce(it->'share'->'open', it - 'share' - 'glossary'); end if;
  return jsonb_build_object('locked', true);
end $$;
revoke all on function public.mission_shared(text) from public;
grant execute on function public.mission_shared(text) to anon, authenticated;

-- 이영상 선교사: 2027-01-13 밤 12시까지 전부 공개 (목사님 「1번 전부 공개」)
do $$ declare n int; begin
  update church_settings set data = jsonb_set(data, '{items,l-ys,share}', '{"until":"2027-01-14T00:00:00+09:00"}'::jsonb, true)
   where key='missions_private' and jsonb_typeof(data->'items'->'l-ys')='object';
  get diagnostics n = row_count;
  if n <> 1 then raise exception 'share rows %', n; end if;
end $$;
