-- ============================================================================
-- Adiciona os 14 novos streamings + Duolingo no Supabase sem duplicar os atuais
-- Cole no Supabase -> SQL Editor -> New query -> Run
-- ============================================================================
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
  ('Deezer', 'Família', 47880, 20, 9576, 6, '2026-01-01', '2027-01-01', '#a238ff', 'Streaming de música HiFi sem anúncios em contas individuais'),
  ('Apple Music', 'Família', 49080, 20, 9816, 6, '2026-01-01', '2027-01-01', '#fc3c44', 'Áudio Lossless e Espacial com Dolby Atmos em contas individuais'),
  ('Apple One', 'Família (Music + TV+ + iCloud)', 77880, 20, 18691, 5, '2026-01-01', '2027-01-01', '#334155', 'Combo Apple Music, Apple TV+, Apple Arcade e 200 GB no iCloud+'),
  ('Nintendo Switch Online', 'Família + Pacote Adicional', 43900, 20, 6585, 8, '2026-01-01', '2027-01-01', '#e60012', 'Jogo online, nuvem de saves, catálogos N64, GBA, Mega Drive e DLCs'),
  ('Xbox Game Pass', 'Ultimate', 92280, 20, 55368, 2, '2026-01-01', '2027-01-01', '#107c10', 'Catálogo completo Xbox, PC, EA Play e Cloud Gaming'),
  ('Microsoft 365', 'Família (Office + 1TB OneDrive)', 47900, 20, 9580, 6, '2026-01-01', '2027-01-01', '#0078d4', 'Word, Excel, PowerPoint e 1 TB individual no OneDrive por pessoa')
on conflict (name) do nothing;

select name, plan, round(charge_value_cents / 100.0, 2) as anuidade_pix from public.services order by id;
