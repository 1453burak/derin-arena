-- Derin Arena — liderlik tablosu (Supabase / PostgreSQL)
-- ÖNCE supabase/schema.sql çalıştırılmış olmalı. Sonra: SQL Editor > New query > bu dosyanın
-- tamamını yapıştır > Run. Birden fazla kez çalıştırılabilir (idempotent).
--
-- 1) matches tablosuna "ranked" sütunu eklenir (sıralamaya girer mi).
-- 2) Yeni maç satırlarında puan SUNUCUDA yeniden hesaplanır (istemcinin gönderdiği score yok sayılır),
--    2:30'luk bir maçta imkânsız değerler kırpılır ve satır sıralama dışı bırakılır.
-- 3) public.leaderboard(...) fonksiyonu: herkese açık, salt okunur sıralama. Ziyaretçi kimliği
--    veya başka tanımlayıcı bilgi DÖNDÜRMEZ; sadece takma ad + toplamlar.
--
-- Not: Değerler yine de istemciden gelir (tam hile koruması değildir). Şüpheli oyuncular yönetim
-- panelinden (admin.html) silinebilir; silinen maçlar sıralamadan da düşer.

-- ---------------------------------------------------------------------------
-- 1) Sıralama bayrağı
alter table public.matches add column if not exists ranked boolean not null default true;

-- Sıralama sorgusu için (created_at indeksi schema.sql'de zaten var)
create index if not exists matches_ranked_visitor_idx on public.matches (visitor_id) where ranked;

-- ---------------------------------------------------------------------------
-- 2) Puanı sunucuda hesapla + makullük kontrolü
-- Aynı olay (BEFORE INSERT) için tetikleyiciler AD SIRASIYLA çalışır:
--   matches_server_time  (schema.sql: created_at := now())
--   matches_zz_score     (bu dosya: kırpma + puan + ranked)   ← her zaman en son
create or replace function public.matches_validate_score() returns trigger
language plpgsql as $$
declare
  v_suspicious boolean := false;
begin
  -- 2:30'luk maç için üst sınırlar (aşan değer kırpılır ve satır sıralama dışı kalır)
  if new.kills  > 40     then new.kills  := 40;     v_suspicious := true; end if;
  if new.pearls > 40     then new.pearls := 40;     v_suspicious := true; end if;
  if new.deaths > 40     then new.deaths := 40;     v_suspicious := true; end if;
  if new.damage > 250000 then new.damage := 250000; v_suspicious := true; end if;

  -- Puan = öldürme×100 + inci×50 + hasar/100 − ölüm×25 + (galibiyet 300 / beraberlik 100), en az 0
  new.score := greatest(0,
      coalesce(new.kills, 0) * 100
    + coalesce(new.pearls, 0) * 50
    + floor(coalesce(new.damage, 0) / 100.0)::int
    - coalesce(new.deaths, 0) * 25
    + case new.result when 'win' then 300 when 'draw' then 100 else 0 end);

  -- İstemci "ranked" gönderse bile sunucu belirler. 15 sn'den kısa (ayrılma hariç) maç sayılmaz.
  new.ranked := not v_suspicious
                and not (coalesce(new.duration_sec, 0) < 15 and new.result <> 'left');
  return new;
end $$;

drop trigger if exists matches_zz_score on public.matches;
create trigger matches_zz_score before insert on public.matches
  for each row execute function public.matches_validate_score();

-- Mevcut satırlar: puanı aynı formülle yeniden hesapla ve şüphelileri sıralama dışı bırak.
-- (ranked yalnızca false'a çekilir, asla geri true yapılmaz → tekrar çalıştırmak zararsız)
update public.matches m
   set score  = greatest(0, least(m.kills, 40) * 100 + least(m.pearls, 40) * 50
                  + floor(least(m.damage, 250000) / 100.0)::int - least(m.deaths, 40) * 25
                  + case m.result when 'win' then 300 when 'draw' then 100 else 0 end),
       ranked = m.ranked and not (m.kills > 40 or m.pearls > 40 or m.deaths > 40 or m.damage > 250000
                     or (m.duration_sec < 15 and m.result <> 'left'));

-- ---------------------------------------------------------------------------
-- 3) Liderlik tablosu
--   p_period : 'week' (Pazartesi 00:00, İstanbul saatinden bu yana) veya 'all' (diğer her değer 'all' sayılır)
--   p_visitor: çağıranın ziyaretçi kimliği (isteğe bağlı). Verilirse o oyuncunun satırı is_me = true
--              olarak işaretlenir ve ilk N'de değilse gerçek sırasıyla listenin sonuna eklenir.
--   p_limit  : 1..50 (varsayılan 20)
-- Sadece ranked = true ve result <> 'left' maçlar sayılır. Oyuncu adı: en son maçındaki takma ad.
create or replace function public.leaderboard(p_period text, p_visitor uuid default null, p_limit int default 20)
returns table (rank int, player_name text, total_score bigint, matches int, wins int, best_score int, is_me boolean)
language sql stable security definer set search_path = public as $$
  with params as (
    select greatest(1, least(50, coalesce(p_limit, 20))) as lim,
           case when p_period = 'week'
                then date_trunc('week', now() at time zone 'Europe/Istanbul') at time zone 'Europe/Istanbul'
                else '-infinity'::timestamptz
           end as since
  ),
  agg as (
    select m.visitor_id,
           sum(m.score)::bigint                                     as total_score,
           count(*)::int                                            as n_matches,
           (count(*) filter (where m.result = 'win'))::int          as n_wins,
           max(m.score)::int                                        as best,
           (array_agg(m.player_name order by m.created_at desc))[1] as last_name
      from public.matches m
     cross join params p
     where m.ranked
       and m.result <> 'left'
       and m.created_at >= p.since
     group by m.visitor_id
  ),
  ordered as (
    select a.*,
           (rank() over (order by a.total_score desc, a.best desc))::int                as rnk,
           row_number() over (order by a.total_score desc, a.best desc, a.visitor_id)  as rn
      from agg a
  )
  select o.rnk,
         o.last_name,
         o.total_score,
         o.n_matches,
         o.n_wins,
         o.best,
         coalesce(o.visitor_id = p_visitor, false)
    from ordered o
   cross join params p
   where o.rn <= p.lim
      or (p_visitor is not null and o.visitor_id = p_visitor)
   order by o.rn;
$$;

revoke all on function public.leaderboard(text, uuid, int) from public;
grant execute on function public.leaderboard(text, uuid, int) to anon, authenticated;

-- PostgREST (Supabase API) yeni fonksiyonu hemen görsün
notify pgrst, 'reload schema';
