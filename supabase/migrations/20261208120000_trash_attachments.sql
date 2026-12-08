-- 현장 휴지통 + 첨부파일(올린 사람, 현장 공용 파일). Supabase SQL Editor에 붙여넣어 실행합니다.
-- 여러 번 실행해도 안전하며 기존 데이터는 지우지 않습니다.
begin;

alter table public.sites add column if not exists deleted_at timestamptz; -- 값이 있으면 휴지통
alter table public.photos add column if not exists uploader_name text;
alter table public.photos add column if not exists uploader_role text;
alter table public.photos alter column unit_id drop not null; -- 없으면 현장 공용 첨부파일

-- 이전에 올린 사진에도 올린 사람을 채운다
update public.photos ph set uploader_name = p.name, uploader_role = p.role
from public.profiles p where p.id = ph.uploaded_by and ph.uploader_name is null;

-- 휴지통에 있는 현장은 현장 실측자가 수정·전송할 수 없고, 휴지통 이동·복구는 사무실만 가능
create or replace function public.can_write_site(target_site_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from public.sites
     where id = target_site_id and org_id = public.get_my_org_id()
       and (public.is_office() or (not locked and deleted_at is null))) $$;

drop policy if exists sites_field_update on public.sites;
create policy sites_field_update on public.sites for update to authenticated
  using (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD' and not locked and deleted_at is null)
  with check (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD' and not locked and deleted_at is null);

create or replace function public.submit_site(p_site_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_site public.sites;
  v_name text;
  v_round integer;
  v_qty bigint;
begin
  select name into v_name from public.profiles where id = auth.uid() and active;
  if v_name is null then raise exception '사용할 수 없는 계정입니다.'; end if;

  select * into v_site from public.sites where id = p_site_id and org_id = public.get_my_org_id() for update;
  if not found then raise exception '현장을 찾을 수 없습니다.'; end if;
  if v_site.deleted_at is not null then raise exception '사무실에서 삭제한(휴지통) 현장입니다.'; end if;
  if v_site.locked then raise exception '접수완료(잠금)된 현장입니다.'; end if;

  v_round := v_site.submission_round + 1;
  update public.measurements set submission_round = v_round
    where site_id = p_site_id and (submission_round is null or diff_status in ('new', 'modified'));
  update public.sites set submission_round = v_round, status = '접수대기',
    last_submitted_at = now(), updated_at = now() where id = p_site_id;
  select coalesce(sum(quantity), 0) into v_qty from public.measurements where site_id = p_site_id;
  insert into public.notifications (org_id, site_id, site_name, measurer_name, round, message)
  values (v_site.org_id, p_site_id, v_site.site_name, v_name, v_round,
          format('%s %s차 실측 전송 (%s, 총 %s개)', v_site.site_name, v_round, v_name, v_qty));
  return v_round;
end $$;

commit;

notify pgrst, 'reload schema';
