-- ============================================================================
-- Migração: Múltiplos Grupos por Serviço + Participantes Manuais (Auto-Vínculo)
-- Seguro para rodar em bancos existentes (100% idempotente e retrocompatível)
-- Link direto: https://supabase.com/dashboard/project/qhfplpuywxilvyfirkwc/sql/new
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. MÚLTIPLOS GRUPOS EM public.services
-- ----------------------------------------------------------------------------
alter table public.services
  add column if not exists group_number integer not null default 1 check (group_number >= 1),
  add column if not exists group_label text not null default 'Grupo 1',
  add column if not exists is_open boolean not null default true;

-- Remove UNIQUE antigo em (name) para permitir "Netflix · Grupo 1", "Netflix · Grupo 2"...
do $$
declare
  cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.services'::regclass
    and contype = 'u'
    and pg_get_constraintdef(oid) = 'UNIQUE (name)';
  if cname is not null then
    execute format('alter table public.services drop constraint %I', cname);
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.services'::regclass
      and conname = 'services_name_group_number_key'
  ) then
    alter table public.services
      add constraint services_name_group_number_key unique (name, group_number);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 2. PARTICIPANTES MANUAIS (SHADOW PROFILE) + AUTO-VÍNCULO EM public.profiles
-- ----------------------------------------------------------------------------
-- Remove FK direta profiles.id -> auth.users.id para permitir perfis manuais
do $$
declare
  cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.profiles'::regclass
    and contype = 'f'
    and pg_get_constraintdef(oid) like 'FOREIGN KEY (id) REFERENCES auth.users(id)%';
  if cname is not null then
    execute format('alter table public.profiles drop constraint %I', cname);
  end if;
end $$;

alter table public.profiles
  alter column id set default gen_random_uuid(),
  alter column email drop not null;

alter table public.profiles
  add column if not exists auth_user_id uuid unique null references auth.users(id) on delete set null,
  add column if not exists is_registered boolean not null default true;

-- Backfill: usuários já cadastrados passam a apontar auth_user_id = id
update public.profiles p
set auth_user_id = p.id, is_registered = true
where p.auth_user_id is null
  and exists (select 1 from auth.users u where u.id = p.id);

-- Índice único parcial em e-mail (permite múltiplos participantes manuais sem e-mail)
do $$
declare
  cname text;
begin
  select conname into cname
  from pg_constraint
  where conrelid = 'public.profiles'::regclass
    and contype = 'u'
    and pg_get_constraintdef(oid) = 'UNIQUE (email)';
  if cname is not null then
    execute format('alter table public.profiles drop constraint %I', cname);
  end if;
end $$;

create unique index if not exists idx_profiles_email_unique
  on public.profiles (lower(email))
  where email is not null and btrim(email) <> '';

-- ----------------------------------------------------------------------------
-- 3. FUNÇÕES AUXILIARES DE SESSÃO E AUTO-VÍNCULO
-- ----------------------------------------------------------------------------
create or replace function public.my_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id
  from public.profiles
  where auth_user_id = auth.uid() or id = auth.uid()
  order by (auth_user_id = auth.uid()) desc
  limit 1;
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where (auth_user_id = auth.uid() or id = auth.uid())
      and role = 'admin'
  );
$$;

-- Trigger de cadastro: se existir um perfil manual com o mesmo e-mail, vincula automaticamente!
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  existing_manual_id uuid;
begin
  if new.email is not null and btrim(new.email) <> '' then
    select id into existing_manual_id
    from public.profiles
    where lower(email) = lower(new.email)
      and auth_user_id is null
    limit 1;
  end if;

  if existing_manual_id is not null then
    update public.profiles
    set
      auth_user_id = new.id,
      is_registered = true,
      name = coalesce(nullif(btrim(new.raw_user_meta_data->>'name'), ''), name),
      phone = coalesce(nullif(btrim(new.raw_user_meta_data->>'phone'), ''), phone)
    where id = existing_manual_id;
  else
    insert into public.profiles (id, auth_user_id, name, email, phone, role, is_registered)
    values (
      new.id,
      new.id,
      coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
      new.email,
      coalesce(new.raw_user_meta_data->>'phone', ''),
      case when (select count(*) from public.profiles where is_registered = true) = 0 then 'admin' else 'user' end,
      true
    )
    on conflict (id) do update
      set auth_user_id = excluded.auth_user_id,
          is_registered = true;
  end if;

  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 4. POLICIES DE RLS ATUALIZADAS (usando my_profile_id() + is_open)
-- ----------------------------------------------------------------------------
-- PROFILES
drop policy if exists "Users read own profile" on public.profiles;
create policy "Users read own profile" on public.profiles
  for select using (id = public.my_profile_id() or auth_user_id = auth.uid() or public.is_admin());

drop policy if exists "Users update own profile" on public.profiles;
create policy "Users update own profile" on public.profiles
  for update using (id = public.my_profile_id() or auth_user_id = auth.uid())
  with check (
    (id = public.my_profile_id() or auth_user_id = auth.uid())
    and role = (select role from public.profiles where id = public.my_profile_id())
  );

drop policy if exists "Admin manages profiles" on public.profiles;
create policy "Admin manages profiles" on public.profiles
  for all using (public.is_admin())
  with check (public.is_admin());

-- SERVICE_REQUESTS (participante só solicita grupos ativos e abertos)
drop policy if exists "Users read own requests" on public.service_requests;
create policy "Users read own requests" on public.service_requests
  for select using (user_id = public.my_profile_id() or public.is_admin());

drop policy if exists "Users create own requests" on public.service_requests;
create policy "Users create own requests" on public.service_requests
  for insert with check (
    user_id = public.my_profile_id()
    and status = 'solicitado'
    and is_exempt = false
    and months_charged = 12
    and custom_charge_cents is null
    and exists (
      select 1 from public.services s
      where s.id = service_id and s.active = true and s.is_open = true
    )
  );

drop policy if exists "Users cancel own pending requests" on public.service_requests;
create policy "Users cancel own pending requests" on public.service_requests
  for delete using (user_id = public.my_profile_id() and status = 'solicitado');

drop policy if exists "Admin manages all requests" on public.service_requests;
create policy "Admin manages all requests" on public.service_requests
  for all using (public.is_admin())
  with check (public.is_admin());

-- ANNUAL_CHARGES
drop policy if exists "Users read own charges" on public.annual_charges;
create policy "Users read own charges" on public.annual_charges
  for select using (user_id = public.my_profile_id() or public.is_admin());

drop policy if exists "Users notify payment on own charges" on public.annual_charges;
create policy "Users notify payment on own charges" on public.annual_charges
  for update to authenticated
  using (user_id = public.my_profile_id() and status in ('pendente', 'parcial', 'vencido', 'aguardando_confirmacao'))
  with check (user_id = public.my_profile_id() and status = 'aguardando_confirmacao');

-- ANNUAL_CHARGE_ITEMS
drop policy if exists "Users read own charge items" on public.annual_charge_items;
create policy "Users read own charge items" on public.annual_charge_items
  for select using (
    public.is_admin() or exists (
      select 1 from public.annual_charges c
      where c.id = charge_id and c.user_id = public.my_profile_id()
    )
  );

-- CHARGE_PAYMENTS
drop policy if exists "Users read own charge payments" on public.charge_payments;
create policy "Users read own charge payments" on public.charge_payments
  for select to authenticated
  using (
    public.is_admin() or exists (
      select 1 from public.annual_charges c
      where c.id = charge_id and c.user_id = public.my_profile_id()
    )
  );

-- Grants explícitos
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.services to authenticated;
grant select, insert, update, delete on public.service_requests to authenticated;

-- Conferência rápida
select id, name, group_number, group_label, is_open
from public.services
order by name, group_number
limit 10;
