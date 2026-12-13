-- ============================================================================
-- Reajuste padrão de +20% nos valores das assinaturas cadastradas
-- + libera leitura pública dos serviços ativos na Página Inicial
-- Cole no Supabase -> SQL Editor -> New query -> Run (rodar apenas 1 vez!)
-- ============================================================================
update public.services
set
  charge_value_cents = round(charge_value_cents * 1.20),
  safety_margin_pct = 44;

update public.app_settings
set default_safety_margin_pct = 44
where id = 1;

grant select on public.services to anon;

drop policy if exists "Authenticated read services" on public.services;
drop policy if exists "Public read active services" on public.services;
create policy "Public read active services" on public.services
  for select to anon, authenticated using (active = true or public.is_admin());

drop policy if exists "Users resubmit rejected request" on public.service_requests;
create policy "Users resubmit rejected request" on public.service_requests
  for update to authenticated
  using (user_id = auth.uid() and status = 'recusado')
  with check (user_id = auth.uid() and status = 'solicitado' and is_exempt = false);

select
  name as servico,
  plan as plano,
  round(charge_value_cents / 100.0, 2) as anuidade_atualizada,
  round((charge_value_cents / 100.0) / 12, 2) as equiv_mensal
from public.services
order by id;
