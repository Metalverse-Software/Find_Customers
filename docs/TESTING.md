# Testler

## Komutlar

```bash
pnpm test        # tüm testler (birim + entegrasyon)
pnpm typecheck   # rota tiplerini üretir ve TypeScript kontrolü yapar
pnpm lint        # ESLint
pnpm build       # üretim derlemesi
```

Entegrasyon testleri `.env.test` içindeki `DATABASE_URL` ile gerçek bir PostgreSQL 16 veritabanına bağlanır, migration'ları uygular ve tabloları temizler. **Bu veritabanı yalnızca testlere ayrılmış olmalıdır.**

## Kapsam

| Dosya | Ne doğrular |
| --- | --- |
| `tests/unit/tr-normalize.test.ts` | İ/ı dönüşümleri, aksansız arama anahtarı, firma adı eklerinin temizlenmesi, Türkçe sıralama |
| `tests/unit/tr-format.test.ts` | "Faz 2'de / 3'te / 6'da" ekleri, tarih ve sayı biçimleri |
| `tests/unit/permissions.test.ts` | Her rolün izinleri, bilinmeyen rolün hiç izni olmaması, atanabilir roller |
| `tests/unit/workspace-rules.test.ts` | Son Sahip korunur, Yönetici Sahip atayamaz, kişi kendini çıkaramaz, açık yönlendirme engeli |
| `tests/unit/navigation.test.ts` | Menünün role göre filtrelenmesi |
| `tests/unit/search-criteria.test.ts` | İl/ilçe ve sektör verisi, kriter doğrulama kuralları, normalleştirme, Türkçe özet ve bulunma ekleri |
| `tests/unit/search-match.test.ts` | Filtre mantığı: konum, hariç tutma, VE/VEYA, bilinmeyen değerler, anahtar kelimeler, iletişim şartları |
| `tests/integration/search-profiles.test.ts` | Profil kaydetme/güncelleme, Türkçe duyarsız tekil ad, çalışma alanı izolasyonu, kopya adı, bozuk kayıt |
| `tests/unit/demo-provider.test.ts` | DEMO kaynak: tekrarlanabilir çıktı, gerçek olamayacak işaretler (Örnek, `.example`, `+90 000`), alan izi, benzetilmiş geçici hata |
| `tests/integration/search-runs.test.ts` | İş yürütücü: süzme ve sayaçlar, geçici/kalıcı hata, kaynaklardan birinin çökmesi, kapalı kaynak, iptal, yeniden çalıştırmada çoğalmama, sonuç sınırı, çalışma alanı izolasyonu |
| `tests/unit/lead-scoring.test.ts` | Puanlama: tam uyum 100, eksik bilgi puan kazandırmaz, tekrarlanabilirlik, güven derecesi etkisi, sıfır ağırlık, kural temizleme, bantlar |
| `tests/unit/lead-merge.test.ts` | Alan adı sadeleştirme, boş alan doldurma, telefon/e-posta tekrarsız birleştirme, çakışma işaretleme |
| `tests/unit/lead-filters.test.ts` | /musteriler sorgu parametrelerinin güvenli ayrıştırılması, kısa bağlantılar, veri bütünlüğü oranı |
| `tests/integration/lead-import.test.ts` | Aramadan firmaya aktarım: elenenlerin alınmaması, alan adı ve ad + il ile tekilleştirme, DEMO/gerçek ayrımı, hariç tutulan firmanın korunması, tekrar çalıştırma, çalışma alanı izolasyonu, kurallar değişince yeniden puanlama |
| `tests/integration/leads.test.ts` | Türkçe aksansız arama, filtreler ve sıralama, durum geçmişi, hariç tutulanların gizlenmesi, etiket ve liste tekilliği, başka çalışma alanına dokunulamaması, not silme yetkisi, olası tekrarlar, panel sayıları, kural sürümü |
| `tests/unit/website-reader.test.ts` | robots.txt kuralları, JSON-LD ad/adres, kurumsal e-posta süzme (kişisel adresler alınmaz), Türk telefon biçimi, iletişim bağlantıları, başka siteye yönlendirmeyi izlememe, SSRF koruması, örnek siteler |
| `tests/unit/google-places.test.ts` | Sorgu üretimi, adres bileşenlerinden il/ilçe, kayıt eşleme, istek başlıkları/alan maskesi/gövde, hata sınıflandırma, örnek mod sayfalaması, ids_only ve full saklama modları |
| `tests/integration/google-runs.test.ts` | Örnek modda uçtan uca arama: elenen kayıtlarda yalnızca place_id, uygun kayıtların site kaynaklı saklanması, saklanamayanların eklenmemesi, aylık istek sınırı |
| `tests/unit/exports-format.test.ts` | Formül enjeksiyonu koruması, CSV (BOM, `;`, CRLF, tırnaklama, ondalık virgül), XLSX paketinin içeriği |
| `tests/unit/csv-parse.test.ts` | UTF-8/Windows-1254 kodlama, ayırıcı bulma, tırnaklı alanlar, Türkçe başlık eşleme, satırdan firma (il kodu/adı, ilçe, telefon, kişisel e-postaların atılması) |
| `tests/unit/compliance.test.ts` | Engelleme anahtarları, firma eşleşmesi, saklama süresi sınırları |
| `tests/integration/compliance.test.ts` | CSV listesinin yüklenip aramada süzülmesi, web siteleri kaynağı, engellenen kaydın saklanmaması, engellemenin mevcut firmaya uygulanması, silme talebi, dışa aktarma (hariç tutulan/engellenen/örnek kayıtlar, kayıt tutma), saklama temizliği |
| `tests/integration/db.test.ts` | SQL `tr_normalize` = JS `trSearchKey`; çalışma alanı izolasyonu; tekil üyelik; cascade silme; bozuk davet kimliği |

## Elle yapılan uçtan uca kontrol

Faz 1 sonunda üretim derlemesi üzerinde, başsız Chrome ile şu akış denendi: kayıt → panel → kullanıcı davet etme (bağlantı ekranda) → davet bağlantısıyla yeni hesap → daveti kabul → Araştırmacı menüsü → `/kullanicilar` için 403 → çıkış → yanlış şifre mesajı → doğru şifreyle giriş. 390, 800 ve 1440 piksel genişlikte yatay taşma olmadığı kontrol edildi.

Faz 2–4'te her fazın sonunda aynı yöntemle (üretim derlemesi + gerçek işçi + başsız Chrome) şu akışlar denendi: kriter sihirbazı ve kayıtlı aramalar; aramayı başlatma, yeniden deneme, iptal; arama bitince firmaların aktarılması; Potansiyel Müşteriler tablosunda Türkçe arama, filtre, sayfa seçimi ve "filtreye uyan tümünü seç", toplu etiket ve listeye ekleme; firma sayfasında durum değiştirme, not ekleme, kaynak ipuçları; Ayarlar'da puanlama kurallarını kaydetme ve hatalı bant uyarısı; paneldeki gerçek sayılar. 390 ve 1440 piksel genişlikte sayfa düzeyinde yatay taşma olmadığı kontrol edildi.

Faz 6'da: CSV yükleme (sütun eşleme önizlemesi), yalnızca CSV kaynağıyla arama, Potansiyel Müşteriler'den "Dışa aktar", CSV ve XLSX indirme ve geçmiş, firma sayfasından silme talebi (onaysız uyarı, sonra silme), KVKK sayfasında elle engelleme (hatalı e-posta uyarısı), saklama sürelerini kaydetme, `/gizlilik` sayfasının girişsiz açılması ve `/kvkk`'nın girişe yönlendirmesi. 390 piksel genişlikte yeni sayfalarda yatay taşma yok.

## Uçtan uca testler (Playwright)

`e2e/app.spec.ts`, üretim derlemesi, gerçek işçi ve ayrı bir veritabanıyla (`lead_e2e`) tek bir kullanıcı yolculuğunu sırayla dener: kayıt ve Türkçe menü → CSV listesi yükleme ve sütun eşleme → yalnızca CSV kaynağıyla İstanbul araması → aksansız arama ("dogu" → "Doğu Depoculuk") → KVKK onaylı CSV indirme (BOM ve Türkçe karakterler) → silme talebi ve engelleme listesi → `/gizlilik` girişsiz, `/kvkk` girişe yönlendirir.

```bash
createdb lead_e2e   # bir kez
pnpm build
pnpm e2e
```

CI (`.github/workflows/ci.yml`) her `main` değişikliğinde ve her PR'da lint, tür denetimi, birim/entegrasyon testleri, derleme ve bu testleri çalıştırır; hata olursa ekran görüntüleri iş akışına eklenir.
