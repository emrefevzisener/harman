# Harman

YouTube, Spotify, SoundCloud, internet radyosu, sesli kitap ve kendi ses dosyaların için ortak kitaplık.
Android, iPhone, Windows ve Mac'te aynı kod çalışır; mağaza gerekmez.

## Yayına alma (bir kez, bilgisayardan)

1. ZIP'i aç.
2. github.com'da `harman` adında **Public** bir depo oluştur.
3. **Add file → Upload files** ile klasörün *içindeki* tüm dosyaları sürükle, **Commit changes** de.
4. **Settings → Pages → Branch: main → Save**.
5. Birkaç dakika sonra adresin hazır: `https://KULLANICI-ADIN.github.io/harman/`

Kitaplığın depoya gitmez, her cihazın kendisinde kalır.

## Cihazlara kurma

| Cihaz | Yol |
|---|---|
| Android | Chrome'da aç → menü → **Uygulamayı yükle** |
| iPhone / iPad | Safari'de aç → Paylaş → **Ana Ekrana Ekle** |
| Windows | Edge veya Chrome'da aç → adres çubuğundaki **Yükle** |
| Mac | Safari: Dosya → **Dock'a Ekle**, ya da Chrome'da **Yükle** |

Android'de kurduktan sonra YouTube veya Spotify'da **Paylaş → Harman** diyerek doğrudan ekleyebilirsin.

## Bilgisayarda deneme

`index.html` dosyasına çift tıklamak YouTube için yetmez (Hata 153). Klasörde yerel sunucu aç:

    python -m http.server 8080

Sonra `http://localhost:8080` adresine git.

## Sınırlar

- YouTube ve Spotify resmî oynatıcılarıyla çalar; reklam ve hesap kuralları geçerlidir.
- Spotify'da tam parça için aynı tarayıcıda Spotify'a giriş gerekir. Safari'nin çerez koruması girişi gizleyip yalnızca önizleme çaldırabilir; o zaman "Kaynağında aç" düğmesini kullan.
- Bazı YouTube videolarının sahipleri başka sitede oynatmayı kapatır.
- YouTube, telefonda ekran kapanınca durabilir. Radyo, sesli kitap ve kendi dosyaların için bu sınır yoktur.

## Dosyalar

- `index.html` ekranlar, `style.css` görünüm, `app.js` bütün işleyiş (8 bölüm, açıklamalı)
- `sw.js` çevrimdışı açılış, `manifest.webmanifest` kurulum bilgisi
- Yazı tipi: Onest (SIL Open Font License 1.1)
