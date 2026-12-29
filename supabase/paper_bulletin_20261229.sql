-- 2026-12-29 목사님: "로그인한 사람들은 그 주보 내용 그대로 볼 수 있도록" · "너가 권하는 대로 하고 … 올려"
-- 종이 주보 그림과 주보 PDF 를 비공개 보관함 private_files 의 bulletins/ 에 두고 정회원만 읽는다.
--  · 외부 성도·승인 대기·로그인하지 않은 분은 못 읽는다. 올리기·지우기는 관리자와 사무실 PC 프로그램만(private_file_staff).
--  · bulletins_public: 종이 주보 칸(paper)도 pdf_url 처럼 정회원에게만. 로그인하지 않은 분께는 has_paper 만(「로그인하고 보기」 안내용).
begin;
drop policy if exists "private_files bulletins read" on storage.objects;
create policy "private_files bulletins read" on storage.objects
  for select to authenticated
  using (bucket_id = 'private_files' and name like 'bulletins/%' and public.is_full_member());

create or replace view public.bulletins_public as
select id, bdate, title, scripture, preacher,
       case when public.is_full_member()    then data - 'offering_amounts'
            when public.is_outside_member() then data - 'offering_amounts' - 'offering' - 'pdf_url' - 'pdf_name' - 'pdf_path' - 'paper'
            else (data - 'offering_amounts' - 'offering' - 'committee' - 'pdf_url' - 'pdf_name' - 'pdf_path' - 'summary' - 'paper')
                 || case when data ? 'paper' then '{"has_paper": true}'::jsonb else '{}'::jsonb end
       end as data,
       updated_at
from public.bulletins
where published = true;
commit;
