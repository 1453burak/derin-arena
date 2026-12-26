-- Derin Arena — istatistik veritabanı şeması (Supabase / PostgreSQL)
-- Supabase panelinde: SQL Editor > New query > bu dosyanın tamamını yapıştır > Run.
-- Birden fazla kez çalıştırılabilir (idempotent).
--
-- IP adresi KAYDEDİLMEZ. Kaydedilenler: rastgele ziyaretçi kimliği (tarayıcıda üretilir),
-- takma ad, cihaz/tarayıcı türü, oturum süresi, maç sonuçları ve puanlar.
--
-- Yetki modeli:
--   * anon (oyun sitesi, herkese açık anahtar): sadece INSERT (visits, matches) ve
--     heartbeat() fonksiyonu ile kendi oturumunun süresini güncelleme. Okuma/silme YOK.
--   * yönetici: Supabase Auth ile giriş yapan ve e-postası admins tablosunda olan kullanıcı:
--     SELECT ve DELETE.

-- ---------------------------------------------------------------------------
-- Yöneticiler
create table if not exists public.admins (
  email text primary key
);
alter table public.admins enable row level security;
-- (admins tablosuna kimse API'den erişemez; sadece SQL Editor'den yönetilir)

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a
    where lower(a.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;

-- ---------------------------------------------------------------------------
-- Ziyaret oturumları (sayfa açıldığında 1 satır; heartbeat ile süre güncellenir)
create table if not exists public.visits (
  id           uuid primary key,                          -- istemcide üretilir (crypto.randomUUID)
  visitor_id   uuid not null,                             -- localStorage'da kalıcı rastgele kimlik
  player_name  text not null default 'Misafir' check (char_length(player_name) between 1 and 24),
  started_at   timestamptz not null default now(),
  last_seen    timestamptz not null default now(),
  duration_sec integer not null default 0 check (duration_sec between 0 and 86400),
  device       text check (device in ('mobile','tablet','desktop')),
  browser      text check (char_length(browser) <= 24),
  lang         text check (char_length(lang) <= 16),
  app_version  text check (char_length(app_version) <= 24)
);
create index if not exists visits_started_idx on public.visits (started_at desc);
create index if not exists visits_visitor_idx on public.visits (visitor_id);

-- Maç sonuçları (her biten maçta oyuncunun kendi tarayıcısından 1 satır)
create table if not exists public.matches (
  id            uuid primary key,
  visit_id      uuid references public.visits(id) on delete set null,
  visitor_id    uuid not null,
  player_name   text not null default 'Misafir' check (char_length(player_name) between 1 and 24),
  created_at    timestamptz not null default now(),   -- maç bitiş zamanı (sunucu saati)
  mode          text not null check (mode in ('single','mp-host','mp-client')),
  char_id       text not null check (char_length(char_id) <= 24),
  team          text check (team in ('blue','red')),
  result        text not null check (result in ('win','lose','draw','left')),
  kills         integer not null default 0 check (kills between 0 and 999),
  deaths        integer not null default 0 check (deaths between 0 and 999),
  pearls        integer not null default 0 check (pearls between 0 and 999),
  damage        integer not null default 0 check (damage between 0 and 10000000),
  score         integer not null default 0 check (score between 0 and 1000000),
  duration_sec  integer not null default 0 check (duration_sec between 0 and 3600),
  human_players integer not null default 1 check (human_players between 1 and 6),
  blue_score    integer check (blue_score between 0 and 999),
  red_score     integer check (red_score between 0 and 999)
);
create index if not exists matches_created_idx on public.matches (created_at desc);
create index if not exists matches_visitor_idx on public.matches (visitor_id);

-- ---------------------------------------------------------------------------
-- RLS
alter table public.visits  enable row level security;
alter table public.matches enable row level security;

drop policy if exists visits_insert_anon  on public.visits;
drop policy if exists visits_admin_select on public.visits;
drop policy if exists visits_admin_delete on public.visits;
drop policy if exists matches_insert_anon  on public.matches;
drop policy if exists matches_admin_select on public.matches;
drop policy if exists matches_admin_delete on public.matches;

create policy visits_insert_anon  on public.visits  for insert to anon, authenticated with check (duration_sec = 0);
create policy visits_admin_select on public.visits  for select to authenticated using (public.is_admin());
create policy visits_admin_delete on public.visits  for delete to authenticated using (public.is_admin());
create policy matches_insert_anon  on public.matches for insert to anon, authenticated with check (true);
create policy matches_admin_select on public.matches for select to authenticated using (public.is_admin());
create policy matches_admin_delete on public.matches for delete to authenticated using (public.is_admin());

-- Sunucu saatini zorla (istemci started_at/created_at gönderse bile)
create or replace function public.force_server_time() returns trigger
language plpgsql as $$
begin
  if tg_table_name = 'visits' then
    new.started_at := now(); new.last_seen := now(); new.duration_sec := 0;
  else
    new.created_at := now();
  end if;
  return new;
end $$;
drop trigger if exists visits_server_time  on public.visits;
drop trigger if exists matches_server_time on public.matches;
create trigger visits_server_time  before insert on public.visits  for each row execute function public.force_server_time();
create trigger matches_server_time before insert on public.matches for each row execute function public.force_server_time();

-- Heartbeat: istemci ~30 sn'de bir çağırır. Sadece visit_id + visitor_id eşleşen satırın
-- last_seen/duration değerini günceller; süre sunucu saatinden hesaplanır.
-- Oturum en fazla 12 saat uzayabilir; 10 dk'dan uzun sessizlikten sonra gelen heartbeat
-- süreyi artırmaz (sekme uykudaydı), sadece last_seen'i tazeler.
create or replace function public.heartbeat(p_visit uuid, p_visitor uuid, p_name text default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.visits v
     set duration_sec = least(43200, v.duration_sec +
           case when now() - v.last_seen <= interval '10 minutes'
                then greatest(0, extract(epoch from (now() - v.last_seen))::int) else 0 end),
         last_seen   = now(),
         player_name = coalesce(nullif(left(btrim(p_name), 24), ''), v.player_name)
   where v.id = p_visit and v.visitor_id = p_visitor
     and v.started_at > now() - interval '12 hours';
end $$;
revoke all on function public.heartbeat(uuid, uuid, text) from public;
grant execute on function public.heartbeat(uuid, uuid, text) to anon, authenticated;

-- Tablo yetkileri (RLS yine de uygulanır)
grant insert on public.visits, public.matches to anon, authenticated;
grant select, delete on public.visits, public.matches to authenticated;
revoke update on public.visits, public.matches from anon, authenticated;

-- ---------------------------------------------------------------------------
-- YÖNETİCİ: aşağıdaki satırdaki e-postayı, Authentication > Users'da oluşturduğun
-- yönetici kullanıcının e-postasıyla değiştirip çalıştır.
-- insert into public.admins (email) values ('SENIN-EPOSTAN@ornek.com') on conflict do nothing;
