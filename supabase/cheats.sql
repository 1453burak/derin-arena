-- Derin Arena — gizli hile kodları için "boosted" sütunu (Supabase / PostgreSQL)
-- ÖNCE supabase/schema.sql çalıştırılmış olmalı. Sonra: SQL Editor > New query > bu dosyanın
-- tamamını yapıştır > Run. Birden fazla kez çalıştırılabilir (idempotent).
--
-- boosted = true: maç, gizli hile kodu (js/cheats.js) açıkken oynandı. Yönetim panelinde "hileli"
-- etiketiyle görünür. Liderlik tablosunda bu maçlar da SAYILIR (oyun sahibinin kararı); sıralama
-- kuralları (supabase/leaderboard.sql) değişmez.

alter table public.matches add column if not exists boosted boolean not null default false;

-- PostgREST şema önbelleğini yenile (yeni sütun hemen yazılabilsin)
notify pgrst, 'reload schema';
