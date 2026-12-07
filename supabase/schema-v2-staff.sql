-- ============================================================
-- أبو عزام — تحديث ٢: كود المحل + فريق عمل من غير إيميل + صلاحيات في الداتابيز
-- شغّل الملف ده مرة واحدة في SQL Editor. آمن إنه يتشغل أكتر من مرة.
-- ============================================================

create extension if not exists "pgcrypto";

-- ---------- 1) كود المحل ----------
alter table public.stores add column if not exists code text;

update public.stores
   set code = 'SANAD-' || upper(substr(translate(encode(gen_random_bytes(6), 'base64'), '/+=', 'AAA'), 1, 4))
 where code is null or btrim(code) = '';

create unique index if not exists stores_code_key on public.stores (code);

create or replace function public.set_store_code()
returns trigger
language plpgsql
as $$
begin
  if new.code is null or btrim(new.code) = '' then
    loop
      new.code := 'SANAD-' || upper(substr(translate(encode(gen_random_bytes(6), 'base64'), '/+=', 'AAA'), 1, 4));
      exit when not exists (select 1 from public.stores where code = new.code);
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists stores_set_code on public.stores;
create trigger stores_set_code
  before insert on public.stores
  for each row execute function public.set_store_code();

-- ---------- 2) أعمدة الفريق ----------
alter table public.profiles add column if not exists permissions text[] not null default '{}';
alter table public.profiles add column if not exists active boolean not null default true;
alter table public.profiles add column if not exists is_staff boolean not null default false;

-- ---------- 3) أكواد تفعيل المحلات الجديدة ----------
create table if not exists public.store_codes (
  code text primary key,
  used boolean not null default false,
  used_by uuid,
  note text,
  created_at timestamptz not null default now()
);
alter table public.store_codes enable row level security;

-- ---------- 4) دعوات الفريق (كود بيتصرف مرة واحدة) ----------
create table if not exists public.staff_invites (
  code text primary key,
  store_id uuid not null references public.stores(id) on delete cascade,
  name text not null,
  permissions text[] not null default '{}',
  created_at timestamptz not null default now()
);
alter table public.staff_invites enable row level security;

-- ---------- 5) إنشاء المستخدمين ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  invitation public.invites;
  staff_inv public.staff_invites;
  activation public.store_codes;
  new_store uuid;
  join_code text;
  act_code text;
begin
  join_code := nullif(new.raw_user_meta_data->>'join_code', '');
  act_code := upper(btrim(coalesce(new.raw_user_meta_data->>'activation_code', '')));

  -- (أ) عضو فريق: كود دعوة من المالك
  if join_code is not null then
    select * into staff_inv from public.staff_invites where code = join_code;
    if staff_inv.code is null then
      raise exception 'كود الدعوة غير صالح';
    end if;
    insert into public.profiles (id, store_id, role, name, permissions, is_staff, active)
    values (new.id, staff_inv.store_id, 'cashier', staff_inv.name, staff_inv.permissions, true, true);
    delete from public.staff_invites where code = staff_inv.code;
    return new;
  end if;

  -- (ب) دعوة إيميل قديمة
  select * into invitation
  from public.invites
  where lower(email) = lower(new.email)
  order by created_at desc
  limit 1;

  if invitation.id is not null then
    insert into public.profiles (id, store_id, role, name)
    values (new.id, invitation.store_id, invitation.role, coalesce(new.raw_user_meta_data->>'name', new.email));
    delete from public.invites where id = invitation.id;
    return new;
  end if;

  -- (ج) محل جديد: لازم كود تفعيل من سند
  if act_code = '' then
    raise exception 'إنشاء محل جديد محتاج كود تفعيل من سند';
  end if;

  select * into activation from public.store_codes where code = act_code for update;
  if activation.code is null or activation.used then
    raise exception 'كود التفعيل غير صحيح أو مستخدم قبل كده';
  end if;

  update public.store_codes set used = true, used_by = new.id where code = activation.code;

  insert into public.stores (name)
  values (coalesce(nullif(new.raw_user_meta_data->>'store_name', ''), 'محل جديد'))
  returning id into new_store;

  insert into public.profiles (id, store_id, role, name)
  values (new.id, new_store, 'owner', coalesce(new.raw_user_meta_data->>'name', new.email));

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- 6) الصلاحيات ----------
create or replace function public.has_perm(p text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case
      when role = 'owner' then true
      when active then p = any(permissions)
      else false
    end
    from public.profiles where id = auth.uid()
  ), false);
$$;

create or replace function public.can_read_store()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case when role = 'owner' then true else active end
    from public.profiles where id = auth.uid()
  ), false);
$$;

create or replace function public.entity_permission(e text)
returns text
language sql
immutable
as $$
  select case e
    when 'sales' then 'sale'
    when 'customers' then 'sale'
    when 'customerPayments' then 'sale'
    when 'returns' then 'returns'
    when 'purchases' then 'purchases'
    when 'suppliers' then 'purchases'
    when 'supplierPayments' then 'purchases'
    when 'expenses' then 'purchases'
    when 'products' then 'products'
    when 'stockMovements' then 'products'
    else 'owner'
  end;
$$;

-- ---------- 7) سياسات records ----------
drop policy if exists records_rw on public.records;
drop policy if exists records_write_owner on public.records;
drop policy if exists records_update_owner on public.records;
drop policy if exists records_delete_owner on public.records;
drop policy if exists records_write_cashier on public.records;
drop policy if exists records_update_cashier on public.records;
drop policy if exists records_read on public.records;
drop policy if exists records_insert on public.records;
drop policy if exists records_update on public.records;
drop policy if exists records_delete on public.records;

create policy records_read on public.records
  for select using (store_id = public.current_store_id() and public.can_read_store());

create policy records_insert on public.records
  for insert with check (
    store_id = public.current_store_id()
    and public.has_perm(public.entity_permission(entity))
  );

create policy records_update on public.records
  for update using (
    store_id = public.current_store_id()
    and public.has_perm(public.entity_permission(entity))
  )
  with check (
    store_id = public.current_store_id()
    and public.has_perm(public.entity_permission(entity))
  );

create policy records_delete on public.records
  for delete using (
    store_id = public.current_store_id()
    and public.has_perm(public.entity_permission(entity))
  );

-- ---------- 8) دوال إدارة الفريق ----------
create or replace function public.create_staff_invite(p_name text, p_permissions text[])
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_store uuid;
  v_role text;
  v_code text;
begin
  select store_id, role into v_store, v_role from public.profiles where id = auth.uid();
  if v_store is null or v_role is distinct from 'owner' then
    raise exception 'المالك بس اللي يضيف أعضاء';
  end if;
  if coalesce(btrim(p_name), '') = '' then
    raise exception 'اكتب اسم العضو';
  end if;
  v_code := encode(gen_random_bytes(16), 'hex');
  insert into public.staff_invites (code, store_id, name, permissions)
  values (v_code, v_store, btrim(p_name), coalesce(p_permissions, '{}'));
  return v_code;
end;
$$;

create or replace function public.list_staff()
returns table (id uuid, name text, role text, permissions text[], active boolean, is_staff boolean, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.name, p.role, p.permissions, p.active, p.is_staff, p.created_at
  from public.profiles p
  where p.store_id = public.current_store_id()
    and public.current_role() = 'owner'
  order by p.created_at;
$$;

create or replace function public.set_staff_permissions(p_id uuid, p_permissions text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
begin
  if public.current_role() is distinct from 'owner' then
    raise exception 'المالك بس';
  end if;
  v_store := public.current_store_id();
  update public.profiles
     set permissions = coalesce(p_permissions, '{}')
   where id = p_id and store_id = v_store and is_staff;
  if not found then
    raise exception 'العضو مش موجود';
  end if;
end;
$$;

create or replace function public.set_staff_active(p_id uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
begin
  if public.current_role() is distinct from 'owner' then
    raise exception 'المالك بس';
  end if;
  v_store := public.current_store_id();
  update public.profiles
     set active = p_active
   where id = p_id and store_id = v_store and is_staff;
  if not found then
    raise exception 'العضو مش موجود';
  end if;
end;
$$;

create or replace function public.staff_set_password(p_id uuid, p_new_password text)
returns void
language plpgsql
security definer
set search_path = public, extensions, auth
as $$
declare
  v_store uuid;
begin
  if public.current_role() is distinct from 'owner' then
    raise exception 'المالك بس';
  end if;
  if length(coalesce(p_new_password, '')) < 6 then
    raise exception 'الباسورد لازم ٦ حروف على الأقل';
  end if;
  v_store := public.current_store_id();
  if not exists (select 1 from public.profiles where id = p_id and store_id = v_store and is_staff) then
    raise exception 'العضو مش موجود';
  end if;
  update auth.users
     set encrypted_password = crypt(p_new_password, gen_salt('bf')),
         updated_at = now()
   where id = p_id;
end;
$$;

-- الدخول بالاسم: كود المحل + الاسم → إيميل العضو الداخلي
create or replace function public.staff_login_email(p_code text, p_name text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth
as $$
declare
  v_store uuid;
  v_names text[];
begin
  select id into v_store from public.stores where upper(btrim(code)) = upper(btrim(coalesce(p_code, '')));
  if v_store is null then
    return jsonb_build_object('status', 'no-store');
  end if;

  select array_agg(u.email) into v_names
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.store_id = v_store
    and p.is_staff
    and p.active
    and lower(btrim(p.name)) = lower(btrim(coalesce(p_name, '')));

  if v_names is null then
    return jsonb_build_object('status', 'none');
  end if;
  if array_length(v_names, 1) > 1 then
    return jsonb_build_object('status', 'ambiguous');
  end if;
  return jsonb_build_object('status', 'ok', 'email', v_names[1]);
end;
$$;

-- ---------- 9) صلاحيات التنفيذ ----------
revoke all on function public.staff_login_email(text, text) from public;
grant execute on function public.staff_login_email(text, text) to anon, authenticated;

revoke all on function public.create_staff_invite(text, text[]) from public;
revoke all on function public.list_staff() from public;
revoke all on function public.set_staff_permissions(uuid, text[]) from public;
revoke all on function public.set_staff_active(uuid, boolean) from public;
revoke all on function public.staff_set_password(uuid, text) from public;

grant execute on function public.create_staff_invite(text, text[]) to authenticated;
grant execute on function public.list_staff() to authenticated;
grant execute on function public.set_staff_permissions(uuid, text[]) to authenticated;
grant execute on function public.set_staff_active(uuid, boolean) to authenticated;
grant execute on function public.staff_set_password(uuid, text) to authenticated;

-- ---------- 10) أكواد التفعيل ----------
insert into public.store_codes (code, note) values
  ('SANAD-OWNER-2026', 'كود المحل الأول — يديه للمالك'),
  ('SANAD-TEST-1', 'اختبار'),
  ('SANAD-TEST-2', 'اختبار')
on conflict (code) do nothing;

select code, name, created_at from public.stores order by created_at;
