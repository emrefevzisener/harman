# Harman

Günlük dünya listeleri, internet radyosu, ücretsiz tam şarkılar, sesli kitaplar, YouTube ve Spotify tek uygulamada.
Android, iPhone, Windows ve Mac'e aynı adresten kurulur.

## Yayına alma

1. Bu klasördeki her şeyi (gizli `.github` klasörü dahil) depoya yükle.
2. **Settings → Pages → Branch: main → Save**
3. **Actions** sekmesinde "Günlük listeler" görevini aç. Çalışmıyorsa **Run workflow** de.
4. Adres: `https://KULLANICI-ADIN.github.io/harman/`

Görev her gün 06:23 ve 17:23'te 32 ülkenin listesini indirir, denetler (eksik, eski ya da bozuk liste yayımlanmaz) ve `veri` dalına yazar. Denetim sonucu o daldaki `durum.json` dosyasındadır. GitHub, uzun süre hareketsiz kalan depolarda zamanlanmış görevleri durdurabilir; o zaman Actions sekmesinden yeniden aç.
Görev hiç çalışmazsa uygulama yedek olarak iTunes satış listesini ve YouTube/Spotify'ın kendi listelerini gösterir.

## Bir şarkıya basınca ne olur?

1. Spotify Premium bağlıysa şarkı orada tam çalar.
2. Değilse videosu ülkenin YouTube ilk 100 listesinde aranır (YouTube anahtarı girildiyse tüm YouTube'da).
3. Bulunamazsa 30 saniyelik önizleme çalar ve YouTube bağlantısı verilir.

## Çalma listesi hazırlama

1. **İlk 50** bölümünde **Çalma listesi hazırla**'ya bas.
2. Şarkılara dokunup seç. Dünya, Türkiye ve diğer ülkeler arasında gezebilirsin, seçilenler kalır.
3. **Listeye ekle**'ye bas, ad ver ya da var olan bir listeni seç.

Listeni **Kitaplık**'ta çalar, karıştırır ve sıralarsın. Tek şarkı eklemek için yanındaki artı yeter.

## YouTube Music'i bağlama

Kurulum adımları uygulamada: **Ayarlar → YouTube Music → İlk kurulum**. Çıkan Client ID'yi `ayar.js` dosyasına yazarsan her cihazda yalnızca **Bağla** düğmesine basarsın.
Google izni 1 saat geçerlidir; süresi dolunca **Yenile** yeter. Bir çalma listesini göndermek şarkı başına kota harcar, günde yaklaşık 190 şarkı gönderilebilir.

## Ekran kapalıyken

- Çalar: radyo, Audius şarkıları, sesli kitaplar, kendi dosyaların, bağlı Spotify Premium (telefondaki Spotify uygulaması üzerinden).
- Durur: uygulama içindeki YouTube. Premium üyeleri Ayarlar'dan "Telefonda YouTube Music'te aç"ı seçebilir.

## Dosyalar

- `util.js` küçük araçlar, `sources.js` müzik kaynakları, `spotify.js` Spotify Premium, `youtube.js` YouTube Music bağlantısı, `ayar.js` Client ID'ler, `player.js` oynatıcı, `app.js` ekranlar
- `.github/gunluk.mjs` günlük liste görevi, `sw.js` çevrimdışı açılış
- Bilgisayarda deneme: `python -m http.server 8080`, sonra `http://localhost:8080`
- Yazı tipi: Onest (SIL Open Font License 1.1) · Parçalı radyo yayınları: hls.js (Apache 2.0)
