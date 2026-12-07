-- ============================================================
-- مسح محل غريب بالكامل (بالإيميل أو باسم المحل)
-- شغّله في SQL Editor. بيستثني حساب المالك ومش بيمسح غير محل واحد.
-- ============================================================

-- 1) معاينة قبل أي مسح — شوف مين هيتأثر
select
  s.id            as store_id,
  s.name          as store_name,
  u.email         as owner_email,
  p.role,
  p.created_at,
  (select count(*) from public.records r where r.store_id = s.id) as records_count
from public.profiles p
join auth.users u on u.id = p.id
join public.stores s on s.id = p.store_id
order by p.created_at;

-- 2) المسح — عدّل القيمتين دول بس
do $$
declare
  v_target_email text := 'intruder@example.com';  -- إيميل صاحب المحل الغريب
  v_target_store text := '';                       -- أو اسم المحل بالظبط (سيبه فاضي لو هتمسح بالإيميل)
  v_owner_email  text := 'owner@example.com';      -- إيميل المالك بتاعك (مستحيل يتمسح)
  v_user  uuid;
  v_store uuid;
  v_records bigint;
begin
  select p.id, p.store_id into v_user, v_store
  from public.profiles p
  join auth.users u on u.id = p.id
  where (v_target_email <> '' and lower(u.email) = lower(v_target_email))
     or (v_target_store <> '' and p.store_id in (select id from public.stores where name = v_target_store))
  limit 1;

  if v_user is null then
    raise notice 'مفيش حساب مطابق للقيم اللي مكتوبة';
    return;
  end if;

  if lower(v_target_email) = lower(v_owner_email) then
    raise exception 'ده حساب المالك — اتوقف المسح';
  end if;

  select count(*) into v_records from public.records where store_id = v_store;

  raise notice 'هيتمسح المحل % وفيه % صف بيانات', v_store, v_records;

  delete from public.stores where id = v_store;   -- cascade: profiles, records, invites, staff_invites
  delete from auth.users where id = v_user;        -- cascade: identities, sessions, refresh tokens

  raise notice 'اتمسح المحل وحساب صاحبه';
end $$;
