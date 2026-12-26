/* Derin Arena — istatistik ayarları (oyun ve yönetim paneli ortak kullanır).
 * url ve anonKey Supabase panelinden alınır: Project Settings > API (veya "API Keys").
 *   url     : "Project URL"  (ör. https://abcdefghijkl.supabase.co)
 *   anonKey : "anon public" anahtarı (eyJ... ile başlar) veya yeni "publishable" anahtar (sb_publishable_...)
 * Bu anahtar herkese açık olacak şekilde tasarlanmıştır; güvenlik veritabanındaki RLS kurallarıyla sağlanır
 * (bkz. supabase/schema.sql). "service_role" / "secret" anahtarını ASLA buraya yazma.
 * url boşsa istatistik toplama tamamen kapalıdır.
 */
window.DERIN_ANALYTICS = {
  url: 'https://prexebcrmbduuynxjode.supabase.co',
  anonKey: 'sb_publishable_fxT5_QGkBVZqy4j-Vg6lXw_90DHCvHY',
  // Sadece bu adreslerde veri toplanır (canlı site). Test sitesi ve yerel kopya veri göndermez.
  liveSites: [{ host: '1453burak.github.io', path: '/derin-arena/' }],
  appVersion: '1.0'
};
