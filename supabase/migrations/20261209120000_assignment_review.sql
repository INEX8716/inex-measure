-- 현장 담당자 배정(담당자만 접근) · 재전송 변경 표시 · 수정/삭제/공제 이력 · 비밀번호 변경 요구.
-- 20261208120000까지 적용된 DB에서 실행합니다. 여러 번 실행해도 안전하며 기존 데이터는 지우지 않습니다.
-- 반드시 새 앱(v1.6.0)을 배포하기 전에 먼저 적용합니다.
begin;

-- 1. 현장 담당자 ---------------------------------------------------------------
-- 적용 순간 현장 일이 끊기지 않도록, 기존 현장은 지금 활성인 실측자 전원을 담당자로 채운다.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'sites' and column_name = 'assignee_ids') then
    alter table public.sites add column assignee_ids uuid[] not null default '{}';
    update public.sites s set assignee_ids = coalesce(
      (select array_agg(p.id) from public.profiles p where p.org_id = s.org_id and p.role = 'FIELD' and p.active), '{}');
  end if;
end $$;

create or replace function public.is_my_site(target_site_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from public.sites
     where id = target_site_id and org_id = public.get_my_org_id()
       and (public.is_office() or auth.uid() = any (assignee_ids))) $$;

create or replace function public.can_write_site(target_site_id uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (
     select 1 from public.sites
     where id = target_site_id and org_id = public.get_my_org_id()
       and (public.is_office() or (auth.uid() = any (assignee_ids) and not locked and deleted_at is null))) $$;

drop policy if exists sites_select on public.sites;
create policy sites_select on public.sites for select to authenticated
  using (org_id = public.get_my_org_id() and (public.is_office() or auth.uid() = any (assignee_ids)));

drop policy if exists sites_field_update on public.sites;
create policy sites_field_update on public.sites for update to authenticated
  using (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD' and auth.uid() = any (assignee_ids)
         and not locked and deleted_at is null)
  with check (org_id = public.get_my_org_id() and public.get_my_role() = 'FIELD' and auth.uid() = any (assignee_ids)
              and not locked and deleted_at is null);

-- 실측자는 다른 사람의 연락처를 볼 필요가 없다
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or (org_id = public.get_my_org_id() and public.is_office()));

-- 실측자가 앱 밖에서 직접 호출해도 담당자·승인·잠금·공제 같은 사무실 항목은 바뀌지 않는다.
-- submit_site 같은 SECURITY DEFINER 함수 안에서는 current_user가 달라 적용되지 않는다.
create or replace function public.guard_field_site() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user <> 'authenticated' or public.is_office() then return new; end if;
  if tg_op = 'INSERT' then
    new.assignee_ids := array[auth.uid()];
    new.created_by := auth.uid();
    return new;
  end if;
  new.org_id := old.org_id;
  new.assignee_ids := old.assignee_ids;
  new.created_by := old.created_by;
  new.origin_type := old.origin_type;
  new.status := old.status;
  new.locked := old.locked;
  new.deleted_at := old.deleted_at;
  new.submission_round := old.submission_round;
  new.last_submitted_at := old.last_submitted_at;
  new.office_memo := old.office_memo;
  new.deduction_l := old.deduction_l;
  new.deduction_h := old.deduction_h;
  return new;
end $$;
drop trigger if exists guard_field_site on public.sites;
create trigger guard_field_site before insert or update on public.sites
  for each row execute function public.guard_field_site();

-- 2. 재전송 변경 표시 ------------------------------------------------------------
-- submitted_snapshot: 마지막으로 사무실에 전송한 값. 다음 전송 때 이 값과 달라진 행만 '수정'으로 표시한다.
alter table public.measurements add column if not exists submitted_snapshot jsonb;

create or replace function public.measurement_snapshot(m public.measurements) returns jsonb
language sql immutable as
$$ select jsonb_build_object('location', m.location, 'width_l', m.width_l, 'height_h', m.height_h, 'quantity', m.quantity,
     'options', m.options, 'pis', coalesce(m.pis, ''), 'rope', coalesce(m.rope, ''), 'remarks', coalesce(m.remarks, '')) $$;

update public.measurements m set submitted_snapshot = public.measurement_snapshot(m)
    || case when m.diff_status = 'modified' then coalesce(m.prev_snapshot, '{}'::jsonb) else '{}'::jsonb end
  where m.submission_round is not null and m.submitted_snapshot is null;

create or replace function public.submit_site(p_site_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_site public.sites;
  v_name text;
  v_round integer;
  v_qty bigint;
  v_new bigint;
  v_modified bigint;
  v_unverified bigint;
begin
  select name into v_name from public.profiles where id = auth.uid() and active;
  if v_name is null then raise exception '사용할 수 없는 계정입니다.'; end if;

  select * into v_site from public.sites where id = p_site_id and org_id = public.get_my_org_id() for update;
  if not found or not (public.is_office() or auth.uid() = any (v_site.assignee_ids)) then
    raise exception '현장을 찾을 수 없거나 담당 현장이 아닙니다.';
  end if;
  if v_site.deleted_at is not null then raise exception '사무실에서 삭제한(휴지통) 현장입니다.'; end if;
  if v_site.locked then raise exception '접수완료(잠금)된 현장입니다.'; end if;

  v_round := v_site.submission_round + 1;
  update public.measurements m set
    submission_round = case when m.submitted_snapshot is distinct from public.measurement_snapshot(m) then v_round else m.submission_round end,
    diff_status = case when m.submitted_snapshot is null then 'new'
                       when m.submitted_snapshot <> public.measurement_snapshot(m) then 'modified'
                       else 'unchanged' end,
    prev_snapshot = case when m.submitted_snapshot <> public.measurement_snapshot(m) then m.submitted_snapshot end,
    submitted_snapshot = public.measurement_snapshot(m)
    where m.site_id = p_site_id;
  update public.sites set submission_round = v_round, status = '접수대기',
    last_submitted_at = now(), updated_at = now() where id = p_site_id;

  select coalesce(sum(quantity), 0), count(*) filter (where diff_status = 'new'),
         count(*) filter (where diff_status = 'modified'), count(*) filter (where not is_verified)
    into v_qty, v_new, v_modified, v_unverified from public.measurements where site_id = p_site_id;
  insert into public.notifications (org_id, site_id, site_name, measurer_name, round, message)
  values (v_site.org_id, p_site_id, v_site.site_name, v_name, v_round,
    format('%s %s차 실측 전송 (%s, 총 %s개', v_site.site_name, v_round, v_name, v_qty)
    || case when v_round > 1 then format(' · 신규 %s건 · 수정 %s건', v_new, v_modified) else '' end
    || case when v_unverified > 0 then format(' · 미검토 %s건', v_unverified) else '' end || ')');
  return v_round;
end $$;

create or replace function public.set_site_lock(p_site_id uuid, p_locked boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_office() then raise exception '사무실 계정만 사용할 수 있습니다.'; end if;
  update public.sites set locked = p_locked,
    status = case when p_locked then '접수완료' else '수정허용' end, updated_at = now()
    where id = p_site_id and org_id = public.get_my_org_id();
  if not found then raise exception '현장을 찾을 수 없습니다.'; end if;
  -- 사무실이 확인한 값이 다음 전송의 비교 기준이 된다. 한 번도 전송되지 않은 행은 다음 전송 때 '신규'로 남는다.
  update public.measurements m set diff_status = 'unchanged', prev_snapshot = null,
    submitted_snapshot = case when m.submitted_snapshot is not null then public.measurement_snapshot(m) end
    where m.site_id = p_site_id;
end $$;

-- 3. 사무실 수정 (위치·옵션 포함) · 이력 --------------------------------------------
create or replace function public.my_editor_name() returns text
language sql stable security definer set search_path = public as
$$ select coalesce((select name || case role when 'SUPER_ADMIN' then '(관리자)' when 'OFFICE' then '(사무실)' else '(현장)' end
                    from public.profiles where id = auth.uid()), '시스템') $$;

-- p_patch 예: {"width_l": "900", "location": "거실", "options": {"capColor": "W"}}
create or replace function public.office_update_measurement(p_id uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  labels constant jsonb := '{"location":"위치","width_l":"가로 L","height_h":"세로 H","quantity":"수량","pis":"피스","rope":"로프","remarks":"특기사항","is_verified":"검토 완료"}';
  option_labels constant jsonb := '{"capColor":"캡색상","frameColor":"색상","capType":"캡타입","installPos":"설치위치","handleType":"손잡이","lockType":"체결방식","openDir":"개폐방향","oldNew":"구/신","frameSide":"3면/4면"}';
  v_row public.measurements;
  v_next public.measurements;
  v_unit text;
  v_editor text := public.my_editor_name();
  v_old text;
  v_label text;
  v_changes jsonb := '{}';
  v_options jsonb;
  v_changed text[] := '{}';
  f record;
begin
  if not public.is_office() then raise exception '사무실 계정만 사용할 수 있습니다.'; end if;
  select * into v_row from public.measurements where id = p_id for update;
  if not found or not public.is_my_site(v_row.site_id) then raise exception '실측 행을 찾을 수 없습니다.'; end if;
  select name into v_unit from public.units where id = v_row.unit_id;
  v_options := v_row.options;

  for f in
    select key, coalesce(value #>> '{}', '') as val, false as is_option from jsonb_each(p_patch - 'options')
    union all
    select key, coalesce(value #>> '{}', ''), true from jsonb_each(coalesce(p_patch -> 'options', '{}'::jsonb))
  loop
    v_label := case when f.is_option then option_labels ->> f.key else labels ->> f.key end;
    if v_label is null then raise exception '수정할 수 없는 항목입니다.'; end if;
    v_old := case when f.is_option then v_options ->> f.key else to_jsonb(v_row) ->> f.key end;
    if coalesce(v_old, '') = f.val then continue; end if;

    if f.is_option then
      if length(f.val) > 30 then raise exception '옵션 값이 너무 깁니다.'; end if;
      v_options := v_options || jsonb_build_object(f.key, f.val);
      v_changed := v_changed || 'options'::text;
    else
      if f.key in ('width_l', 'height_h', 'quantity') and (f.val !~ '^\d{1,5}$' or f.val::integer < 1) then
        raise exception '1 이상의 숫자를 입력해 주세요.';
      end if;
      if f.key = 'location' and btrim(f.val) = '' then raise exception '위치를 입력해 주세요.'; end if;
      if f.key = 'is_verified' and f.val not in ('true', 'false') then raise exception '수정할 수 없는 항목입니다.'; end if;
      v_changes := v_changes || jsonb_build_object(f.key, f.val);
      v_changed := v_changed || f.key;
    end if;

    insert into public.edit_logs (site_id, measurement_id, unit_name, location, field_name, old_value, new_value, editor_id, editor_name)
    values (v_row.site_id, p_id, coalesce(v_unit, '-'), v_row.location, v_label,
      case when f.key = 'is_verified' then case v_old when 'true' then '검토' else '미검토' end else coalesce(v_old, '') end,
      case when f.key = 'is_verified' then case f.val when 'true' then '검토' else '미검토' end else f.val end,
      auth.uid(), v_editor);
  end loop;
  if cardinality(v_changed) = 0 then return; end if;

  v_next := jsonb_populate_record(v_row, v_changes || jsonb_build_object('options', v_options));
  -- 사무실이 고친 값이 다음 전송에서 '현장이 수정함'으로 표시되지 않게 기준값도 맞춘다
  if v_row.submitted_snapshot is not null then
    v_next.submitted_snapshot := v_row.submitted_snapshot || coalesce(
      (select jsonb_object_agg(s.key, s.value) from jsonb_each(public.measurement_snapshot(v_next)) s where s.key = any (v_changed)), '{}'::jsonb);
  end if;
  update public.measurements set location = v_next.location, width_l = v_next.width_l, height_h = v_next.height_h,
    quantity = v_next.quantity, options = v_next.options, pis = v_next.pis, rope = v_next.rope, remarks = v_next.remarks,
    is_verified = v_next.is_verified, submitted_snapshot = v_next.submitted_snapshot, updated_at = now()
    where id = p_id;
end $$;

-- 이전 앱이 쓰는 이름. 새 함수로 넘긴다.
create or replace function public.office_edit_measurement(p_id uuid, p_field text, p_value text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_field not in ('width_l', 'height_h', 'quantity', 'remarks') then raise exception '수정할 수 없는 항목입니다.'; end if;
  perform public.office_update_measurement(p_id, jsonb_build_object(p_field, coalesce(p_value, '')));
end $$;

-- 전송된 행이 지워지면 누가 지웠는지 남긴다 (현장째 영구 삭제할 때는 남기지 않음)
create or replace function public.log_measurement_delete() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.submission_round is not null and exists (select 1 from public.sites where id = old.site_id) then
    insert into public.edit_logs (site_id, unit_name, location, field_name, old_value, new_value, editor_id, editor_name)
    values (old.site_id, coalesce((select name from public.units where id = old.unit_id), '(삭제된 호수)'), old.location, '행 삭제',
      format('%s×%s (%s개)', old.width_l, old.height_h, old.quantity), '삭제됨', auth.uid(), public.my_editor_name());
  end if;
  return null;
end $$;
drop trigger if exists log_measurement_delete on public.measurements;
create trigger log_measurement_delete after delete on public.measurements
  for each row execute function public.log_measurement_delete();

-- 공제는 현장 전체 제작 치수를 바꾸므로 이력을 남긴다
create or replace function public.log_site_deduction() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.deduction_l is distinct from old.deduction_l then
    insert into public.edit_logs (site_id, unit_name, location, field_name, old_value, new_value, editor_id, editor_name)
    values (new.id, '현장 전체', '공제', '공제 L', old.deduction_l::text, new.deduction_l::text, auth.uid(), public.my_editor_name());
  end if;
  if new.deduction_h is distinct from old.deduction_h then
    insert into public.edit_logs (site_id, unit_name, location, field_name, old_value, new_value, editor_id, editor_name)
    values (new.id, '현장 전체', '공제', '공제 H', old.deduction_h::text, new.deduction_h::text, auth.uid(), public.my_editor_name());
  end if;
  return null;
end $$;
drop trigger if exists log_site_deduction on public.sites;
create trigger log_site_deduction after update on public.sites
  for each row execute function public.log_site_deduction();

-- 4. 비밀번호 변경 요구 -----------------------------------------------------------
-- 기존 계정은 초기 비밀번호(123456)를 그대로 쓰는 경우에만 변경을 요구한다. 확인할 수 없으면 전원에게 요구한다.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'profiles' and column_name = 'must_change_password') then
    alter table public.profiles add column must_change_password boolean not null default false;
    begin
      update public.profiles p set must_change_password = true
      from auth.users u where u.id = p.id and u.encrypted_password = extensions.crypt('123456', u.encrypted_password);
    exception when others then
      update public.profiles set must_change_password = true;
    end;
  end if;
end $$;

create or replace function public.password_changed() returns void
language sql security definer set search_path = public as
$$ update public.profiles set must_change_password = false where id = auth.uid() $$;

revoke execute on function public.office_update_measurement(uuid, jsonb), public.password_changed(), public.my_editor_name() from public, anon;
grant execute on function public.office_update_measurement(uuid, jsonb), public.password_changed() to authenticated;

commit;

notify pgrst, 'reload schema';
