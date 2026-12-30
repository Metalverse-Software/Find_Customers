# Müşteri Bulucu

Kriter tabanlı potansiyel müşteri bulma uygulaması. Sektör, il, ilçe ve anahtar kelimeyle firmaları bulur, kaynaklarını gösterir, puanlar ve dışa aktarır. Arayüz Türkçedir. Arama Türkçe karakterlere duyarsızdır: "sisli" yazınca "Şişli" de bulunur.

> **Durum:** Faz 1–5 tamamlandı: altyapı, arama kriterleri ve kayıtlı aramalar, arka planda çalışan arama işleri, tekilleştirilmiş Potansiyel Müşteriler tablosu, puanlama, etiket ve listeler, Google Places ve firma web sitelerini okuma. Şu an yalnızca **DEMO kaynak** (örnek veri) bağlı; gerçek kaynaklar Faz 5'te eklenecek. Uygulama hiçbir yerde örnek veya uydurma veri göstermez.

## Faz 1'de neler var

- E-posta ve şifreyle kayıt, giriş, çıkış ve şifre sıfırlama
- Çalışma alanları: her ekibin verisi diğerlerinden tamamen ayrı tutulur. Bir kullanıcı birden fazla alana üye olabilir.
- Roller: **Sahip**, **Yönetici**, **Araştırmacı**, **İzleyici**. Menü ve sayfalar role göre açılır. Yetkisiz bir adres açılırsa 403 sayfası gösterilir.
- Davet bağlantısıyla ekibe katılma (7 gün geçerli). Resend ayarlı değilse bağlantı ekranda gösterilir.
- İşlem kayıtları: rol değişikliği, davet, üye çıkarma gibi işlemler kaydedilir.
- PostgreSQL'de Türkçe arama fonksiyonu `tr_normalize()`, uygulamadaki `trSearchKey()` ile birebir aynı sonucu verir.

## Faz 2'de neler var

- **Müşteri Bul**: 7 adımlı kriter sihirbazı. Sektör (alfabetik liste ve serbest metin), il/ilçe seçimi ve hariç tutma (81 il, 973 ilçe; "sisli" yazınca Şişli bulunur), çalışan sayısı, şirket türü, B2B/B2C, anahtar kelimeler (herhangi biri / hepsi / hariç), firma adı filtreleri, web sitesi ve iletişim bilgisi şartları, veri kaynağı seçimi.
- Canlı Türkçe özet ve kontroller: çelişkili veya eksik kriterler kaydetmeyi engeller, kaynak sınırlamaları not olarak gösterilir.
- VE / VEYA eşleşme mantığı ("en az N kriter grubu").
- **Kayıtlı Aramalar**: kaydet, düzenle, kopyala, sil; Türkçe duyarsız adla arama. Aramayı çalıştırma Faz 3'te etkinleşecek.

## Faz 3'te neler var

- **Arama işleri**: Kayıtlı bir aramayı "Çalıştır" ya da sihirbazda "Kaydet ve aramayı başlat" ile başlatırsınız. Arama arka plan işçisinde çalışır (pg-boss kuyruğu, aynı PostgreSQL).
- Durumlar: Sırada, Çalışıyor, Tamamlandı, Uyarılarla tamamlandı, Başarısız, İptal edildi. Çalışan arama durdurulabilir; o ana kadarki sonuçlar korunur.
- Geçici kaynak hatalarında artan bekleme süresiyle en fazla 3 deneme; kalıcı hatada yeniden denenmez. Bir kaynak çökse de diğerlerinin sonuçları kaybolmaz.
- Her kayıt, geldiği kaynak, kaynak adresi, toplanma zamanı ve alan bazında güven derecesiyle saklanır. Kriterlere göre "Uygun" ya da gerekçesiyle "Elendi" olarak işaretlenir.
- Çalışma alanı başına aynı anda en fazla 2, günde en fazla 50 arama (ayarlanabilir).
- **Veri Kaynakları** ekranı: durum, desteklenen alanlar, sınırlar, maliyet, kullanım koşulları, bağlantı testi, kaynağı açma/kapama.
- **DEMO kaynak**: Uygulamayı denemek için örnek firma üretir. Adları "Örnek …" ile başlar, adresler `.example` alan adını, telefonlar `+90 000` önekini kullanır ve her ekranda **DEMO** etiketiyle gösterilir. Gerçek değildir.

## Faz 4'te neler var

- Arama bitince uygun kayıtlar **tekilleştirilip** firmalara aktarılır (aynı alan adı ya da aynı ad + il). Çakışan bilgiler işaretlenir, üzerine yazılmaz.
- **Potansiyel Müşteriler** tablosu: Firma, İl, İlçe, Adres, Web sitesi, Telefon, E-posta 1/2/3, Puan, Veri durumu, Durum, Son kontrol. Türkçe aksansız arama; il, sektör, durum, puan bandı, DEMO/gerçek, etiket ve liste filtreleri; sıralama; 50'lik sayfalar.
- Toplu işlemler: durum değiştirme, etiketleme, listeye ekleme, hariç tutma (sayfadaki ya da filtreye uyan tüm firmalar).
- **Firma sayfası**: her alanın kaynağı ve güven derecesi, puan açıklaması, kaynak kayıtları, durum geçmişi, notlar, etiketler, listeler, olası tekrar kayıtlar.
- **Listeler** ve etiket yönetimi; **Ayarlar**'da puanlama ağırlıkları ve bantları (kaydedince puanlar yeniden hesaplanır).
- Panel artık gerçek sayıları gösterir.

## Faz 5'te neler var

- **Google Places (New)** bağdaştırıcısı: sektör × il/ilçe Türkçe metin sorguları, sayfalama, il/ilçe eşleme, istek ve tahmini maliyet takibi, aylık istek sınırı, bağlantı testi.
- **Firma web sitelerini okuma**: robots.txt'e uyar, site başına en fazla 3 sayfa, özel ağ adreslerine gitmez; firmanın kendi alan adındaki kurumsal e-postaları (info@, satis@ …) ve telefonları alır.
- **Google şartlarına uygun saklama** (varsayılan): Google yalnızca firmaları bulmak ve süzmek için kullanılır, yalnızca `place_id` saklanır; kaydedilen bilgiler firmanın kendi sitesinden gelir. Ayrıntı: [docs/PROVIDERS.md](docs/PROVIDERS.md).
- Anahtar yokken **örnek mod**: açıkça DEMO işaretli örnek Google yanıtları ve örnek siteler.

## Fırsat puanı

Arama sihirbazındaki **Fırsat kriterleri** adımı (aktif işletme, bağımsız işletme, sitesi yok, mobil uyumsuz site, form/fiyat/WhatsApp yok, güvenli bağlantı yok, yavaş ya da eski site …) her firmaya 0–100 fırsat puanı ve nedenini yazar. Potansiyel Müşteriler varsayılan olarak bu puana göre sıralanır; kriterlere göre süzülebilir ve dışa aktarılır. Kurallar: `docs/PROVIDERS.md`.

## Faz 6'da neler var

- **Dışa aktarma** (`/disa-aktarimlar`): Potansiyel Müşteriler tablosundaki filtreler veya bir liste CSV (UTF-8 BOM, `;`, Excel'de Türkçe karakterlerle açılır) ya da XLSX olarak indirilir. Hariç tutulan ve engellenen firmalar hiçbir zaman dosyaya girmez; örnek (DEMO) kayıtlar yalnızca istenirse ve işaretli olarak eklenir. Formül enjeksiyonuna karşı hücreler korunur. Her indirme kaydedilir (kim, ne zaman, kaç firma, hangi filtre). İndirmeden önce KVKK/İYS onay kutusu zorunludur.
- **CSV listeleri** (`/csv-listeleri`): kendi firma listelerinizi yükleyin. Ayırıcı ve kodlama (UTF-8 veya Türkçe Windows) otomatik bulunur, sütunlar Türkçe başlıklardan otomatik eşlenir ve elle düzeltilebilir. Aramada "CSV içe aktarma" kaynağı listeyi kriterlere göre süzer; "Firma web siteleri" kaynağı listedeki sitelerden kurumsal iletişim bilgisini okur. Yalnızca kendi listelerinizde ararken sektör seçmek zorunlu değildir.
- **KVKK araçları** (`/kvkk`): engelleme listesi (alan adı, e-posta, telefon, firma adı + il), firma sayfasında "Veri silme / itiraz talebi" (firmayı ve kaynak kayıtlarını siler, tüm anahtarlarını engeller), engellenen kayıtların aramalarda saklanmaması.
- **Saklama süreleri**: elenen kayıtlar, arama günlükleri, CSV listeleri ve dışa aktarım kayıtları için gün sayısı; işçi her gece 03:30'da (İstanbul) süresi dolanları siler.
- **Aydınlatma metni şablonu** (`/gizlilik`, girişsiz açılır): `.env` içindeki `PRIVACY_*` değişkenleriyle doldurulur; yayından önce hukuki kontrol gerekir.

### Google Places anahtarını bağlama

1. [Google Cloud Console](https://console.cloud.google.com/)'da bir proje açın, faturalandırmayı etkinleştirin.
2. "APIs & Services › Library" bölümünden **Places API (New)** hizmetini etkinleştirin.
3. "Credentials › Create credentials › API key" ile anahtar oluşturun. Anahtarı **yalnızca Places API (New)** ile ve sunucunuzun IP adresiyle sınırlayın.
4. "Billing › Budgets & alerts" bölümünden aylık bütçe uyarısı kurun.
5. Anahtarı sohbete değil, sunucudaki `.env` dosyasına yazın: `GOOGLE_PLACES_API_KEY=...`, sonra `docker compose up -d` ile yeniden başlatın.
6. Veri Kaynakları › Google Places › "Bağlantıyı test et" (bu test ücretsiz kaleme girer).

## Gereksinimler

- Node.js 22+ ve pnpm 10 (`corepack enable`)
- PostgreSQL 16 (ICU destekli; resmî Docker imajı uygundur)
- Ya da yalnızca Docker Desktop

## Docker ile çalıştırma (en kolay yol)

```bash
cp .env.example .env
# .env içinde POSTGRES_PASSWORD ve BETTER_AUTH_SECRET değerlerini doldurun
#   BETTER_AUTH_SECRET üretmek için: openssl rand -base64 32
docker compose up -d --build
```

Uygulama http://localhost:3000 adresinde açılır. İlk kaydolan kişi kendi çalışma alanının Sahibi olur. `migrate` servisi her başlatmada bekleyen veritabanı değişikliklerini uygular ve kapanır. `worker` servisi arama işlerini çalıştırır; durumunu `docker compose ps` ile, günlüğünü `docker compose logs worker` ile görebilirsiniz.

## Geliştirme ortamı

```bash
pnpm install
cp .env.example .env          # DATABASE_URL ve BETTER_AUTH_SECRET doldurun
pnpm db:migrate               # tabloları ve Türkçe arama fonksiyonunu kurar
pnpm dev                      # http://localhost:3000
pnpm worker                   # ayrı bir terminalde: arama işlerini çalıştırır
```

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev` | Geliştirme sunucusu |
| `pnpm worker` | Arka plan işçisi (arama işleri) |
| `pnpm build` / `pnpm start` | Üretim derlemesi ve çalıştırma |
| `pnpm test` | Birim ve entegrasyon testleri (`.env.test` içindeki test veritabanını kullanır) |
| `pnpm typecheck` | TypeScript kontrolü |
| `pnpm lint` | ESLint |
| `pnpm db:generate` | Şema değişikliğinden yeni migration üretir |
| `pnpm db:migrate` | Migration'ları uygular |
| `pnpm auth:generate` | Better Auth tablolarını yeniden üretir |

Testler için ayrı bir veritabanı gerekir. `.env.test` dosyası oluşturun:

```bash
DATABASE_URL=postgres://lead:lead@localhost:5432/lead_test
BETTER_AUTH_SECRET=test-secret-en-az-32-karakter-uzunlugunda
APP_URL=http://localhost:3000
```

## Ortam değişkenleri

Tüm değişkenler `.env.example` içinde açıklamalarıyla listelidir. Gizli değerler (`BETTER_AUTH_SECRET`, `RESEND_API_KEY`, veritabanı şifresi) yalnızca `.env` dosyasında veya GitHub Secrets'ta tutulur, depoya eklenmez.

## Yayına alma

Hostinger VPS üzerinde Docker Compose, otomatik HTTPS (Caddy), gece yedeği ve sağlık kontrolüyle: adım adım rehber [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Her `main` değişikliği GitHub Actions'ta lint, tür denetimi, birim/entegrasyon testleri, derleme ve Playwright uçtan uca testlerinden geçer (`.github/workflows/ci.yml`). İsteğe bağlı otomatik yayın: `.github/workflows/deploy.yml`.

Uçtan uca testleri yerelde çalıştırmak için: `createdb lead_e2e`, `pnpm build`, `pnpm e2e`.

## Belgeler

- [Ürün gereksinimleri](docs/PRODUCT_REQUIREMENTS.md)
- [Mimari](docs/ARCHITECTURE.md)
- [Veri modeli](docs/DATA_MODEL.md)
- [Yayına alma (Hostinger VPS)](docs/DEPLOYMENT.md)
- [Veri kaynakları](docs/PROVIDERS.md)
- [Gizlilik ve KVKK](docs/PRIVACY_AND_COMPLIANCE.md)
- [Testler](docs/TESTING.md)
