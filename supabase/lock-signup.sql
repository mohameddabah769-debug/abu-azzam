-- ============================================================
-- قفل باب التسجيل الذاتي: مفيش محل جديد من غير كود تفعيل
-- شغّله في SQL Editor. آمن إنه يتشغل أكتر من مرة.
-- بعد تشغيله: أي تسجيل من غير كود تفعيل صحيح بيترفض، ومفيش صف بيتعمل.
-- ============================================================

create extension if not exists "pgcrypto";

create table if not exists public.store_codes (
  code text primary key,
  used boolean not null default false,
  used_by uuid,
  note text,
  created_at timestamptz not null default now()
);

alter table public.store_codes enable row level security;
-- مفيش أي policy: الكود بيتقرا من التريجر بس (security definer)

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  invitation public.invites;
  activation public.store_codes;
  new_store uuid;
  act_code text;
begin
  act_code := upper(btrim(coalesce(new.raw_user_meta_data->>'activation_code', '')));

  -- 1) دعوة إيميل قديمة (لو موجودة)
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

  -- 2) محل جديد: لازم كود تفعيل صالح ومستخدمش قبل كده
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

-- أكواد التفعيل الجاهزة (عدّل/زوّد زي ما تحب)
insert into public.store_codes (code, note) values
  ('SANAD-OWNER-2026', 'كود المحل الأول — يديه للمالك'),
  ('SANAD-TEST-1', 'اختبار'),
  ('SANAD-TEST-2', 'اختبار')
on conflict (code) do nothing;

select code, used, note from public.store_codes order by created_at;
