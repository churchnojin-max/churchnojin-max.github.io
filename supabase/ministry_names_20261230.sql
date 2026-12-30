-- 위원회별 사역(ministry.html) 섬기는 분 이름 — 로그인한 성도만 읽기 (2026-12-30 목사님)
-- 이름 자료는 이 파일에 적지 않는다(공개 저장소). church_settings key='ministry_names'
drop policy if exists "members read ministry names" on public.church_settings;
create policy "members read ministry names" on public.church_settings
  for select to authenticated using (key = 'ministry_names' and public.is_viewer());
