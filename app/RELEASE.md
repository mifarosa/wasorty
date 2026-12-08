# Wasorty'yi TestFlight'a (ve sonra App Store'a) yüklemek

Bu adımlar iPhone için. Derleme ve gönderme Expo'nun bulutunda (EAS) yapılır, Mac gerekmez.

## Bir kerelik hazırlık

1. **Apple Developer hesabı** (yıllık 99$) açık olsun: developer.apple.com.
2. **App Store Connect'te uygulama kaydı:** appstoreconnect.apple.com → My Apps → **+** → New App.
   Platform iOS, ad **Wasorty**, ana dil English, Bundle ID **com.mifarosa.wasorty**, SKU `wasorty`.
   (Bundle ID listede yoksa developer.apple.com → Certificates, Identifiers & Profiles →
   Identifiers → + ile ekle; EAS ilk derlemede kendisi de oluşturabilir.)
3. Kayıt açılınca **App Information → Apple ID** (sayı) alanını not et; `eas submit` sorarsa o.
4. Bilgisayarda: `cd app && npm install` ve `npx eas-cli login` (expo.dev hesabın).

## Derleme ve yükleme

```bash
cd app
npx eas-cli build -p ios --profile production   # Apple ID'nle giriş ister; sertifikaları EAS yönetir
npx eas-cli submit -p ios --latest              # App Store Connect'e yükler
```

Yüklemeden sonra App Store Connect işlemeyi bitirmek için 10–30 dakika alır (e-posta gelir).

## TestFlight ile kendi iPhone'unda dene (Apple incelemesi yok)

1. App Store Connect → uygulama → **TestFlight** → **Internal Testing** → grup oluştur
   (ör. "Ben") → kendi Apple ID'ni ekle.
2. iPhone'a App Store'dan **TestFlight**'ı kur, aynı Apple ID ile aç → Wasorty'yi **Install**.
   Geliştirici Modu ya da cihaz kaydı gerekmez. Her yeni derleme TestFlight'ta güncelleme olarak çıkar.

## App Store'a yayın (sonra)

Apple incelemesi ister. Şimdiki iskelet "yeterli işlev yok" gerekçesiyle reddedilir; oyun
ekranları, Google girişi ve gizlilik politikası hazır olunca:

- Gizlilik politikası adresi (ör. `https://mifarosa.com/wasorty/privacy.html`)
- App Privacy formu (hesap/Firebase, ileride reklam verileri)
- Ekran görüntüleri, açıklama, yaş derecesi, inceleme notu

## Build almadan güncelleme (EAS Update)

Uygulama `expo-updates` ile açılışta yeni JavaScript'i arar. Ekran, oyun kuralı, metin, renk gibi
JS değişiklikleri build hakkı harcamadan telefonlara gider:

```bash
cd app
npx eas-cli update --branch production --message "Ne değişti"
```

Telefon yeni sürümü açılışta indirir, bir sonraki açılışta uygular. Hatalı çıkarsa eski güncellemeyi
tekrar yayınlayarak geri alırsın (`npx eas-cli update:republish`).

**Yeni build gerekir:** yeni native paket (reklam, giriş gibi), `app.json`'daki native ayarlar
(izinler, simge, AdMob kimliği), Expo SDK yükseltmesi.

**Kural:** böyle bir değişiklik yapıldığında `app/app.json` içindeki `runtimeVersion`'ı artır
(`1.1.0` → `1.2.0`). Güncelleme yalnızca kendi `runtimeVersion`'ına sahip build'lere gider; eski
build, kendinde olmayan native kodu isteyen bir JS'i almasın diye.

Her build bir kanala bağlıdır (`eas.json` → `channel`); `production` profilinin kanalı
`production`'dır, güncellemeyi `--branch production` ile ona gönderirsin.

## Giriş (Apple ve Google)

Hesap ve günlük liderlik tablosu Firebase'te (`suloop-8ee05`, sitedekiyle aynı proje); Google ile
girince sitedeki hesapla aynı hesap olur.

- **Apple:** hazır. Apple Developer'da `com.mifarosa.wasorty` için _Sign in with Apple_ açık olmalı
  ve Firebase konsolunda _Authentication → Sign-in method → Apple_ etkin olmalı.
- **Google:** hazır. İki istemci kimliği `app/src/cloud/authConfig.js`'te, `REVERSED_CLIENT_ID` ise
  `app.json` → `plugins` içinde (`@react-native-google-signin/google-signin` → `iosUrlScheme`).
  Üçü aynı iOS kimliğinden türer; bir test bunların tutarlılığını kontrol eder. Kimlikler
  değişirse üçünü birlikte değiştir (native bir değişikliktir, `runtimeVersion` artar).
- Bağlantı yoksa oyun oynanır; hesap ve senkron hata gösterir, sonra yeniden dener.

## Build ve TestFlight'a gönderme, tek komutla

`eas.json` içinde `submit.production.ios.ascAppId` (App Store Connect'teki uygulamanın Apple ID'si,
TestFlight çökme raporlarında `itemID` olarak geçen sayı) yazılı, bu yüzden gönderirken bir şey
sormaz. Build bitince kendiliğinden TestFlight'a yüklensin:

```bash
cd app
npx eas-cli build -p ios --profile production --auto-submit
```

Ayrı ayrı yapmak istersen: `npx eas-cli build -p ios --profile production`, sonra
`npx eas-cli submit -p ios --latest`. Yüklemeden sonra App Store Connect işlemeyi bitirir
(10–30 dakika, e-posta gelir); sonra TestFlight'ta yeni sürümü kurarsın.

Şifreleme (export compliance) sorusu çıkmaz: `app.json` → `ITSAppUsesNonExemptEncryption` `false`.

## Build'i GitHub'da almak (EAS bulut kotasını harcamaz)

`.github/workflows/ios-build.yml`, iOS build'ini GitHub'ın macOS makinesinde `eas build --local` ile
alır. İmza sertifikaları ve provisioning profile EAS'ta durur (ayrı `.p12` ya da `.mobileprovision`
gerekmez); build'in kendisi GitHub'da çalıştığı için EAS'ın aylık build hakkından düşmez. Depo herkese
açık olduğu için macOS dakikaları ücretsizdir. Bir build 30–60 dakika sürer.

Bir kerelik kurulum:

1. **Expo erişim anahtarı:** expo.dev → hesabın → _Access tokens_ → _Create token_. Anahtarı kopyala.
2. **GitHub gizli değişkeni:** depo → _Settings → Secrets and variables → Actions → New repository
   secret_; adı `EXPO_TOKEN`, değeri o anahtar. (Anahtarı kimseye gönderme, koda yazma.)
3. **TestFlight'a otomatik yükleme için** (istersen): App Store Connect API anahtarını EAS'a bir kez
   tanıt: `npx eas-cli credentials -p ios` → _App Store Connect: Manage your API Key_. Bunu yapmadan
   build alınır, yükleme elle yapılır.

Çalıştırma: GitHub → _Actions → iOS build → Run workflow_ (isteğe bağlı _submit_ kutusu: build
bitince TestFlight'a yükler). Build edilen `.ipa` bir gün boyunca iş akışının sonunda indirilebilir;
elle yüklemek için: `npx eas-cli submit -p ios --path wasorty.ipa`.

Sınırlar: bu yol **production** build içindir (TestFlight'a gider). Telefona doğrudan kurulan
**development build**'in kurulum linkini yalnızca EAS bulutu verir, onu GitHub'da alamazsın.

## Ses ve müzik

- Sesler `app/assets/sounds` altında; hiçbiri hazır örnek değil, `node scripts/makeSounds.mjs` ile
  sentezlenir (müzik için `ffmpeg` gerekir; çıktı repoda durur, yeniden üretmek şart değil).
- Paket `expo-audio` (native): yeni build gerekir, `runtimeVersion` `1.3.0`. `expo-asset` ve
  `expo-constants` onunla birlikte Expo'nun SDK 58 tablosundaki sürüme sabitlendi
  (`tests/nativeVersions.test.js` kontrol eder).
- Ayarlarda _Ses efektleri_ ve _Müzik_ ayrı anahtarlar; telefon sessizdeyse ses çıkmaz, oyuncunun
  kendi müziğiyle birlikte çalar (`mixWithOthers`). Uygulama arka plana geçince müzik durur.
- Build'de ses paketi yoksa (eski bir development build) oyun sessiz çalışır, hata vermez.

## Android

- **Deneme için APK:** GitHub → Actions → _Android build_ → Run workflow → `preview`. İş bitince
  sayfanın altındaki _Artifacts_ bölümünden `wasorty-android-preview` zip'ini indir, içindeki
  `wasorty.apk`'yi telefona kur (telefonda "bilinmeyen kaynaklardan yükleme" izni gerekir).
  Play hesabı gerekmez.
- **Anahtar (bir kerelik):** `cd app && npx eas-cli credentials -p android` → _Android_ →
  _production_ (ya da _preview_) → _Keystore_ → _Set up a new keystore_. Anahtarı EAS saklar;
  workflow `EXPO_TOKEN` ile onu alır. Aynı anahtar APK'yi sonradan güncellerken de kullanılır
  (imza aynı kalır, uygulamayı silmene gerek olmaz).
- **Google Play için:** profili `production` seç, çıkan `wasorty.aab`'yi Play Console'a elle yükle.
- Google ile giriş Android'de için `google-services.json` ve SHA-1 gerektirir (henüz yapılmadı);
  uygulama giriş yapmadan oynanır. AdMob'da Android kimliği hâlâ Google'ın test kimliği.

## App Store'a gönderme

- `app/src/adsConfig.js` → `ADS_LIVE = true`: gerçek reklam. Kendi hesabınla **gerçek reklamlara asla
  dokunma**; denemek için `false` yapıp ayrı bir build al.
- Gizlilik politikası: `public/privacy.html` → https://mifarosa.com/wasorty/privacy.html
  (App Store Connect'te _Privacy Policy URL_ olarak bunu gir; Türkçe ve İngilizce aynı sayfada).
- Sıra: PR merge → Actions → _iOS build_ → `submit` işaretli → App Store Connect'te build'i seç →
  incelemeye gönder.

## Açılış ekranı ve akıcılık (sürüm 1.0.1)

- **Açılış ekranı:** Expo şablonunun gri yer tutucu görseli (ızgara ve halkalar) yerine uygulamanın
  simgesi çıkar; arka plan açık modda `#d6deef`, koyu modda `#0b0e1d` (oyunun kendi açılış
  animasyonunun rengi, geçişte parlama olmasın). Paket `expo-splash-screen` (SDK 58 tablosundaki
  `58.0.11`, tam sürüm sabit) ve `app.json` → `plugins` içindeki ayar. Görsel `assets/splash-icon.png`
  (kenarlarında boşluk var: Android 12'de yuvarlak maske kırpmasın). Native bir değişiklik:
  `runtimeVersion` `1.4.0`, yeni build gerekir.
- **Kasma (hedef: Redmi 9C gibi düşük seviye Android'lerde de akıcı):** Cihazda deneyemediğim için
  ölçerek ve her adımda geri dönüş yolu bırakarak yaptım.
  - Tahta her karede bütün tüpleri JavaScript'ten baştan çiziyordu (karede 456 Skia çağrısı). Artık
    durağan tüpler bir kez çizilip hazır resim olarak kullanılıyor (duran tahtada 90, sıvı dökerken
    ~130 çağrı). Android'de bu resimler ayrıca GPU dokusuna çevriliyor (`textures`, piksel
    hizasında 1:1, bulanık olmasın); doku yapılamazsa resme düşer. iPhone'da resim yolu yeterli,
    çizim değişmedi.
  - Her şekil için yeni Skia boyası yaratılmıyor, aynı renk ve kalınlık için boya yeniden kullanılıyor.
  - Android'de çizim yüzeyini **opak** yapmayı denedim (`OPAQUE_BOARD`, `app/src/NativeBoard.js`):
    Android onu kendi yüzeyinde (SurfaceView) gösteriyor, en ucuz yol bu. Redmi 9C'de **tahtanın
    üstündeki başlığı gizledi** ve tahta ekrandan ayrı bir kutu gibi göründü, o yüzden kapalı
    (`false`); tahta her zamanki saydam yüzey. sRGB renk uzayı ve ilk karede ısınma
    (`androidWarmup`) Android'de açık. iPhone aynı kaldı (P3, saydam).
  - **Kare hızı kendiliğinden ayarlanıyor** (`src/scene/tubeScene.js`): sıvı dökülürken bir kare
    ortalama 9 ms'den uzun sürerse yaklaşık 30 kare/sn'e iner (dokunuşlara ve React'e zaman kalır),
    5 ms'nin altına inince 60'a döner. Yavaş telefon kendini ayarlıyor, hızlısı etkilenmiyor.
  - **Seviye açılışı:** Çözülebilir dağıtımı aramak en ağır seviyelerde (400, 319, 318, 75)
    bilgisayarda bile 40-107 ms sürüyordu, yavaş telefonda saniyeler. Hangi dağıtımın çözülebilir
    olduğu önceden bulunup `src/game/dealTable.js`'e yazıldı (`npm run bake`); toplam 1694 ms → 10 ms.
    Bir test, tablonun seviyelerle birebir aynı bulmacayı verdiğini 400 seviyede doğrular.
  - Ses: Android'de efekt başına tek oynatıcı (her biri bellek yer), sık kullanılanlar açılıştan
    3,5 sn sonra boştayken tek tek hazırlanıyor, ilk dökmede takılma olmasın.
  - Konfeti Android'de daha seyrek (her 3 parçadan biri).
  - Sadece JavaScript tarafı; web sürümünün çizimi aynı kaldı.

## Yeni seviye sırası ve "Benzeri" (1.0.1)

- **Sıra:** 452 seviye, 33 bölüm. Her kural üç turda döner (Tur 1 giriş, Tur 2 orta, Tur 3 zor),
  her bölümden sonra önceki kurallarla karmalar, sonra Büyük karma (kolaydan zora), en sonda her
  bölümün büyüğü. Ayrıntı `src/game/levels.js` ve README'de. Bulmacalar eski katalogdan, aynı
  tohumlarla geliyor; yeni olanlar 74 karma ve 8 Gizli Renk büyüğü, Dev'in 30'u çıktı.
- **Geri alma:** Başlangıç ve Tur 1 sınırsız, Tur 2'de 5, Tur 3 ve Büyük karmada 4, Büyüklerde 6.
- **Benzeri:** Bir bölüm bitince sonunda "Benzeri" kutusu çıkar; bölümün rastgele bir seviyesinin
  ayarlarıyla yeni bir bulmaca. İlerleme ve yıldız kaydetmez; kazanınca "Bir tane daha".
  En az hamle telefonda küçük bütçeyle hesaplanır (en kötü ~80 ms bilgisayarda).
- **İlerleme taşıma:** Cihazda `suloop:progress:v1` → `v2`, hesapta `progress` → `progress2` bir
  kerelik taşınır. Yıldızlar bulmacayla birlikte yeni yerine gider; oyuncu, çözdüğü bulmacaların
  boşluksuz ulaştığı yere kadar ilerlemiş sayılır.
- **Firestore kuralları:** `progress2` için yeni kural var (`solved <= 452`). Merge'den önce ya da
  hemen sonra Firebase konsolunda yayınlanmalı, yoksa web'de hesaba kaydetme hata verir. Eski
  `progress` kuralı değişmedi; Apple'ın incelediği 1.0 etkilenmez.
- **Tablolar:** `npm run bake` dağıtım ve en az hamle tablolarını yeni sıraya göre üretir.
