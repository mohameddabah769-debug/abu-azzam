-- ============================================================
-- أبو عزام — مخطط قاعدة البيانات على Supabase
-- شغّل الملف ده مرة واحدة من SQL Editor في مشروع Supabase.
-- ============================================================

create extension if not exists "pgcrypto";

create table if not exists public.stores (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  store_id uuid not null references public.stores(id) on delete cascade,
  role text not null default 'cashier' check (role in ('owner', 'cashier')),
  name text,
  created_at timestamptz not null default now()
);

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  email text not null,
  role text not null default 'cashier' check (role in ('owner', 'cashier')),
  created_at timestamptz not null default now(),
  unique (store_id, email)
);

create table if not exists public.records (
  store_id uuid not null references public.stores(id) on delete cascade,
  entity text not null,
  id text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (store_id, entity, id)
);

create index if not exists records_sync_idx on public.records (store_id, updated_at);

create or replace function public.current_store_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select store_id from public.profiles where id = auth.uid();
$$;

alter table public.stores enable row level security;
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.records enable row level security;

drop policy if exists stores_select on public.stores;
create policy stores_select on public.stores
  for select using (id = public.current_store_id());

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select using (store_id = public.current_store_id());

drop policy if exists profiles_update on public.profiles;
create policy profiles_update on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists invites_owner on public.invites;
create policy invites_owner on public.invites
  for all using (store_id = public.current_store_id())
  with check (store_id = public.current_store_id());

drop policy if exists records_rw on public.records;
create policy records_rw on public.records
  for all using (store_id = public.current_store_id())
  with check (store_id = public.current_store_id());

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  invitation public.invites;
  new_store uuid;
begin
  select * into invitation
  from public.invites
  where lower(email) = lower(new.email)
  order by created_at desc
  limit 1;

  if invitation.id is not null then
    insert into public.profiles (id, store_id, role, name)
    values (new.id, invitation.store_id, invitation.role, coalesce(new.raw_user_meta_data->>'name', new.email));
    delete from public.invites where id = invitation.id;
  else
    insert into public.stores (name)
    values (coalesce(nullif(new.raw_user_meta_data->>'store_name', ''), 'محل جديد'))
    returning id into new_store;

    insert into public.profiles (id, store_id, role, name)
    values (new.id, new_store, 'owner', coalesce(new.raw_user_meta_data->>'name', new.email));
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ============================================================
-- صلاحيات الأدوار: الكاشير يقرأ كل بيانات المحل، ويكتب المبيعات
-- والمرتجعات وحركات المخزون بس. المشتريات والموردين والمصروفات
-- وإعدادات المحل وقائمة المستخدمين للمالك بس.
-- ============================================================

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

drop policy if exists records_rw on public.records;

drop policy if exists records_read on public.records;
create policy records_read on public.records
  for select using (store_id = public.current_store_id());

drop policy if exists records_write_owner on public.records;
create policy records_write_owner on public.records
  for insert with check (store_id = public.current_store_id() and public.current_role() = 'owner');

drop policy if exists records_update_owner on public.records;
create policy records_update_owner on public.records
  for update using (store_id = public.current_store_id() and public.current_role() = 'owner')
  with check (store_id = public.current_store_id() and public.current_role() = 'owner');

drop policy if exists records_delete_owner on public.records;
create policy records_delete_owner on public.records
  for delete using (store_id = public.current_store_id() and public.current_role() = 'owner');

drop policy if exists records_write_cashier on public.records;
create policy records_write_cashier on public.records
  for insert with check (
    store_id = public.current_store_id()
    and public.current_role() = 'cashier'
    and entity in ('sales', 'returns', 'stockMovements')
  );

drop policy if exists records_update_cashier on public.records;
create policy records_update_cashier on public.records
  for update using (
    store_id = public.current_store_id()
    and public.current_role() = 'cashier'
    and entity in ('sales', 'returns', 'stockMovements')
  )
  with check (
    store_id = public.current_store_id()
    and public.current_role() = 'cashier'
    and entity in ('sales', 'returns', 'stockMovements')
  );

drop policy if exists invites_owner on public.invites;
create policy invites_owner on public.invites
  for all using (store_id = public.current_store_id() and public.current_role() = 'owner')
  with check (store_id = public.current_store_id() and public.current_role() = 'owner');

drop policy if exists profiles_update_owner on public.profiles;
create policy profiles_update_owner on public.profiles
  for update using (store_id = public.current_store_id() and public.current_role() = 'owner')
  with check (store_id = public.current_store_id());
