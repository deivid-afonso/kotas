-- ============================================================================
-- Atualização Supabase (Revisão ponta a ponta):
-- 1) Libera leitura pública SOMENTE dos serviços ativos para a Página Inicial
-- 2) Corrige permissão para usuário poder clicar em "Pedir novamente" após recusa
-- Cole no Supabase -> SQL Editor -> New query -> Run
-- ============================================================================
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

select count(*) as servicos_ativos_publicos from public.services where active = true;
