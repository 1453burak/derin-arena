# Derin Arena — İnci Avı

Tarayıcıda oynanan, yukarıdan görünümlü **3'e 3 takım nişancı oyunu**. Savaşçılar deniz canlılarıdır,
arena ise mercan resifleri ve deniz yosunlarıyla dolu bir deniz tabanıdır. Tüm karakterler, çizimler ve
harita bu proje için özgün olarak kodla (Canvas 2D) çizilmiştir; harici resim ya da ses dosyası yoktur. Tek oyunculu mod internetsiz çalışır;
**çok oyunculu** mod için internet gerekir.

## Nasıl açılır?

1. Klasördeki **`index.html`** dosyasına çift tıklayın (Chrome, Edge, Firefox veya Safari ile açılır).
2. **Tek Oyuncu** → karakterini seç → **Savaşa Başla**.
3. Arkadaşlarınla oynamak için **Çok Oyunculu**'ya bas (aşağıdaki bölüme bakın).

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
| `T` | Hızlı mesaj panelini aç / kapat (`ESC` paneli kapatır) |
| `1`–`8` | Hızlı mesajı doğrudan gönder (1 Bana gel!, 2 Saldır!, 3 Geri çekil!, 4 İnci bende!, 5 Yardım et!, 6 Savun!, 7 Teşekkürler!, 8 İyi oyun!) |

Tek oyunculuda pencereden çıkınca veya sekme değiştirince oyun otomatik duraklar (çok oyunculuda maç durmaz).

### Dokunmatik (telefon / tablet)
- **Ekranın sol yarısı:** başparmağınızı nereye koyarsanız hareket joystick'i orada belirir (yüzen joystick)
- **Ekranın sağ yarısı:** nişan joystick'i belirir; sürükleyerek nişan alın, **bırakınca ateş edin**
  (kısa dokunuş en yakın rakibe ateş eder)
- **Yıldız butonu:** süper yetenek — çevresindeki sarı halka süperin doluluğunu gösterir
- Sol üstte duraklat, ses ve **hızlı mesaj** (konuşma balonu) butonları bulunur.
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

## Çok Oyunculu

Arkadaşlarınla internet üzerinden aynı maçta oynayabilirsin (bilgisayar ve telefon karışık olabilir).

1. Ana menüde **Çok Oyunculu**'ya bas ve bir takma ad yaz (en fazla 12 karakter; tarayıcıda hatırlanır).
2. **Oda kurmak için:** **Oda Kur**'a bas. Lobinin üstünde 6 haneli, sadece rakamlardan oluşan bir **oda kodu** (ör. `482915`) çıkar;
   **Kopyala** ile kopyalayıp arkadaşlarına gönder.
3. **Odaya katılmak için:** kodu **Kod ile Katıl** kutusuna yaz ve **Katıl**'a bas. Kod yanlışsa
   "Oda bulunamadı" uyarısı çıkar.
4. Lobide herkes **karakterini** seçer, isterse **takım değiştirir** (Mavi / Kırmızı, takım başına en fazla 3 kişi)
   ve **Hazır**'a basar.
5. **Odadaki herkes hazır olunca** (en az 2 oyuncu) 3 saniyelik geri sayım başlar ve maç açılır. Sayım sırasında
   biri "Hazır Değil" derse veya odadan çıkarsa sayım iptal olur.
6. Maç bitince sonuç ekranı görünür; birkaç saniye sonra (veya **Lobiye Dön** ile) herkes lobiye döner,
   hazır durumları sıfırlanır ve yeni maç için tekrar **Hazır** denir.

Kurallar ve notlar:
- Bir odada en fazla **6 insan oyuncu** olur. 3'e 3 takımlardaki boş yerleri **botlar** doldurur.
  Maç sırasında odadan çıkan oyuncunun yerine bot geçer; maça sonradan katılınamaz (maç bitince katılabilirsin).
- Çok oyunculu maçta duraklat menüsü oyunu durdurmaz (oyun arka planda sürer); oradan **Odadan Ayrıl** seçilebilir.
- **İnternet bağlantısı gerekir.** Oyuncular birbirine doğrudan (WebRTC, eşler arası) bağlanır; bağlantının
  kurulması için PeerJS'in ücretsiz genel sunucusu kullanılır. Ayrı bir oyun sunucusu yoktur.
- Maçı **odayı kuran kişinin** tarayıcısı yönetir: oda sahibi **sekmeyi açık ve önde tutmalı**. Sekme arka plana
  alınırsa veya telefon kilitlenirse oyun herkes için yavaşlar / takılır.
- **Oda sahibi ayrılırsa oda kapanır** (oda sahibi devri yoktur); diğer oyuncular "Oda sahibi ayrıldı" mesajıyla
  çok oyunculu ekranına döner.
- Bazı ağlarda doğrudan bağlantı kurulamayabilir: özellikle **mobil operatör (4G/5G) ağları**, kurumsal / okul
  ağları ve sıkı güvenlik duvarları (simetrik NAT / CGNAT). Bağlanamazsan aynı Wi-Fi'ye geçmeyi veya oda sahibini
  değiştirmeyi dene. Gecikme (ping) lobide her oyuncunun yanında görünür.
- Çok oyunculu mod sayfanın bir web sunucusundan (ör. GitHub Pages) açılmasını gerektirir; `file://` ile de
  çalışabilir ama PeerJS kütüphanesi internetten yüklenir — yüklenemezse sadece tek oyunculu mod açık kalır.

### Davet linki

- Lobide **Davet Linki** düğmesi oda linkini paylaşır: telefonda paylaşım menüsü açılır, bilgisayarda link panoya
  kopyalanır ("Davet linki kopyalandı"). **WhatsApp** düğmesi hazır mesajla WhatsApp'ı açar.
- Link biçimi: `<oyunun adresi>?oda=123456` (ör. `https://1453burak.github.io/derin-arena/?oda=482915`).
- Linki açan kişi doğrudan çok oyunculu ekranına gelir: kod doludur, "Arkadaşın seni 482915 numaralı odaya davet
  etti" yazar; takma adını kontrol edip **Odaya Katıl**'a basar. `?oda=` adres çubuğundan hemen silinir (sayfa
  yenilenince tekrar tetiklenmez). Geçersiz kod sessizce yoksayılır; oda yoksa / doluysa / maç sürüyorsa normal
  hata mesajı çıkar ve kod kutuda kalır.
- Oda kanalı siteye özeldir: **test sitesinin linki yalnızca test sitesinde**, canlı sitenin linki canlı sitede çalışır.
- Kod: `js/invite.js` (`window.SeaInvite`), `css/invite.css`; açılışta `main.js` → `SeaInvite.boot()`.

### Hızlı mesajlar

- Serbest yazı yok: yalnızca hazır mesajlar (moderasyon gerekmez). Oyunda sol üstteki konuşma balonu butonu
  (veya `T`) paneli açar; mesaja dokununca gönderilir ve panel kapanır. Bilgisayarda `1`–`8` doğrudan gönderir.
- **Takıma** (yalnızca takım arkadaşları görür): Bana gel!, Saldır!, Geri çekil!, İnci bende!, Yardım et!, Savun!
- **Herkese**: Teşekkürler!, İyi oyun!, Merhaba!, Bravo! ve 👍 😂 😮 😡 🐬 🎉
- Mesaj, gönderenin canlısının üstünde ~3 sn konuşma balonu (takım renginde kenarlık) ve sol tarafta kısa bir
  kayıt satırı ("Bora: Bana gel!") olarak görünür. Lobide ve maç sonu ekranında yalnızca "herkese" mesajları ve
  son mesajların listesi vardır. Tek oyunculuda da çalışır (balon yalnızca yerelde).
- Sınır: 1,5 sn'de 1, 10 sn'de en fazla 5 mesaj (istemcide ve host'ta uygulanır; fazlası atılır).
- Botlar ara sıra tepki verir (takım arkadaşının "Bana gel!"ine 👍, maç sonunda "İyi oyun!" vb.).
- Kod: `js/quickchat.js` (`window.SeaChat`, mesaj tablosu burada), `css/quickchat.css`; ağda yalnızca mesaj
  numarası gider (`{t:'chat', m}`), protokol sürümü 2.

## Oyun modu: İnci Avı

- Tek oyunculuda takımınız **mavi** (alt taraf): siz + 2 bot. Rakip takım **kırmızı** (üst taraf): 3 bot.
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
├── index.html          Sayfa iskeleti: oyun canvas'ı + tüm ekranlar (menü, seçim, çok oyunculu, lobi, HUD,
│                       duraklat, oyun sonu)
├── css/style.css       Görsel tasarım: okyanus arka planı, butonlar, kartlar, HUD, dokunmatik kontroller
├── js/characters.js    Karakter verileri (SeaEngine.CHARACTERS) ve canlıların Canvas çizimleri / portreler
├── js/engine.js        Oyun motoru (SeaEngine.createGame): harita, fizik, çarpışma, mermiler, yetenekler,
│                       bot yapay zekâsı, inci kuralları, kamera, klavye/fare girdisi ve dünya çizimi
├── js/audio.js         Ses (SeaAudio): Web Audio API ile sentezlenen tüm efektler ve sualtı ambiyans müziği
├── js/net.js           Ağ (SeaNet): PeerJS/WebRTC ile oda kurma/katılma (6 haneli sayısal kod), lobi durumu,
│                       hazır → geri sayım → maç başlatma, girdi ve anlık görüntü (snapshot) iletimi, ping
├── js/ui.js            Arayüz (SeaUI): ekran geçişleri, karakter seçimi, çok oyunculu ekranı ve lobi, HUD,
│                       öldürme akışı, oyun sonu ekranı, bildirimler ve dokunmatik joystick'ler
├── js/themes/newyear.js Yılbaşı teması (kozmetik; tarih aralığında otomatik açılır, bkz. "Temalar")
├── css/themes/newyear.css Yılbaşı temasının menü süsleri (sadece body.theme-newyear altında)
├── js/main.js          Koordinatör: arayüz, motor ve ağı birbirine bağlar (tek/çok oyunculu maç başlatma/bitirme,
│                       host'ta snapshot yayını, istemcide snapshot uygulama, lobiye dönüş, ayrılma/kopma,
│                       olayları HUD'a aktarma, ESC ile duraklatma, menü arkasındaki demo maç)
├── js/analytics-config.js İstatistik ayarları (Supabase adresi + herkese açık anahtar, canlı site adresi)
├── js/analytics.js     Anonim istatistikler (SeaStats): ziyaret, oynama süresi ve maç sonuçlarını Supabase'e yazar
├── js/invite.js        Davet linki (SeaInvite): lobide paylaş/kopyala/WhatsApp, ?oda=123456 ile açılınca katılma ekranı
├── css/invite.css      Davet linki düğmeleri ve davet bilgisi stilleri
├── js/quickchat.js     Hızlı mesajlar (SeaChat): hazır mesaj tablosu, oyun içi panel + kayıt, lobi/maç sonu kutusu
├── css/quickchat.css   Hızlı mesaj stilleri
├── js/cheats.js        Gizli hile kodları (SeaCheats): logoya 5 dokunuşla açılan kod kutusu, çarpanlar
├── css/cheats.css      Gizli kod kutusu stilleri
├── supabase/cheats.sql matches.boosted sütunu (hileli maç etiketi)
├── supabase/schema.sql İstatistik veritabanı şeması ve erişim kuralları (Supabase SQL Editor'de çalıştırılır)
├── supabase/leaderboard.sql Liderlik tablosu: sunucuda puan hesabı/kontrolü + herkese açık leaderboard() fonksiyonu
├── js/leaderboard.js   Liderlik tablosu (SeaBoard): menü ve oyun sonu butonları, Bu Hafta / Tüm Zamanlar listesi
├── css/leaderboard.css Liderlik tablosu stilleri
├── manifest.webmanifest Web uygulaması bildirimi (ana ekrana ekleme: tam ekran, yatay)
├── icon.svg            Uygulama / sekme simgesi
├── CONTRACT.md         Modüller arası sözleşme (API ve olay tanımları)
└── README.md           Bu dosya
```

Modüller birbirine yalnızca global nesneler üzerinden bağlıdır: `window.SeaEngine` (motor), `window.SeaAudio` (ses),
`window.SeaNet` (ağ) ve `window.SeaUI` (arayüz). Ayrıntılı API için `CONTRACT.md` dosyasına bakın.

## Ses

- Tüm sesler **Web Audio API** ile gerçek zamanlı sentezlenir (`js/audio.js`); ses dosyası yoktur.
  Sualtı hissi için çıkış boğuk (alçak geçiren filtreli), efektler kabarcıklı ve çizgi film tarzındadır.
- Her karakterin kendine özgü saldırı ve süper sesi vardır (mürekkep şapırtısı, köpekbalığı ısırığı,
  diken patlamaları, elektrik çarpması, kılıç vınlaması, yengeç bombası, yunus sonarı).
- Menüde ve maçta hafif, döngüsel bir ambiyans müziği çalar; duraklatınca kısılır.
- Tarayıcı kuralı gereği ses ilk tıklama / tuşa basışta açılır.
- Sağ üstteki (oyunda sol üstte, duraklat butonunun yanında) 🔊 butonu veya **`M`** tuşu ile ses
  açılıp kapatılır; tercih tarayıcıda hatırlanır.

## Temalar / Yılbaşı teması

Oyunda yalnızca **görünümü** değiştiren temalar olabilir. Temalar oynanışı, dengeyi, çarpışmaları ya da çok
oyunculu ağ protokolünü **hiç etkilemez**; her oyuncunun tarayıcısı temayı kendisi seçer (bir oyuncuda tema açık,
diğerinde kapalı olsa da aynı maçta sorunsuz oynanır). Motor ve arayüz yalnızca genel "tema kancaları" sunar
(`CONTRACT.md` → *Tema kancaları*); temaya özgü kodun tamamı ayrı dosyalardadır.

**Yılbaşı teması** (`js/themes/newyear.js` + `css/themes/newyear.css`):
- Karakterlere süsler: Mürekkep'e Noel Baba şapkası ve kollarına sarılı yanıp sönen ışıklar, Dişli'ye yan yatık şapka
  ve kırmızı-beyaz atkı, Diken'e yılbaşı süs topu kapağı + yıldız ve karlı diken uçları, Işıltı'ya dokunaçlarında renkli
  ışık dizisi + yıldız, Mızrak'a baston şekeri çizgili kılıç + küçük şapka, Kıskaç'a ren geyiği boynuzları + kırmızı
  burun, Sonar'a şapka ve ponponlu atkı. Süsler maçta da seçim/lobi portrelerinde de görünür.
- Arenada: mercan duvarlarında ışık girlandları ve süs topları, dev istiridyede kurdele ve fiyonk, iki takımın
  doğma bölgesinin yanında süslü yılbaşı ağaçları (sadece süs, çarpışması yok) ve hafif yağan deniz karı
  (düşük kalitede azalır, "animasyonları azalt" açıksa kapanır).
- Menüde: okyanus arka planında kar taneleri, logonun üstünde "Mutlu Yıllar!" kurdelesi ve şapka, büyük butonlarda kar örtüsü.

**Ne zaman açık?** Her yıl **15 Aralık – 6 Ocak** arasında (cihazın yerel tarihi, iki gün dahil) otomatik açılır.
Adres çubuğuyla zorlanabilir:
- `index.html?tema=yilbasi` → tarih ne olursa olsun açık
- `index.html?tema=kapali` → tarih ne olursa olsun kapalı

**Tarihleri değiştirmek:** `js/themes/newyear.js` dosyasının başındaki `SEASON` sabitini düzenleyin
(`{ start: { ay: 12, gun: 15 }, end: { ay: 1, gun: 6 } }`).

**Erken kapatmak / tamamen kaldırmak:** ya `SEASON` tarihlerini değiştirin ya da `index.html`'deki iki satırı silin:
`<link rel="stylesheet" href="css/themes/newyear.css">` ve `<script src="js/themes/newyear.js"></script>`.
Başka hiçbir dosyayı geri almak gerekmez; diğer özelliklerin hiçbiri bu temaya bağlı değildir. Tema dosyaları bir sonraki
yılbaşı için saklanabilir ve diğer değişikliklerle birlikte geliştirilmeye devam edebilir.

## İstatistikler

Oyunun sahibi kimin ne kadar oynadığını görebilsin diye oyun **anonim** istatistikler toplar ve bunları
ücretsiz bir [Supabase](https://supabase.com) veritabanına yazar. Ana menünün altında oyunculara kısa bir
bilgilendirme metni gösterilir.

**Ne kaydedilir?**
- **Ziyaret:** tarayıcıda üretilen rastgele bir ziyaretçi kimliği (`localStorage` → `derinArena.vid`), takma ad
  (çok oyunculuda yazılan ad; yoksa `Misafir-xxxx`), cihaz türü (telefon / tablet / bilgisayar), tarayıcı adı,
  dil, oyun sürümü ve sayfada geçirilen süre (sayfa açıkken 30 saniyede bir güncellenir; sekme arka plandayken durur).
- **Maç:** mod (tek oyunculu / çok oyunculu oda sahibi / katılımcı), karakter, takım, sonuç (galibiyet / yenilgi /
  beraberlik / maçtan ayrıldı), öldürme, ölüm, inci, verilen hasar, takım skorları, maç süresi, odadaki insan
  oyuncu sayısı ve başarı puanı. Menü arkasındaki demo maçlar ve yarıda bırakılan tek oyunculu maçlar kaydedilmez.
- **Başarı puanı** = öldürme × 100 + inci × 50 + hasar ÷ 100 − ölüm × 25 + (galibiyet 300 / beraberlik 100), en az 0.
- **IP adresi kaydedilmez**; çerez kullanılmaz. Saatler sunucu saatiyle yazılır.

**Nerede çalışır?** Yalnızca **canlı sitede** (`js/analytics-config.js` → `liveSites`). Test sitesi, yerel kopya
(`index.html`'e çift tıklama) ve diğer adresler hiçbir veri göndermez. Ayarlarda `url` boşsa toplama tamamen kapalıdır.
Deneme için adres sonuna `?istatistik=test` eklenebilir (ayarlar doluysa her sitede gönderir ve gönderilenleri
tarayıcı konsoluna yazar) — bu satırlar da veritabanına gider, denemeden sonra panelden silinebilir.

**Kurulum (özet)**
1. supabase.com'da ücretsiz bir proje aç.
2. **SQL Editor**'de `supabase/schema.sql` dosyasının tamamını çalıştır (tablolar + erişim kuralları).
3. **Authentication → Users**'da kendine bir yönetici kullanıcı oluştur ve dosyanın sonundaki `insert into public.admins …`
   satırını kendi e-postanla çalıştır.
4. **Project Settings → API**'den *Project URL* ve *anon / publishable* anahtarını `js/analytics-config.js` içine yaz
   (`service_role` / `secret` anahtarını **asla** yazma). Bu anahtar herkese açık olacak şekilde tasarlanmıştır:
   oyun sadece yeni satır ekleyebilir; okuma ve silme yalnızca yönetici girişiyle yapılabilir.
5. Değişikliği canlıya al. Toplanan veriler yönetim panelinden (`admin.html`) görülür, filtrelenir ve silinir.

## Liderlik tablosu

Ana menüdeki **Liderlik** butonu ve oyun sonu ekranındaki **Liderlik Tablosu** butonu sıralamayı açar
(oyun sonunda bir katman olarak açılır; çok oyunculuda odadan çıkılmaz, lobiye dönülünce kendiliğinden kapanır).
- **Bu Hafta** (Pazartesi 00:00, Türkiye saatinden beri) ve **Tüm Zamanlar** sekmeleri; ilk 20 oyuncu.
- Sıralama: oyuncunun **toplam başarı puanı** (eşitlikte en iyi maç puanı). Ayrıca maç, galibiyet ve en iyi puan gösterilir.
  İlk üç altın / gümüş / bronz; kendi satırın yeşil ve **Sen** etiketli (ilk 20'de değilsen gerçek sıranla en altta).
- Oyuncular tarayıcıdaki rastgele kimlikle (`derinArena.vid`) ayrılır; adı en son maçındaki takma addır.
  Tabloda kimlik veya başka tanımlayıcı bilgi **gösterilmez**, sadece takma ad ve toplamlar.
- **Sadece canlı sitede oynanan maçlar sayılır** (veri sadece oradan toplanır). Tablo, ayarlar doluysa her sitede
  okunabilir; test sitesi de canlı sıralamayı gösterir.
- Sayılmayanlar: maçtan ayrılmalar, 15 saniyeden kısa maçlar ve imkânsız değerli (aşağıya bak) maçlar.
  Sonuçlar 30 saniye önbellekte tutulur.

**Kurulum (bir kez):** `supabase/schema.sql`'den sonra Supabase **SQL Editor**'de `supabase/leaderboard.sql`
dosyasının tamamını çalıştır. Bu dosya `matches` tablosuna `ranked` sütunu, puanı sunucuda yeniden hesaplayan bir
tetikleyici ve herkese açık, salt okunur `leaderboard(p_period, p_visitor, p_limit)` fonksiyonunu ekler; mevcut
maçların puanlarını da aynı kurallarla yeniden hesaplar. Tekrar çalıştırmak zararsızdır.

**Hile hakkında:** Maç değerleri (öldürme, inci, hasar…) oyuncunun tarayıcısından gelir; kararlı biri sahte değer
gönderebilir. Bunu zorlaştırmak için sunucu, gönderilen puanı **yok sayıp yeniden hesaplar** ve 2:30'luk bir maçta
imkânsız değerleri (40'tan fazla öldürme / inci / ölüm, 250.000'den fazla hasar) kırpıp o maçı **sıralama dışı**
bırakır. Yine de şüpheli bir oyuncu görürsen yönetim panelinden (`admin.html` → Oyuncular) o oyuncunun maçlarını
silebilirsin; silinen maçlar sıralamadan da düşer.

## Gizli hile kodları

Oyunun sahibi, istediği oyunculara **gizli kodlar** verebilir. Kod, o oyuncunun canlısını güçlendirir.
- **Nasıl girilir?** Ana menüde **DERİN ARENA logosuna 3 saniye içinde 5 kez** dokun / tıkla → "Gizli Kod" kutusu açılır.
  Kodu yaz (büyük/küçük harf, tire veya boşluk fark etmez) → **Uygula**. Kutuda açık hileler listelenir;
  **Hileleri Kapat** hepsini kapatır. Kodlar o tarayıcıda hatırlanır (`localStorage` → `derinArena.boost`).
- **Etkiler:** can, verilen hasar, süper dolum hızı ve hareket hızı çarpanları (en fazla can ×2, hasar ×1,5,
  süper ×2, hız ×1,1). Birden fazla kod açıksa her özellik için en yüksek değer geçerlidir (çarpılmaz).
- **Her yerde çalışır:** tek oyunculuda ve çok oyunculuda. Diğer oyunculara hiçbir uyarı gösterilmez; lobide de
  görünmez. Hileyi açan kişinin can barında yalnızca küçük bir ⚡ işareti olur. Botlar hiç güçlenmez.
- **Kodlar nerede?** `js/cheats.js` içindeki `CODES` listesinde, kodun kendisi değil yalnızca **SHA-256 özeti**
  olarak (kod büyük harfe çevrilip boşluk/tireler atıldıktan sonra). Yeni kod eklemek için özeti hesaplayıp
  etkileriyle birlikte listeye ekle; bir kodu iptal etmek için satırını sil. Kodları depoya açık metin olarak yazma.
- **İstatistik:** hile açıkken oynanan maçlar `matches.boosted = true` olarak kaydedilir ve yönetim panelinde
  (Maçlar tablosu ve oyuncu ayrıntısı) **"hileli"** etiketiyle görünür; CSV'de "Hileli" sütunu vardır.
  Liderlik tablosunda bu maçlar da **sayılır** (imkânsız değer kırpmaları yine geçerlidir).
  Kurulum: Supabase SQL Editor'de bir kez `supabase/cheats.sql` çalıştır.
- **Not:** Hile tamamen tarayıcıda çalışır; teknik bilgisi olan biri kodları bilmeden de çarpanları açabilir.
  Bu, arkadaşlar arası eğlence içindir, güvenlik önlemi değildir.

## Notlar

- Ana menü ve karakter seçimi ekranının arkasında botların oynadığı canlı bir demo maç döner. İşletim
  sisteminizde "animasyonları azalt" ayarı açıksa demo ve portre animasyonları kapatılır.
- Son seçtiğiniz karakter tarayıcıda hatırlanır.

## Geliştirme ve yayınlama (test → canlı)

İki site vardır; ikisi de bu depodan gelir ama birbirinden bağımsızdır:

| | Canlı | Test |
|---|---|---|
| Adres | https://1453burak.github.io/derin-arena/ | https://1453burak.github.io/derin-arena-test/ |
| Git dalı | `main` | `dev` |
| GitHub deposu (remote) | `origin` → `1453burak/derin-arena` | `test` → `1453burak/derin-arena-test` |

Çok oyunculu odalar siteye göre ayrılır (`js/net.js` → `SITE_CHANNEL`): test sitesinde kurulan oda
canlı sitede bulunamaz, tersi de geçerlidir.

**Günlük akış**
```bash
git checkout dev                 # geliştirme hep dev dalında
# ... değişiklik yap, index.html'e çift tıklayıp dene ...
git commit -am "Açıklama"
git push test dev:main           # test sitesine gönder (1-2 dk içinde yayında)
```

**Canlıya alma** (test sitesinde beğendiysen)
```bash
git checkout main
git merge dev
git push origin main             # canlı site 1-2 dk içinde güncellenir
git checkout dev
```

**Geri alma** (canlıdaki son sürümde sorun çıkarsa)
```bash
git checkout main
git revert --no-edit HEAD        # son değişikliği geri alan yeni bir commit
git push origin main
```

**Notlar**
- Canlıya alma sırasında süren maçlar etkilenmez; sayfayı yeni açan/yenileyen oyuncular yeni sürümü alır.
- Ağ mesajlarını veya snapshot formatını değiştiren her sürümde `js/net.js` içindeki `PROTOCOL_VERSION`
  bir artırılmalıdır. Böylece eski sürümdeki biri yeni sürümle kurulan odaya katılmaya çalışırsa
  "sayfayı yenile" uyarısı alır.
- GitHub Pages dosyaları ~10 dk önbellekte tutabilir; değişikliği hemen görmek için sayfayı yenile.

## Yönetim paneli

Site sahibi için istatistik paneli: **`/admin.html`** (canlıda `https://1453burak.github.io/derin-arena/admin.html`).
Oyunda bu sayfaya bağlantı yoktur ve arama motorlarına kapalıdır (`noindex`). Sadece **canlı siteden**
toplanan veriler görünür (test sitesi ve yerel kopya veri göndermez).

**Kurulum (bir kez):** Supabase'de `supabase/schema.sql` çalıştırılmış ve `js/analytics-config.js` doldurulmuş olmalı.
Ardından Supabase panelinde *Authentication > Users > Add user* ile kendine e-posta + şifreli bir kullanıcı aç
(“Auto confirm” işaretli) ve SQL Editor'de şunu çalıştır:
`insert into public.admins (email) values ('senin@epostan.com');`
Panelde bu e-posta ve şifreyle giriş yapılır. Admins tablosunda olmayan hesaplar hiçbir veri göremez.

**Neler var?**
- **Özet:** tekil oyuncu, ziyaret, toplam oynama süresi, maç sayısı, ortalama maç süresi, galibiyet oranı;
  günlük grafik, en çok oynanan karakterler, mod ve cihaz dağılımı.
- **Oyuncular:** oyuncu başına süre, ziyaret, maç, G/M/B, toplam/ortalama/en yüksek puan, öldürme/ölüm,
  favori karakter, ilk/son görülme. Oyuncuya dokununca tüm maçları açılır.
  Puan = öldürme×100 + inci×50 + hasar/100 − ölüm×25 + (galibiyet 300 / beraberlik 100).
- **Maçlar** ve **Ziyaretler:** ayrıntılı tablolar (sıralanabilir, CSV indirilebilir).
- **Tarih filtresi:** Bugün / Son 7 gün / Son 30 gün / Tümü veya özel başlangıç–bitiş; takma ada göre arama.
- **Veri temizliği:** seçili aralığı, tek bir oyuncuyu, işaretlenen satırları veya tüm verileri silme
  (her silme işlemi onay ister, geri alınamaz).
- IP adresi kaydedilmez; oyuncular tarayıcıda üretilen rastgele bir kimlikle ayırt edilir
  (aynı kişi farklı cihaz/tarayıcıdan girerse ayrı oyuncu sayılır).
