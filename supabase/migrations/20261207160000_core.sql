-- INEX 현장실측 통합 스키마 · 권한 · RPC
-- Supabase SQL Editor에 전체를 붙여넣어 실행합니다. 여러 번 실행해도 안전하며 기존 데이터는 지우지 않습니다.
-- 기존 RLS 정책(무한 재귀 오류 42P17 포함)은 모두 제거하고 아래 정책으로 교체합니다.

begin;

-- 1. 테이블 ------------------------------------------------------------------
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan_type text not null default 'INTERNAL',
  created_at timestamptz not null default now()
);
insert into public.organizations (id, name)
values ('00000000-0000-0000-0000-000000000001', '인익스(INEX)')
on conflict (id) do nothing;

alter table public.profiles add column if not exists org_id uuid not null
  default '00000000-0000-0000-0000-000000000001' references public.organizations (id);

create table if not exists public.sites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default '00000000-0000-0000-0000-000000000001' references public.organizations (id),
  site_name text not null,
  builder text default '',
  address text default '',
  installer_name text default '',
  install_date date,
  manager_name text default '',
  client_name text default '',
  ship_date text default '',
  ship_method text default '3.용차',
  origin_type text not null default '사무실배포' check (origin_type in ('사무실배포', '임시등록', '현장등록(승인)')),
  status text not null default '작성중' check (status in ('작성중', '접수대기', '수정허용', '접수완료')),
  locked boolean not null default false,
  submission_round integer not null default 0,
  last_submitted_at timestamptz,
  office_memo text default '',
  deduction_l integer not null default 0,
  deduction_h integer not null default 0,
  default_options jsonb not null default '{"capColor":"B","frameColor":"D8F3113","capType":"일체","installPos":"내부","handleType":"돌기","lockType":"무타공","openDir":"좌우","oldNew":"신","frameSide":"4면형"}'::jsonb,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.sites add column if not exists deleted_at timestamptz; -- 값이 있으면 휴지통

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id) on delete cascade,
  name text not null,
  status text not null default '진행중' check (status in ('진행중', '실측완료', '부재중')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (site_id, name)
);

create table if not exists public.measurements (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id) on delete cascade,
  unit_id uuid not null references public.units (id) on delete cascade,
  category_code text not null default 'SCREEN',
  location text not null,
  width_l integer not null,
  height_h integer not null,
  quantity integer not null default 1 check (quantity >= 1),
  options jsonb not null default '{}'::jsonb,
  pis text default '',
  rope text default '',
  remarks text default '',
  measurer_id uuid references public.profiles (id),
  measurer_name text not null,
  is_verified boolean not null default true,
  submission_round integer,
  diff_status text not null default 'new' check (diff_status in ('new', 'modified', 'unchanged')),
  prev_snapshot jsonb,
  raw_voice_text text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.photos (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id) on delete cascade,
  unit_id uuid not null references public.units (id) on delete cascade,
  measurement_id uuid references public.measurements (id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  uploaded_by uuid references public.profiles (id),
  created_at timestamptz not null default now()
);
-- 마킹으로 사진이 덮어써졌을 때 다른 기기가 새 사진을 다시 받도록 하는 버전 값
alter table public.photos add column if not exists updated_at timestamptz not null default now();
-- 올린 사람. unit_id가 없으면 현장 공용 첨부파일
alter table public.photos add column if not exists uploader_name text;
alter table public.photos add column if not exists uploader_role text;
alter table public.photos alter column unit_id drop not null;

create table if not exists public.edit_logs (
  id uuid primary key default gen_random_uuid(),
  site_id uuid not null references public.sites (id) on delete cascade,
  measurement_id uuid references public.measurements (id) on delete set null,
  unit_name text not null,
  location text not null,
  field_name text not null,
  old_value text default '',
  new_value text default '',
  editor_id uuid references public.profiles (id),
  editor_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default '00000000-0000-0000-0000-000000000001' references public.organizations (id),
  site_id uuid not null references public.sites (id) on delete cascade,
  site_name text not null,
  measurer_name text not null,
  round integer not null default 1,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists units_site_idx on public.units (site_id);
create index if not exists measurements_site_idx on public.measurements (site_id);
create index if not exists photos_site_idx on public.photos (site_id);
create index if not exists edit_logs_site_idx on public.edit_logs (site_id);

-- 2. 기존 정책 전부 제거 -------------------------------------------------------
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
    where (schemaname = 'public' and tablename in
            ('organizations','profiles','sites','units','measurements','photos','edit_logs','notifications'))
       or (schemaname = 'storage' and tablename = 'objects' and policyname like 'site\_photos\_%')
  loop
    execute format('drop policy %I on %I.%I', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- 3. 헬퍼 함수 (SECURITY DEFINER라서 profiles RLS를 다시 타지 않음 → 재귀 없음) ---------
create or replace function public.get_my_role() returns text
language sql stable security definer set search_path = public as
$$ select role from public.profiles where id = auth.uid() and active $$;

create or replace function public.get_my_org_id() returns uuid
language sql stable security definer set search_path = public as
$$ select org_id from public.profiles where id = auth.uid() and active $$;

create or replace function public.is_office() returns boolean
language sql stable security definer set search_path = public as
$$ select coalesce(public.get_my_role() in ('SUPER_ADMIN', 'OFFICE'), false) $$;

create or replace function public.is_my_site(target_site_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from public.sites where id = target_site_id and org_id = public.get_my_org_id()) $$;

-- 사무실은 잠금과 무관하게, 현장 실측자는 잠기지 않은 현장만 쓰기 가능
create or replace function public.can_write_site(target_site_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from public.sites
     where id = target_site_id and org_id = public.get_my_org_id()
       and (public.is_office() or (not locked and deleted_at is null))) $$;

-- 사진 경로는 항상 '<site_id>/<photo_id>.jpg'
create or replace function public.photo_path_site(path text) returns uuid
language sql immutable as
$$ select case when split_part(path, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
               then split_part(path, '/', 1)::uuid end $$;

-- 4. RLS 및 권한 -------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.sites enable row level security;
alter table public.units enable row level security;
alter table public.measurements enable row level security;
alter table public.photos enable row level security;
alter table public.edit_logs enable row level security;
alter table public.notifications enable row level security;

grant usage on schema public to authenticated, service_role;
grant all on public.organizations, public.profiles, public.sites, public.units, public.measurements,
  public.photos, public.edit_logs, public.notifications to service_role;
revoke all on public.organizations, public.profiles, public.sites, public.units, public.measurements,
  public.photos, public.edit_logs, public.notifications from anon, authenticated;
grant select on public.organizations, public.profiles, public.edit_logs, public.notifications to authenticated;
grant update (is_read) on public.notifications to authenticated;
grant select, insert, update, delete on public.sites, public.units, public.measurements, public.photos to authenticated;

create policy org_select on public.organizations for select to authenticated
  using (id = public.get_my_org_id());

-- 본인 행은 정지 상태여도 조회 가능해야 '사용 중지된 계정' 안내를 띄울 수 있음.
-- 계정 생성·수정은 manage-users Edge Function(service_role)만 수행.
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or org_id = public.get_my_org_id());

create policy sites_select on public.sites for select to authenticated
  using (org_id = public.get_my_org_id());
create policy sites_office on public.sites for all to authenticated
  using (org_id = public.get_my_org_id() and public.is_office())
  with check (org_id = public.get_my_org_id() and public.is_office());
create policy sites_field_insert on public.sites for insert to authenticated
  with check (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD'
              and origin_type = '임시등록' and not locked);
create policy sites_field_update on public.sites for update to authenticated
  using (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD' and not locked and deleted_at is null)
  with check (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD' and not locked and deleted_at is null);

create policy units_select on public.units for select to authenticated using (public.is_my_site(site_id));
create policy units_write on public.units for all to authenticated
  using (public.can_write_site(site_id)) with check (public.can_write_site(site_id));

create policy measurements_select on public.measurements for select to authenticated using (public.is_my_site(site_id));
create policy measurements_write on public.measurements for all to authenticated
  using (public.can_write_site(site_id)) with check (public.can_write_site(site_id));

create policy photos_select on public.photos for select to authenticated using (public.is_my_site(site_id));
create policy photos_write on public.photos for all to authenticated
  using (public.can_write_site(site_id)) with check (public.can_write_site(site_id));

create policy edit_logs_select on public.edit_logs for select to authenticated using (public.is_my_site(site_id));

create policy notifications_select on public.notifications for select to authenticated
  using (org_id = public.get_my_org_id() and public.is_office());
create policy notifications_update on public.notifications for update to authenticated
  using (org_id = public.get_my_org_id() and public.is_office());

-- 5. RPC ---------------------------------------------------------------------
-- 현장 → 사무실 전송. 차수 증가·행 차수 부여·알림 생성을 한 번에 처리(동시 전송 시 차수 꼬임 방지).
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

-- 접수완료(잠금) / 잠금해제. 해제 시점 값을 스냅샷으로 남겨 재전송 변경점을 강조한다.
create or replace function public.set_site_lock(p_site_id uuid, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_office() then raise exception '사무실 계정만 사용할 수 있습니다.'; end if;
  update public.sites set locked = p_locked,
    status = case when p_locked then '접수완료' else '수정허용' end, updated_at = now()
    where id = p_site_id and org_id = public.get_my_org_id();
  if not found then raise exception '현장을 찾을 수 없습니다.'; end if;
  update public.measurements set diff_status = 'unchanged',
    prev_snapshot = case when p_locked then null else jsonb_build_object(
      'width_l', width_l, 'height_h', height_h, 'quantity', quantity, 'remarks', remarks) end
    where site_id = p_site_id;
end $$;

-- 사무실 인라인 수정. 값 변경과 감사 로그를 한 트랜잭션으로 남긴다.
create or replace function public.office_edit_measurement(p_id uuid, p_field text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_row public.measurements;
  v_unit text;
  v_editor public.profiles;
  v_old text;
begin
  if not public.is_office() then raise exception '사무실 계정만 사용할 수 있습니다.'; end if;
  select * into v_row from public.measurements where id = p_id for update;
  if not found or not public.is_my_site(v_row.site_id) then raise exception '실측 행을 찾을 수 없습니다.'; end if;
  if p_field not in ('width_l', 'height_h', 'quantity', 'remarks') then raise exception '수정할 수 없는 항목입니다.'; end if;

  v_old := to_jsonb(v_row) ->> p_field;
  if coalesce(v_old, '') = coalesce(p_value, '') then return; end if;
  if p_field <> 'remarks' and (p_value !~ '^\d{1,5}$' or p_value::integer < 1) then
    raise exception '1 이상의 숫자를 입력해 주세요.';
  end if;

  if p_field = 'remarks' then
    update public.measurements set remarks = p_value, updated_at = now() where id = p_id;
  else
    execute format('update public.measurements set %I = $1, updated_at = now() where id = $2', p_field)
      using p_value::integer, p_id;
  end if;

  select name into v_unit from public.units where id = v_row.unit_id;
  select * into v_editor from public.profiles where id = auth.uid();
  insert into public.edit_logs (site_id, measurement_id, unit_name, location, field_name, old_value, new_value, editor_id, editor_name)
  values (v_row.site_id, p_id, coalesce(v_unit, '-'), v_row.location,
    case p_field when 'width_l' then '가로 L' when 'height_h' then '세로 H' when 'quantity' then '수량' else '특기사항' end,
    coalesce(v_old, ''), coalesce(p_value, ''), v_editor.id,
    v_editor.name || case when v_editor.role = 'SUPER_ADMIN' then '(관리자)' else '(사무실)' end);
end $$;

revoke execute on function public.submit_site(uuid), public.set_site_lock(uuid, boolean),
  public.office_edit_measurement(uuid, text, text) from public, anon;
grant execute on function public.submit_site(uuid), public.set_site_lock(uuid, boolean),
  public.office_edit_measurement(uuid, text, text) to authenticated;

-- 6. Realtime ----------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['notifications', 'sites'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- 7. 사진 저장소 ---------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('site-photos', 'site-photos', false)
on conflict (id) do nothing;

create policy site_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'site-photos' and public.is_my_site(public.photo_path_site(name)));
create policy site_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-photos' and public.can_write_site(public.photo_path_site(name)));
create policy site_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'site-photos' and public.can_write_site(public.photo_path_site(name)))
  with check (bucket_id = 'site-photos' and public.can_write_site(public.photo_path_site(name)));
create policy site_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-photos' and public.can_write_site(public.photo_path_site(name)));

commit;
