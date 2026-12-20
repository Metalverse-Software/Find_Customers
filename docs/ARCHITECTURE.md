# Mimari

## Genel yapı

Modüler monolit: tek bir Next.js uygulaması, tek PostgreSQL veritabanı. Faz 3'ten itibaren uzun süren aramalar için aynı kod tabanından çalışan bir arka plan işçisi (pg-boss) eklenecek.

```
Tarayıcı ──► Next.js (App Router, Server Components, Server Actions)
                │
                ├── src/proxy.ts          oturum çerezi yoksa /giris'e yönlendirir (iyimser kontrol)
                ├── modules/workspace     DAL: oturum + üyelik + rol, veritabanından doğrulanır
                ├── modules/auth          roller, izinler, Türkçe hata mesajları, form işlemleri
                ├── modules/audit         işlem kayıtları
                ├── modules/search        arama kriterleri, doğrulama, Türkçe özet, eşleştirme, kayıtlı profiller
                ├── modules/providers     kaynak sözleşmesi, kayıt defteri, DEMO kaynak
                ├── modules/runs          arama işleri: başlatma, kuyruk, yürütücü, olay kaydı
                └── db (Drizzle + pg)  ──► PostgreSQL 16 (ICU, pg_trgm, tr_normalize, pgboss şeması)
                                                ▲
İşçi süreci (src/worker, pnpm worker) ──────────┘  kuyruktan işi alır, modules/runs/runner.ts ile çalıştırır
```

### Arama işleri

1. Kullanıcı aramayı başlatır: yetki, kriter, kullanılabilir kaynak ve kota kontrol edilir; kriterlerin o anki kopyası `search_runs` satırına yazılır; pg-boss kuyruğuna `{ runId }` işi eklenir.
2. İşçi işi alır ve `executeRun` çalışır: her kaynaktan sayfa sayfa sonuç ister, her kaydı `matchCompany` ile değerlendirir, `source_records` tablosuna yazar, sayaçları ve olay kaydını günceller. Her sayfadan önce iptal isteği kontrol edilir.
3. Yürütücü tekrar çağrılabilir: işçi çökerse pg-boss işi yeniden dener; kayıtlar (iş, kaynak, kaynak kayıt kimliği) üçlüsüyle tekil olduğu için çoğalmaz. Bitmiş veya iptal edilmiş iş yeniden çalışmaz.
4. Kuyruk iki fonksiyonun arkasındadır (`getBoss`, `enqueueRun`); başka bir kuyrukla değiştirilebilir.
5. Kaynak `storable` uyguluyorsa her kayıt saklanmadan önce ondan geçer (Google Places: Google içeriği atılır, uygun kayıtların web sitesi okunur). Bu adım yavaş olabildiği için her 5 kayıtta bir iptal isteği ve kalp atışı kontrol edilir; kaynağın aylık istek sınırı her sayfadan önce denetlenir.
6. İş başarısız olmadıysa (iptal edilen dahil) `importRunToCompanies` uygun kayıtları tekilleştirip `companies` tablosuna aktarır, puanlar ve "N yeni firma eklendi, M firma güncellendi" olayını yazar. Aktarım hata verirse arama sonuçları kaybolmaz; iş "uyarılarla tamamlandı" olur ve yeniden çalıştırılabilir.

7. Aktarımdan önce çalışma alanının engelleme listesi yüklenir; eşleşen kayıt firmaya dönüşmez, kaynak kaydı `rejected / suppressed` yapılıp verisi boşaltılır.
8. İşçi ayrıca `retention-cleanup` kuyruğunu her gece 03:30'da (Europe/Istanbul, pg-boss `schedule`) çalıştırır: `runCleanup` her çalışma alanının saklama sürelerini uygular.

Dışa aktarma bir Route Handler'dır (`POST /api/disa-aktar`), sunucu eylemi değil: tarayıcı dosyayı doğrudan indirir. İstek aynı kaynaktan gelmeli (Origin kontrolü), oturum ve `lead:export` yetkisi sunucuda doğrulanır.

İlerleme yüzdesi gösterilmez: kaynaklar toplam sonuç sayısını önceden bildirmez. Ekran 2 saniyede bir yenilenir ve "Kaynaklar taranıyor" gibi dürüst bir durum metni gösterir.

## Teknoloji seçimleri

| Alan | Seçim | Neden |
| --- | --- | --- |
| Uygulama | Next.js 16 (App Router), React 19, TypeScript strict | Tek dilde sunucu ve arayüz, Server Actions ile az API kodu |
| Stil | Tailwind CSS 4 | Tasarım tokenları `globals.css` içinde |
| Veritabanı | PostgreSQL 16 + Drizzle ORM | Türkçe ICU sıralaması, trigram arama, tipli sorgular, SQL migration'lar |
| Kimlik doğrulama | Better Auth (e-posta/şifre + organization eklentisi) | Çalışma alanı, üyelik, davet ve rol tabloları hazır; veriler bizim veritabanımızda |
| E-posta | Resend (isteğe bağlı) | Ayarlı değilse e-postalar sunucu günlüğüne yazılır |
| Yazı tipleri | @fontsource (Inter, Space Grotesk) | Google Fonts'a çalışma anında istek atılmaz, KVKK açısından da temiz |
| Testler | Vitest | Birim + gerçek PostgreSQL'e karşı entegrasyon testleri |
| Dağıtım | Docker (standalone çıktı) + Compose | VPS'te tek komutla çalışır |

## Güvenlik katmanları

1. **Proxy (`src/proxy.ts`)**: Oturum çerezi olmayan istekleri giriş sayfasına yönlendirir. Yalnızca hızlı bir ön kontrol; yetki kararı vermez.
2. **Veri erişim katmanı (`modules/workspace/context.ts`)**: Her korumalı sayfa ve işlem `getWorkspaceContext()` ile başlar. Oturum, üyelik ve rol her istekte veritabanından okunur. Kullanıcının üyesi olmadığı bir çalışma alanı hiçbir koşulda seçilemez.
3. **İzinler (`modules/auth/permissions.ts`)**: Saf `can(role, resource, action)` fonksiyonu. Sayfalarda `requirePermission()` 403 gösterir, işlemlerde `assertPermission()` Türkçe hata döner.
4. **İş kuralları (`modules/workspace/rules.ts`)**: Son Sahip çıkarılamaz, Yönetici Sahip atayamaz, kişi kendini çıkaramaz gibi kurallar saf fonksiyonlardır ve birim testleri vardır.
5. **Sorgular**: Çalışma alanına ait her sorgu `workspace_id` ile filtrelenir. Başka alanın verisini döndürecek bir fonksiyon yoktur.
6. **HTTP başlıkları**: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`; `X-Powered-By` kapalı.
7. **Giriş sonrası yönlendirme**: `safeNextPath()` yalnızca site içi göreli adreslere izin verir (açık yönlendirme engeli).

## Türkçe dil desteği

- `src/lib/tr/normalize.ts`: `trLower`/`trUpper` (İ/ı doğru), `trSearchKey` (aksansız arama anahtarı), `normalizeCompanyName` (A.Ş., Ltd. Şti., San. ve Tic. gibi ekleri temizler), `trCompare` (Türkçe alfabetik sıralama).
- `drizzle/0001_turkish_search.sql`: Aynı kuralı uygulayan `tr_normalize()` SQL fonksiyonu (IMMUTABLE, indekslenebilir) ve `pg_trgm`. Entegrasyon testi iki tarafın aynı sonucu verdiğini doğrular.
- `src/lib/tr/format.ts`: Tarihler gg.aa.yyyy ve İstanbul saatiyle; sayılar 12.345,5 biçiminde; `withLocative()` ile "Faz 2'de", "Faz 3'te" gibi doğru ekler.

## Önemli kararlar

- **Cache Components kapalı.** Next.js 16 iskeleti `cacheComponents` ve `partialPrefetching` özelliklerini açık getiriyordu. Faz 1'de her sayfa kullanıcıya ve role özel olduğu için bu özellikleri kapattık; davranış daha öngörülebilir. Bir sonraki ana sürümde varsayılan olacakları için Faz 7'de yeniden değerlendirilecek.
- **`authInterrupts` deneysel özelliği açık**, `forbidden()` ile gerçek 403 sayfası göstermek için.
- **Better Auth tabloları uuid kimlik kullanır** (`generateId: "uuid"`), böylece kendi tablolarımızla yabancı anahtar ilişkisi kurulabilir.
- **Özet metni doğrudan düzenlenmez.** Tasarımda özet metninin düzenlenip kriterlere geri yansıtılması önerilmişti; bu, doğal dil çözümlemesi (yapay zekâ) gerektirdiği için ertelendi. Özetteki her bölümden ilgili adıma "Düzenle" ile dönülür.
- **Firma birleştirme elle yapılmaz (şimdilik).** Otomatik kurallar (alan adı, ad + il) dışında kalan benzer kayıtlar firma sayfasında "Olası tekrar kayıtlar" olarak gösterilir; kullanıcı birini "Hariç tutuldu" yapabilir. Elle iki firmayı tek kayda birleştirme sonraki bir sürüme bırakıldı.
- **Hariç tutulan firmalar varsayılan görünümde gizlidir** ve yeni aramalar verilerini değiştirmez.
- **Kayıt sırasında çalışma alanı oluşturulur.** Davet bağlantısıyla kaydolan kişi ise yeni alan açmaz, davet edildiği alana katılır.

## Klasörler

```
src/app/(auth)          giriş, kayıt, şifre sayfaları
src/app/(panel)         oturum gerektiren sayfalar ve kenar menü
src/app/davet/[id]      davet kabul sayfası
src/app/gizlilik        herkese açık aydınlatma metni şablonu
src/app/api/disa-aktar  CSV/XLSX indirme
src/components          arayüz bileşenleri ve formlar
src/db/schema           Drizzle şemaları (auth.ts Better Auth CLI ile üretilir)
src/data                il/ilçe listesi (81/973) ve sektör listesi
src/lib                 ortam değişkenleri, auth, e-posta, Türkçe yardımcılar
src/modules             iş mantığı: auth, workspace, audit, search, runs, providers, leads, exports, csv, compliance
src/worker              arka plan işçisi (pnpm worker)
drizzle/                SQL migration'lar
deploy/                 Caddyfile, yedek ve geri yükleme betikleri (docker-compose.prod.yml)
e2e/                    Playwright uçtan uca testleri
.github/workflows       CI ve isteğe bağlı otomatik yayın
tests/unit, tests/integration
```
