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
