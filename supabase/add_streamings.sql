-- ============================================================================
-- Atualiza o catálogo no Supabase:
-- 1) Remove Deezer, Apple Music, Nintendo Switch Online e Xbox Game Pass
-- 2) Adiciona streamings + Duolingo + 5 planos de IA compartilháveis
-- Cole no Supabase -> SQL Editor -> New query -> Run
-- ============================================================================
delete from public.services
where name in ('Deezer', 'Apple Music', 'Nintendo Switch Online', 'Xbox Game Pass');

insert into public.services (name, plan, annual_value_cents, safety_margin_pct, charge_value_cents, seats, contracted_at, renews_at, color, notes)
values
  ('Duolingo', 'Super Família (Anual)', 26990, 20, 5398, 6, '2026-01-01', '2027-01-01', '#58cc02', 'Vidas ilimitadas, sem anúncios e revisão de erros para aprender idiomas'),
  ('Paramount+', 'Premium 4K (Anual)', 39990, 20, 11997, 4, '2026-01-01', '2027-01-01', '#0064ff', 'Filmes Paramount, séries originais, Libertadores e Sul-Americana em 4K'),
  ('Globoplay', 'Premium (Anual 4K)', 29880, 20, 7171, 5, '2026-01-01', '2027-01-01', '#ff5a00', 'Séries, novelas, filmes e canais Globo ao vivo (SporTV, Multishow, GNT e mais)'),
  ('Crunchyroll', 'Mega Fan (Anual)', 17890, 20, 5367, 4, '2026-01-01', '2027-01-01', '#f47521', 'Animes sem anúncios, lançamentos simulcast, downloads offline e Game Vault'),
  ('Telecine', 'Anual (Filmes)', 11880, 20, 4752, 3, '2026-01-01', '2027-01-01', '#e11d48', 'Catálogo dedicado a filmes de estúdios, clássicos e estreias'),
  ('MUBI', 'Anual (Cinema)', 29880, 20, 17928, 2, '2026-01-01', '2027-01-01', '#1e3a8a', 'Cinema autoral, festivais e curadoria selecionada'),
  ('Looke', 'Anual (Filmes e Séries)', 17990, 20, 7196, 3, '2026-01-01', '2027-01-01', '#0ea5e9', 'Catálogo independente e nacional de filmes, séries e infantil'),
  ('MGM+', 'Anual (Prime Channel)', 17880, 20, 7152, 3, '2026-01-01', '2027-01-01', '#b45309', 'Séries e filmes originais MGM+ e Lionsgate'),
  ('Apple One', 'Família (Music + TV+ + iCloud)', 77880, 20, 18691, 5, '2026-01-01', '2027-01-01', '#334155', 'Combo Apple Music, Apple TV+, Apple Arcade e 200 GB no iCloud+'),
  ('Microsoft 365', 'Família (Office + 1TB OneDrive)', 47900, 20, 9580, 6, '2026-01-01', '2027-01-01', '#0078d4', 'Word, Excel, PowerPoint e 1 TB individual no OneDrive por pessoa'),
  ('Google AI Pro (Gemini)', 'Família (Gemini Pro + 2TB)', 116388, 20, 23278, 6, '2026-01-01', '2027-01-01', '#4285f4', 'Gemini Pro, NotebookLM Plus, IA no Gmail/Docs e 2 TB compartilhados no Grupo Familiar Google'),
  ('ChatGPT Plus', 'IA Compartilhada (Anual)', 124800, 20, 37440, 4, '2026-01-01', '2027-01-01', '#10a37f', 'Modelos avançados OpenAI, geração de imagens, voz e análise de arquivos'),
  ('Claude Pro', 'IA Compartilhada (Anual)', 126000, 20, 37800, 4, '2026-01-01', '2027-01-01', '#d97757', 'IA da Anthropic para escrita, programação, pesquisa profunda e documentos longos'),
  ('Perplexity Pro', 'IA de Pesquisa (Anual)', 115000, 20, 34500, 4, '2026-01-01', '2027-01-01', '#20808d', 'Pesquisa com IA em tempo real, fontes citadas e acesso a múltiplos modelos'),
  ('Canva Pro (IA)', 'Design + Estúdio Mágico IA', 28990, 20, 6958, 5, '2026-01-01', '2027-01-01', '#7d2ae8', 'Criação de artes, apresentações, vídeos e ferramentas de IA do Estúdio Mágico')
on conflict (name) do nothing;

select name, plan, round(charge_value_cents / 100.0, 2) as anuidade_pix from public.services order by id;
