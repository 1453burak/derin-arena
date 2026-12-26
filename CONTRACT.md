# Derin Arena — Modül Sözleşmesi (tüm subagent'lar buna uyar)

Tarayıcıda çalışan, yukarıdan görünümlü, 3v3 takım tabanlı arena nişancı oyunu. Karakterler deniz canlıları,
harita deniz tabanı (mercan resifleri = duvar, deniz yosunu = saklanma çalısı). Tüm karakterler, isimler,
çizimler ve harita ÖZGÜNDÜR — hiçbir mevcut oyunun karakter, isim, logo veya görselini kopyalama.
Tüm görseller Canvas 2D ile kodla çizilir (harici resim/ses dosyası yok, CDN yok).

## Teknik kurallar
- Saf HTML/CSS/JavaScript. Build adımı yok. ES module YOK (file:// ile açılabilmeli) — klasik `<script>` etiketleri.
- Global isim alanları: `window.SeaEngine` (motor), `window.SeaUI` (arayüz). Başka global kirletme yok (IIFE kullan).
- Oyun içi metinler Türkçe.
- Script yükleme sırası (index.html): `js/characters.js`, `js/engine.js`, `js/ui.js`, `js/main.js`.

## Dosya sahipliği
| Dosya | Sahibi |
|---|---|
| `js/characters.js`, `js/engine.js` | Oyun Motoru subagent'ı |
| `index.html`, `css/style.css`, `js/ui.js` | Arayüz subagent'ı |
| `js/main.js`, `README.md` | Koordinatör subagent'ı |

## Oyun modu: "İnci Avı"
- Haritanın ortasındaki dev istiridye her 7 saniyede bir inci çıkarır.
- Oyuncular inciye değerek toplar; ölen oyuncu taşıdığı incileri yere saçar.
- Bir takım 10+ inciye ulaşırsa 15 sn geri sayım başlar; sayım bitince ve hâlâ önde ve 10+ ise kazanır.
  Sayım sırasında takım 10'un altına düşerse sayım iptal olur.
- Maç süresi 2:30. Süre bitince çok incisi olan kazanır, eşitse berabere.
- Oyuncu takımı (mavi, alt taraf): oyuncu + 2 bot. Rakip takım (kırmızı, üst taraf): 3 bot.
- Ölen 3 sn sonra kendi bölgesinde yeniden doğar.

## Karakter verisi — `js/characters.js`
`window.SeaEngine = window.SeaEngine || {}; SeaEngine.CHARACTERS = [ ... ]` her öğe:
```js
{
  id: 'ahtapot',            // benzersiz
  name: 'Mürekkep',          // görünen ad
  species: 'Ahtapot',
  role: 'Kontrol',           // kısa rol etiketi
  description: '...',        // 1-2 cümle
  color: '#8e44ad',          // ana renk (UI kartında da kullanılır)
  stats: { hp, speed, damage, range, reload },  // UI için 1-5 arası puanlar
  attackName: '...', attackDesc: '...',
  superName: '...',  superDesc: '...'
}
```
Ayrıca `SeaEngine.drawCharacterPortrait(ctx, charId, x, y, size)` — UI'ın seçim ekranındaki kartlarda
karakteri çizebilmesi için (canvas 2D, merkez x,y).

En az 6 karakter: Ahtapot, Köpekbalığı, Balon balığı, Denizanası, Kılıç balığı, Yengeç
(her birinin farklı saldırı tipi ve süper yeteneği olmalı).

## Motor API — `js/engine.js`
```js
const game = SeaEngine.createGame(canvas, {
  playerCharId: 'ahtapot',
  onEvent: (type, data) => {}   // aşağıdaki olaylar
});
game.start();          // döngüyü başlatır (requestAnimationFrame)
game.pause(); game.resume();
game.destroy();        // döngüyü durdurur, event listener'ları kaldırır
game.setVirtualInput({ moveX, moveY, aimX, aimY, attack: bool, super: bool }); // mobil joystick (−1..1)
game.resize();         // canvas boyutu değiştiğinde (motor kendisi de window resize dinleyebilir)
```
- Masaüstü kontrolleri motorun içinde: WASD/ok tuşları hareket, fare ile nişan, sol tık saldırı,
  sağ tık veya Space/E süper. Canvas üzerinde `contextmenu` engellenir.
- Kamera oyuncuyu takip eder; harita ekrandan büyüktür.
- Canvas'ı tam ekran doldurur (devicePixelRatio dikkate alınır). HUD'u motor ÇİZMEZ — sadece dünya içi
  öğeler (can barları, isimler, cephane çubuğu karakter altında, inci sayısı karakter üstünde) motorda çizilir.

### Olaylar (`onEvent(type, data)`)
- `'hud'` (her kare veya ~10 Hz): `{ hp, maxHp, ammo, maxAmmo, superCharge /*0..1*/, myPearls,
  blueScore, redScore, timeLeft /*sn*/, countdown /*null veya sn*/, countdownTeam /*'blue'|'red'|null*/,
  respawnIn /*null veya sn*/ }`
- `'kill'`: `{ killerName, killerTeam, victimName, victimTeam }`
- `'superReady'`: `{}`
- `'gameOver'`: `{ result: 'win'|'lose'|'draw', blueScore, redScore, stats: { kills, deaths, pearlsCollected, damageDealt } }`

- `'sfx'`: `{ name, charId /*varsa*/, volume /*0..1, kameraya uzaklığa göre motor hesaplar*/, pan /*-1..1, ekranda sol/sağ*/, isPlayer /*bool*/ }`
  Motor, volume < 0.05 ise olayı göndermez. Aynı isimli olayı karede en fazla ~3 kez gönderir (spam yok).
  `name` değerleri:
  `attack` (charId ile), `super` (charId ile), `hit` (mermi birine çarptı), `playerHurt` (oyuncu hasar aldı, isPlayer),
  `death`, `wallHit` (mermi duvara çarptı), `explosion` (yengeç bombası vb. alan patlaması), `heal`,
  `pearlSpawn` (istiridye inci çıkardı), `pearlPickup`, `pearlDrop`, `respawn`, `countdownTick` (geri sayımda her saniye),
  `matchStart`, `win`, `lose`, `draw`, `superReady` (sadece oyuncu), `reload` (oyuncunun bir cephanesi doldu, isPlayer).
  Demo modunda motor `sfx` olayı GÖNDERİR ama main.js demo oyunun seslerini çalmaz.

## Ses — `js/audio.js` (`window.SeaAudio`)
Harici dosya yok; tüm sesler Web Audio API ile sentezlenir.
`SeaAudio = { unlock(), play(name, opts /*{charId, volume, pan}*/), setMuted(bool), isMuted(), setVolume(0..1), startMusic(), stopMusic() }`
- `unlock()` ilk kullanıcı etkileşiminde çağrılır (tarayıcı autoplay kuralı).
- UI sesleri: `uiClick`, `uiSelect`, `uiBack`. Ayrıca motor sfx isimlerinin hepsi.
- Hafif, döngüsel, sakin sualtı ambiyans/müzik (startMusic) — menüde ve maçta.
- Sessiz ayarı localStorage `derinArena.muted`.
- Script sırası: `js/characters.js`, `js/engine.js`, `js/audio.js`, `js/ui.js`, `js/main.js`.

## Arayüz API — `js/ui.js`
`window.SeaUI = { init(callbacks) , showScreen(name), updateHud(data), addKillFeed(data), showSuperReady(), showGameOver(data) }`
- `init({ onPlay(charId), onRestart(), onMenu(), onPauseToggle() })`
- Ekranlar: `'menu'` (logo + Oyna butonu + kısa kontrol açıklaması), `'select'` (karakter seçimi, kartlar
  `SeaEngine.CHARACTERS` ve `drawCharacterPortrait` ile), `'game'` (HUD overlay), `'pause'`, `'gameover'`.
- HUD: üstte skor (mavi vs kırmızı inci), süre, geri sayım banner'ı; altta can, cephane, süper butonu;
  sağ üstte öldürme akışı; ölünce "Yeniden doğuluyor: 3" yazısı.
- Dokunmatik cihazlarda (`'ontouchstart' in window`) sol alt hareket joystick'i, sağ alt nişan/ateş joystick'i,
  süper butonu. Değerleri `SeaUI` bir callback ile verir: `init` callbacks'ine `onVirtualInput(input)` ekle.
- Arka planda menüdeyken kabarcık/okyanus animasyonu (CSS ile).
- `#game-canvas` id'li canvas index.html'de bulunur, HUD bunun üstünde absolute overlay'dir.
  HUD öğeleri `pointer-events: none` (butonlar hariç), böylece fare canvas'a ulaşır.

## main.js (koordinatör)
UI ve motoru bağlar: onPlay → createGame; onEvent → SeaUI.updateHud / addKillFeed / showGameOver; vb. ESC ile duraklatma.

---------------------------------------------------------------------------------------------------
# ÇOK OYUNCULU (Multiplayer) — Sözleşme v2

## Mimari
- Sunucu YOK (site GitHub Pages'te statik). Oyuncular WebRTC veri kanalıyla bağlanır; sinyalleşme için
  PeerJS'in ücretsiz bulut sunucusu kullanılır. Kütüphane: `<script src="https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js"></script>`
  (index.html'de, characters.js'den ÖNCE; yüklenemezse tek oyunculu mod yine çalışmalı).
- **Host-otoriter**: odayı kuran oyuncu (host) simülasyonu çalıştırır. İstemciler sadece girdi gönderir,
  host ~20 Hz anlık görüntü (snapshot) yayınlar, istemci motoru bunu çizer (interpolasyonla).
- Oda kodu: 6 haneli, sadece rakam (`0-9`). PeerJS peer id = `derinarena-v1-` + KOD.
- Maks 6 insan oyuncu; 3v3 boş slotları botlar doldurur. Min 2 insan oyuncu ile başlar.
- Lobide herkes takım (mavi/kırmızı, takım başı maks 3) ve karakter seçer, "Hazır" der.
  **Tüm oyuncular hazır olunca** (ve ≥2 oyuncu) host 3 sn geri sayım başlatır, sonra maç başlar.
  Geri sayım sırasında biri hazırı kaldırırsa/ayrılırsa sayım iptal olur.
- Maç bitince herkes lobiye döner (hazır durumları sıfırlanır).
- Script sırası: peerjs (CDN), `js/characters.js`, `js/engine.js`, `js/audio.js`, `js/net.js`, `js/ui.js`, `js/main.js`.

## Dosya sahipliği (v2)
| Dosya | Sahibi |
|---|---|
| `js/net.js` (yeni) | Ağ subagent'ı |
| `js/engine.js`, `js/characters.js` | Motor subagent'ı |
| `index.html`, `css/style.css`, `js/ui.js` | Arayüz subagent'ı |
| `js/main.js`, README.md | Koordinatör |

## Ortak girdi formatı (NetInput) — istemci → host
```js
{ moveX, moveY,          // -1..1, dünya eksenlerinde (kamera dönmez)
  aimX, aimY,            // dünya eksenlerinde nişan vektörü; uzunluk = güç 0..1 (fare: imleç uzaklığı/menzil, kırpılmış)
                         // uzunluk < 0.2 => otomatik nişan (en yakın görünür düşman)
  attack,                // bool: basılı tutuluyor (sürekli ateş)
  attackTaps,            // tamsayı, kümülatif kısa dokunuş sayısı (host artışı görürse bir atış yapar)
  superPresses }         // tamsayı, kümülatif süper basışı (host artışı görürse süper kullanır)
```

## Motor API eklemeleri (`SeaEngine.createGame` seçenekleri)
```js
createGame(canvas, {
  mode: 'single' | 'host' | 'client',   // varsayılan 'single' (mevcut davranış AYNEN korunur)
  onEvent,                               // tüm modlarda: YEREL oyuncu için hud/kill/superReady/sfx/gameOver (aynı format)
  // single:
  playerCharId, demo,
  // host & client:
  players: [{ id, name, charId, team: 'blue'|'red' }],   // insan oyuncular; botlar eksik slotlara eklenir (host)
  localPlayerId,
  // client:
  onLocalInput: (netInput) => {}         // istemci motoru klavye/fare/sanal girdiyi NetInput'a çevirip ~30 Hz bildirir
})
```
Ek metodlar:
- host: `game.setRemoteInput(playerId, netInput)`, `game.getSnapshot()` → JSON-uyumlu nesne (kompakt; sayılar yuvarlanmış),
  `game.removePlayer(playerId)` (ayrılan oyuncunun birimi bota dönüşür).
- client: `game.applySnapshot(snap)`. İstemci motoru simülasyon YAPMAZ (sadece interpolasyon + kendi birimi için
  isteğe bağlı hafif hareket tahmini), ama `onEvent` olaylarını tek oyunculu gibi YEREL olarak üretir:
  hud (kendi biriminden + skorlardan), kill, superReady, gameOver (kendi takımına göre win/lose/draw) ve
  sfx (volume/pan'ı KENDİ kamerasına göre hesaplar).
- Snapshot içeriği (öneri): `{ t, timeLeft, blue, red, countdown, countdownTeam, over: null|{winner,stats:{[playerId]:{kills,deaths,pearlsCollected,damageDealt}}},
  units:[{id,name,charId,team,isHuman,x,y,a,hp,mhp,ammo,sc,pearls,dead,respawnIn,flags...}], projs:[...], pearls:[...],
  fx:[ ...son snapshot'tan beri olan olaylar: {k:'sfx',name,charId,x,y,owner}, {k:'kill',...}, {k:'boom',x,y,r}, {k:'hit',x,y}, ... ] }`
  Görsel efektler (patlama, mürekkep bulutu, ışın, sonar, yunus atlayışı, parçacıklar) istemcide de görünmeli.
- Çalılarda saklanma istemci tarafında kendi takımına göre uygulanır (hile koruması gerekmez).
- Host'un kendisi de oyuncudur: host makinesinde host oyuncusu yerel girdiyle (tek oyunculu gibi) oynar.
- Tüm modlar: `game.showChat(who, msgId)` → bool — `who`: playerId (string), birim id (number) veya `'local'`
  (yerel oyuncu). Birimin üstünde ~3 sn konuşma balonu çizer (görünmeyen birimde çizilmez). Takım görünürlüğünü ve
  kayıt satırını ÇAĞIRAN halleder. Botların kendiliğinden mesajları (single/host) `onEvent('chat', {name, team, msgId, bot:true})`
  olarak bildirilir (balon motor tarafından çizilir).

## Ağ API — `js/net.js` (`window.SeaNet`)
```js
SeaNet.isAvailable()                         // PeerJS yüklendi mi
SeaNet.createRoom({ name, charId }) -> Promise<{ code }>
SeaNet.joinRoom(code, { name, charId }) -> Promise<void>   // hata: {code:'not-found'|'full'|'in-game'|'network'|'timeout', message (Türkçe)}
SeaNet.leave()
SeaNet.setLocal({ name?, charId?, team?, ready? })        // lobide kendi bilgisini güncelle
SeaNet.isHost(); SeaNet.myId(); SeaNet.getLobby()          // {code, state:'lobby'|'countdown'|'playing', countdown, players:[{id,name,charId,team,ready,isHost,ping}]}
SeaNet.on(event, fn); SeaNet.off(event, fn)
// olaylar:
//  'lobby'        (lobbyState)              — lobi her değiştiğinde (herkeste)
//  'start'        ({ players, localPlayerId })  — maç başlıyor (herkeste; players motorun formatında)
//  'input'        ({ playerId, input })      — sadece host: istemci girdisi
//  'snapshot'     (snap)                     — sadece istemci
//  'end'          ()                         — maç bitti, lobiye dönülüyor (herkeste)
//  'playerLeft'   ({ playerId, name })       — herkeste (host oyun içindeyse game.removePlayer çağrılır)
//  'disconnected' ({ reason })               — bağlantı koptu / host ayrıldı (istemci) — Türkçe reason
//  'error'        ({ code, message })
//  'chat'         ({ playerId, msgId, team, name }) — host onaylı hızlı mesaj (kendi mesajın da gelir; takım mesajı yalnızca o takıma)
SeaNet.sendInput(netInput)                  // istemci → host
SeaNet.broadcastSnapshot(snap)              // host → herkes
SeaNet.endMatch()                           // host: maç bitti → herkes lobiye ('end' yayınlanır)
SeaNet.sendChat(msgId) -> bool              // hızlı mesaj gönder (görüntü 'chat' olayıyla gelir)
```
- **Hızlı mesajlar (PROTOCOL_VERSION 2):** istemci → host `{t:'chat', m:id}`; host doğrular (tamsayı,
  `SeaChat.isValid`), oyuncu başına hız sınırı uygular (≥1,2 sn aralık, 9,5 sn'de en fazla 5; istemci 1,5 sn / 10 sn'de 5
  uygular), takım mesajlarını (`SeaChat.isTeamOnly`) lobide atar, sonra `{t:'chat', from, m, team}` gönderir —
  takım mesajını YALNIZCA gönderenin takımındaki oyunculara (host'un kendisi dahil), diğerlerini herkese. Geçersiz/fazla
  mesajlar sessizce atılır (`_debug().stats.chatDropped`). Metin tablosu `js/quickchat.js`'te; ağda sadece numara gider.
- Bot mesajları snapshot `fx` içinde `{k:'c', u:birimId, m:id}` olarak gider; istemci rakip takımın takım mesajını göstermez.
- Host, lobi durumunun tek doğru kaynağıdır; "hepsi hazır → geri sayım → start" mantığı net.js'de host tarafında.
- Takım dengesi: katılana otomatik olarak az kişili takım atanır; oyuncu değiştirmek isterse ve yer varsa değiştirebilir.
- Heartbeat/ping ~1 sn; 6 sn yanıt yoksa oyuncu düşmüş sayılır. Host ayrılırsa istemciler 'disconnected' alır.
- Aynı isimler: host gerekirse "Ad (2)" yapar. İsim maks 12 karakter, HTML'e textContent ile basılmalı.

## Arayüz eklemeleri (SeaUI)
- Menüde: "Tek Oyuncu" ve "Çok Oyunculu" butonları.
- Çok oyunculu ekranı (`'online'`): takma ad girişi (localStorage `derinArena.name`), "Oda Kur" butonu,
  "Kod ile Katıl" (6 haneli sayısal kod girişi, rakam dışı karakterler atılır) ve durum/hata mesajları. PeerJS yoksa bilgilendirme.
- Lobi ekranı (`'lobby'`): büyük oda kodu + "Kopyala" butonu (navigator.clipboard, tıklamada), "Bu kodu arkadaşlarınla paylaş",
  mavi ve kırmızı takım sütunları (oyuncu adı, karakter portresi, hazır ✓, host ★, ping), boş slotlar "Bot",
  takım değiştir butonu, karakter seçici (mevcut kart ızgarasını yeniden kullan veya kompakt sürüm), büyük "Hazır" / "Hazır Değil" butonu,
  "Odadan Ayrıl" butonu, geri sayım bandı ("Maç 3 sn içinde başlıyor").
- Yeni SeaUI metodları: `showLobby(lobbyState, myId)` (lobiyi çiz/güncelle), `showOnlineStatus(text, isError)`,
  `showToast(text)`. Yeni callback'ler: `onOnlineMenu()`, `onCreateRoom(name)`, `onJoinRoom(code, name)`,
  `onLobbyChange({charId?, team?, ready?})`, `onLeaveRoom()`.
- Çok oyunculu maçta duraklatma menüsü oyunu DURDURMAZ (sadece menü açar), "Odadan Ayrıl" seçeneği gösterir.
- Maç sonu ekranında çok oyunculuda "Lobiye Dön" (otomatik de döner) gösterilir.

---------------------------------------------------------------------------------------------------
# Tema kancaları (kozmetik temalar)

Genel, kalıcı süsleme altyapısı (`js/characters.js` + `js/engine.js`). İçinde HİÇBİR temaya özgü kod yoktur.
Temalar ayrı dosyalarda yaşar (`js/themes/<id>.js`, `css/themes/<id>.css`) ve sadece görseldir: oynanış,
çarpışma, denge, ağ protokolü ve snapshot DEĞİŞMEZ. Her istemci temayı kendisi seçer (karışık durumlar sorunsuzdur).
Hiç tema kayıtlı değilse kancalar çağrılmaz; oyun birebir eskisi gibi çizilir.

```js
SeaEngine.registerTheme({
  id: 'ornek',                                   // <body>'ye 'theme-ornek' sınıfı eklenir (temanın CSS'i bununla kapsamlanır)
  decorateCreature(ctx, charId, r, angle, t, opts, frame) {},
  drawWorldGround(ctx, view, t) {},              // dünya uzayı: istiridye/alanlardan sonra, inci ve birimlerden önce
  drawWorldTop(ctx, view, t) {},                 // dünya uzayı: mercan duvarlarından hemen sonra (duvar süsleri)
  drawScreen(ctx, w, h, t, view) {}              // ekran uzayı (CSS px, dpr ölçekli): ışık hüzmelerinden sonra, isim/can barlarından önce
});
SeaEngine.themes        // kayıtlı temalar (salt okunur)
SeaEngine.hasThemes()   // bool
```
- `decorateCreature`, `drawCreature` içinde gövde çizildikten SONRA (vuruş parlamasından önce) çağrılır; bu yüzden
  oyun içinde ve seçim/lobi portrelerinde (`drawCharacterPortrait`) aynı şekilde uygulanır. `ctx` canlının yerel
  çizim çerçevesindedir: `frame.view === 'side'` (köpekbalığı, balon, kılıç, yunus: döndürülmüş, +x yönüne bakar,
  sola bakarken `frame.flipped` ve y ekseni ters), `'top'` (yengeç: döndürülmüş, kıskaçlar +x), `'front'`
  (ahtapot, denizanası: döndürülmemiş; `frame.lx/ly` bakış yönü). `r` gövde yarıçapı, `t` animasyon zamanı.
  `opts.portrait` portrede `true` olabilir. `frame` nesnesi yeniden kullanılır, saklanmamalıdır.
- `view` (salt okunur, kare başı güncellenir): `{ x0, y0, x1, y1 /*görünen dünya alanı*/, zoom, dpr, cssW, cssH,
  quality /*0 düşük,1 orta,2 tam — uyarlanır kalite*/, time, demo, mapW, mapH, tile,
  walls /*[{x,y,c,r,right,down}] mercan karoları*/, clam: {x, y, lift /*üst kabuğun yukarı kalkışı*/},
  spawns: { blue:{x,y}, red:{x,y} } }`.
- Her kanca çağrısı `ctx.save()/restore()` ve `try/catch` ile sarılır; hata veren kanca o tema için kapatılır
  (konsola bir kez uyarı). Kancalar kare başına büyük nesne üretmemeli (telefon performansı).
- Tema script'leri `engine.js`/`ui.js`'den sonra, `main.js`'den önce yüklenir; temayı kapatmak için
  index.html'deki iki satırı (`<link>` + `<script>`) kaldırmak yeterlidir, başka hiçbir özellik temaya bağlı değildir.

---------------------------------------------------------------------------------------------------
# Gizli hile kodları (`js/cheats.js` → `window.SeaCheats`)

Oyunun sahibinin bazı oyunculara verdiği gizli kodlar. Kodlar depoda yalnızca SHA-256 özeti olarak durur.
```js
SeaCheats.getBoost()   // { hp, dmg, sup, spd } — 1 = yok; sınırlar hp ≤ 2, dmg ≤ 1.5, sup ≤ 2, spd ≤ 1.1
SeaCheats.isActive(); SeaCheats.clear(); SeaCheats.apply(code) -> Promise<{ok, boost}>; SeaCheats.onChange(fn)
```
- Motor: `createGame({ playerBoost })` (single: yerel oyuncu; client: yalnızca kendi hareket tahmini) ve host'ta
  `players[i].boost` (motor yeniden temizler/kırpar). Etkisi: maxHp (doğuş/yeniden doğuş canı dahil), birimin
  verdiği TÜM hasar (`hurt` içinde kaynağa göre), süper dolum hızı (hile hasarından değil temel hasardan), hareket hızı.
  Botlara hiç uygulanmaz; ayrılan oyuncunun birimi bota dönünce çarpanlar kaldırılır. İstemciler yalnızca snapshot
  meta'sındaki `mh`'yi (can barı oranı) görür.
- Ağ (PROTOCOL_VERSION **2 kalır**): `hello` ve `set` mesajlarında isteğe bağlı `boost` alanı;
  `SeaNet.createRoom/joinRoom(…, { boost })`, `SeaNet.setLocal({ boost })`. Host sayıları temizler/kırpar, lobi
  görüntüsüne ve diğer oyunculara giden `start` mesajına KOYMAZ; yalnızca kendi motoruna verir. Eski istemciler alanı
  göndermez (çarpan 1), eski host'lar bilinmeyen alanı yok sayar → uyumlu, sürüm artışı gerekmez.
- İstatistik: `SeaStats.matchStart({ …, boosted })` → `matches.boosted` (`supabase/cheats.sql`). Sütun yoksa
  insert bir kez `boosted` olmadan yeniden denenir. Yönetim paneli `boosted = true` satırlara "hileli" etiketi koyar.
