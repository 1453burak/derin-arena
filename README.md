# Derin Arena — İnci Avı

Tarayıcıda oynanan, yukarıdan görünümlü **3'e 3 takım nişancı oyunu**. Savaşçılar deniz canlılarıdır,
arena ise mercan resifleri ve deniz yosunlarıyla dolu bir deniz tabanıdır. Tüm karakterler, çizimler ve
harita bu proje için özgün olarak kodla (Canvas 2D) çizilmiştir; harici resim, ses ya da internet bağlantısı gerekmez.

## Nasıl açılır?

1. Klasördeki **`index.html`** dosyasına çift tıklayın (Chrome, Edge, Firefox veya Safari ile açılır).
2. **Oyna** → karakterini seç → **Savaşa Başla**.

Sunucu ya da kurulum gerekmez; dosya doğrudan `file://` ile çalışır. İsterseniz klasörü herhangi bir
statik sunucuyla da yayınlayabilirsiniz (ör. telefondan oynamak için).

## Kontroller

### Bilgisayar
| Tuş | İşlev |
|---|---|
| `W` `A` `S` `D` veya ok tuşları | Hareket |
| Fare | Nişan alma |
| Sol tık (basılı tutulabilir) | Saldırı |
| Sağ tık, `Space` veya `E` | Süper yetenek (süper çubuğu dolunca) |
| `ESC` veya `P` | Duraklat / devam et |
| `Enter` | Menüde ilerle / seçili karakterle başla |
| `M` | Sesi aç / kapat |

Pencereden çıkınca veya sekme değiştirince oyun otomatik duraklar.

### Dokunmatik (telefon / tablet)
- **Ekranın sol yarısı:** başparmağınızı nereye koyarsanız hareket joystick'i orada belirir (yüzen joystick)
- **Ekranın sağ yarısı:** nişan joystick'i belirir; sürükleyerek nişan alın, **bırakınca ateş edin**
  (kısa dokunuş en yakın rakibe ateş eder)
- **Yıldız butonu:** süper yetenek — çevresindeki sarı halka süperin doluluğunu gösterir
- Sol üstte duraklat ve ses butonları bulunur.
- Hasar alınca, ölünce ve süper hazır olunca telefon kısaca titreşir (destekleyen cihazlarda).

## Telefonda oynama

- Oyun bir **web uygulamasıdır**; telefon tarayıcısında linki açmanız yeterlidir. En iyi deneyim için telefonu
  **yatay** tutun. Maç sırasında telefon dikey tutulursa "Telefonu yan çevir" uyarısı çıkar ve oyun bekler;
  telefonu yan çevirince kaldığı yerden devam eder (istenirse **Dikey devam et** ile dikeyde de oynanabilir).
- Ana menüdeki **Tam Ekran** butonu tarayıcı çubuklarını gizler. Telefonda **Savaşa Başla**'ya basınca da
  tam ekran + yatay kilit otomatik denenir (tarayıcı veya gömülü sayfa izin vermezse sessizce geçilir;
  iPhone Safari tam ekranı desteklemediği için buton orada görünmez).
- Ana ekrana ekleme: Android Chrome'da menü → **Ana ekrana ekle**, iPhone Safari'de Paylaş → **Ana Ekrana Ekle**.
  Sayfa bir web sunucusundan açıldığında `manifest.webmanifest` sayesinde uygulama gibi tam ekran ve yatay açılır.
- Sayfa kaydırma, yakınlaştırma, çift dokunuşla büyütme ve uzun basışta çıkan menüler oyun sırasında kapatılmıştır.
  Çentikli ekranlarda arayüz güvenli alan boşluklarına (safe area) göre yerleşir.
- Uygulamadan çıkınca veya sekme değiştirince maç otomatik duraklar.

## Oyun modu: İnci Avı

- Takımınız **mavi** (alt taraf): siz + 2 bot. Rakip takım **kırmızı** (üst taraf): 3 bot.
- Haritanın ortasındaki **dev istiridye** her 7 saniyede bir inci çıkarır. İncinin üzerinden geçerek toplayın.
- Ölen oyuncu taşıdığı tüm incileri yere saçar — rakipleri avlayıp incilerini kapın!
- Bir takım **10 veya daha fazla** inciye ulaşırsa **15 saniyelik geri sayım** başlar. Sayım bittiğinde o takım
  hâlâ öndeyse ve en az 10 incisi varsa **kazanır**. Sayım sırasında 10'un altına düşülürse sayım iptal olur.
- Maç süresi **2:30**. Süre bitince en çok inciye sahip takım kazanır; eşitlikte maç **berabere** biter.
- Ölen oyuncu **3 saniye** sonra kendi bölgesinde yeniden doğar.
- **Deniz yosunları** içinde saklanabilirsiniz; **mercanlar** duvar görevi görür ve mermileri durdurur.
- Can, bir süre hasar almayınca yavaşça yenilenir. Her karakterin 3 cephanesi vardır, kendiliğinden dolar.
- Rakiplere hasar verdikçe **süper çubuğu** dolar; dolunca süper yeteneğinizi kullanabilirsiniz.

## Karakterler

| Ad | Tür | Rol | Saldırı | Süper |
|---|---|---|---|---|
| **Mürekkep** | Ahtapot | Kontrol | *Mürekkep Üçlüsü* — yelpaze şeklinde üç mürekkep damlası | *Kara Bulut* — rakipleri yavaşlatan, hasar veren mürekkep bulutu |
| **Dişli** | Köpekbalığı | Saldırgan | *Diş Fırtınası* — kısa menzilde üç keskin diş | *Av Atılışı* — nişan yönüne hızla atılıp yoldaki rakipleri savurur |
| **Diken** | Balon balığı | Tank | *Diken Yelpazesi* — geniş alana altı diken | *Şişme Kalkanı* — şişip çevresini iter, kısa süre çok az hasar alır |
| **Işıltı** | Denizanası | Destek | *Zincir Şimşek* — ikinci bir rakibe sıçrayan elektrik | *Şifa Dalgası* — dostları iyileştirir, rakipleri yavaşlatır |
| **Mızrak** | Kılıç balığı | Keskin Nişancı | *Delici Atış* — rakiplerin içinden geçen uzun menzilli su mızrağı | *Okyanus Işını* — duvarları bile delen dev su ışını |
| **Kıskaç** | Yengeç | Topçu | *Baloncuk Bombası* — duvarların üzerinden aşan bomba | *Bomba Yağmuru* — hedef bölgeye art arda yedi bomba |
| **Sonar** | Yunus | Çevik Avcı | *Sonar Dalgası* — genişleyerek ilerleyen, yolundaki tüm rakiplerin içinden geçen ses dalgası | *Dalga Atlayışı* — duvarların üzerinden hedefe zıplar (havadayken hasar almaz), indiği yerde ağır hasar verip savurur, kendisi iyileşir ve bir an korunur. **Oyunun en güçlü karakteri!** |

## Dosya yapısı

```
oyun/
├── index.html          Sayfa iskeleti: oyun canvas'ı + tüm ekranlar (menü, seçim, HUD, duraklat, oyun sonu)
├── css/style.css       Görsel tasarım: okyanus arka planı, butonlar, kartlar, HUD, dokunmatik kontroller
├── js/characters.js    Karakter verileri (SeaEngine.CHARACTERS) ve canlıların Canvas çizimleri / portreler
├── js/engine.js        Oyun motoru (SeaEngine.createGame): harita, fizik, çarpışma, mermiler, yetenekler,
│                       bot yapay zekâsı, inci kuralları, kamera, klavye/fare girdisi ve dünya çizimi
├── js/audio.js         Ses (SeaAudio): Web Audio API ile sentezlenen tüm efektler ve sualtı ambiyans müziği
├── js/ui.js            Arayüz (SeaUI): ekran geçişleri, karakter seçimi, HUD, öldürme akışı,
│                       oyun sonu ekranı ve dokunmatik joystick'ler
├── js/main.js          Koordinatör: arayüz ile motoru birbirine bağlar (maç başlatma/bitirme, olayları HUD'a
│                       aktarma, ESC ile duraklatma, odak kaybında otomatik duraklatma, menü arkasındaki demo maç)
├── manifest.webmanifest Web uygulaması bildirimi (ana ekrana ekleme: tam ekran, yatay)
├── icon.svg            Uygulama / sekme simgesi
├── CONTRACT.md         Modüller arası sözleşme (API ve olay tanımları)
└── README.md           Bu dosya
```

Modüller birbirine yalnızca global nesneler üzerinden bağlıdır: `window.SeaEngine` (motor), `window.SeaAudio` (ses) ve `window.SeaUI`
(arayüz). Ayrıntılı API için `CONTRACT.md` dosyasına bakın.

## Ses

- Tüm sesler **Web Audio API** ile gerçek zamanlı sentezlenir (`js/audio.js`); ses dosyası yoktur.
  Sualtı hissi için çıkış boğuk (alçak geçiren filtreli), efektler kabarcıklı ve çizgi film tarzındadır.
- Her karakterin kendine özgü saldırı ve süper sesi vardır (mürekkep şapırtısı, köpekbalığı ısırığı,
  diken patlamaları, elektrik çarpması, kılıç vınlaması, yengeç bombası, yunus sonarı).
- Menüde ve maçta hafif, döngüsel bir ambiyans müziği çalar; duraklatınca kısılır.
- Tarayıcı kuralı gereği ses ilk tıklama / tuşa basışta açılır.
- Sağ üstteki (oyunda sol üstte, duraklat butonunun yanında) 🔊 butonu veya **`M`** tuşu ile ses
  açılıp kapatılır; tercih tarayıcıda hatırlanır.

## Notlar

- Ana menü ve karakter seçimi ekranının arkasında botların oynadığı canlı bir demo maç döner. İşletim
  sisteminizde "animasyonları azalt" ayarı açıksa demo ve portre animasyonları kapatılır.
- Son seçtiğiniz karakter tarayıcıda hatırlanır.
