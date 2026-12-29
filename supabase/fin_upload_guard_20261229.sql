-- 재정부 파일 막기 (2026-12-29 목사님: 정해진 파일이 아니면 거절). 있는 자료는 건드리지 않는다. 여러 번 돌려도 된다.
-- ① 보관함 fin-docs: 정해진 종류만(사진 jpg · PDF · 엑셀 xlsx · 워드 docx · 한글 hwpx · 글 파일)
update storage.buckets set allowed_mime_types = array['image/jpeg','application/pdf','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/hwp+zip','application/rtf','text/plain'] where id = 'fin-docs';
-- ② 넣을 때 파일 이름 모양도 본다: 본인칸/연도/지문.종류
drop policy if exists fin_docs_insert on storage.objects;
create policy fin_docs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'fin-docs' and public.fin_role() is not null and (storage.foldername(name))[1] = auth.uid()::text
    and name ~ '^[0-9a-f-]{36}/20[0-9]{2}/[0-9a-f]{32}\.(jpg|pdf|xlsx|docx|hwpx|rtf|txt)$');
-- ③ 이번 주 헌금 칸은 새로 그린 사진만(PDF도 화면에서 쪽마다 사진으로 바뀐다)
alter table public.fin_batches drop constraint if exists fin_weekly_photo_only;
alter table public.fin_batches add constraint fin_weekly_photo_only check (not weekly or array_to_string(file_paths, '|') ~ '^([^|]+\.jpg(\||$))*$');
select '재정부 파일 막기 끝' as result, (select array_length(allowed_mime_types, 1) from storage.buckets where id = 'fin-docs') as kinds;
