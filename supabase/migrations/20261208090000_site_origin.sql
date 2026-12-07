-- 배포구분에 '현장등록(승인)' 추가. Supabase SQL Editor에 붙여넣어 실행합니다. 여러 번 실행해도 안전합니다.
begin;

do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.sites'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%origin_type%'
  loop
    execute format('alter table public.sites drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.sites add constraint sites_origin_type_check
  check (origin_type in ('사무실배포', '임시등록', '현장등록(승인)'));

commit;
