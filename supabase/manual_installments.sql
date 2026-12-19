-- ============================================================================
-- Migração: Parcelamento Manual por Usuário (1x a 12x)
-- Seguro para rodar em bancos existentes (100% idempotente)
-- Link direto: https://supabase.com/dashboard/project/qhfplpuywxilvyfirkwc/sql/new
-- ============================================================================

-- 1. Adiciona a coluna installment_count (padrão 1 = anuidade à vista)
alter table public.annual_charges
  add column if not exists installment_count integer not null default 1
  check (installment_count between 1 and 12);

-- 2. Atualiza a blindagem de RLS para impedir que não-admins alterem o parcelamento
create or replace function public.guard_annual_charge_user_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.total_cents is distinct from old.total_cents
       or new.paid_cents is distinct from old.paid_cents
       or new.installment_count is distinct from old.installment_count
       or new.due_date is distinct from old.due_date
       or new.reference_year is distinct from old.reference_year
       or new.pix_txid is distinct from old.pix_txid
       or new.paid_at is distinct from old.paid_at
       or new.user_id is distinct from old.user_id then
      raise exception 'Apenas administradores podem alterar valores, parcelamento ou datas da cobrança.';
    end if;
    if new.status is distinct from 'aguardando_confirmacao' then
      raise exception 'Ação não permitida para este perfil.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_annual_charge_user_update on public.annual_charges;
create trigger trg_guard_annual_charge_user_update
  before update on public.annual_charges
  for each row execute procedure public.guard_annual_charge_user_update();

-- 3. Verificação rápida
select id, participant_name, reference_year, total_cents, paid_cents, installment_count, status
from public.annual_charges
order by created_at desc
limit 10;
