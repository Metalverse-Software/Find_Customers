# Veri kaynakları

## Sözleşme

Her kaynak `src/modules/providers/types.ts` içindeki `LeadSourceAdapter` arayüzünü uygular:

| Üye | Görev |
| --- | --- |
| `key`, `displayName`, `description` | Kimlik ve ekranda görünen ad |
| `demo` | Örnek veri üreten kaynaklar için `true`; kayıtlar `is_demo` ile saklanır ve DEMO etiketiyle gösterilir |
| `availability()` | `ready`, `not_configured` (ör. API anahtarı yok) veya `not_implemented` (sonraki faz) |
| `capabilities()` | Ülkeler, kaynağın kendisinin uyguladığı filtreler, verebildiği alanlar, sınırlar, maliyet, kullanım koşulları |
| `fetchPage(criteria, cursor, { maxResults, attempt })` | Tek sayfa sonuç döner: normalleştirilmiş firma + alan bazında kaynak izi + sonraki sayfa imleci + istek sayısı/maliyet |
| `storable(item, { accepted })` (isteğe bağlı) | Kaydın veritabanına yazılabilecek kısmını döner. Kullanım koşulları içeriğin saklanmasını yasaklayan kaynaklar bunu kullanır. Uygun bir kaydın saklanabilir adı yoksa kayıt "Saklanabilir bilgi yok" nedeniyle eklenmez. |
| `monthlyRequestLimit()` (isteğe bağlı) | Kurulum genelinde aylık ücretli istek sınırı; dolunca yürütücü kaynağı durdurur ve yeni arama başlatılmaz |
| `healthCheck()` | Bağlantı testi |

Sayfalama, yeniden deneme, iptal, sonuç sınırı ve kayıt yalnızca yürütücüde (`src/modules/runs/runner.ts`) yapılır; kaynaklar bunları bilmez. Kaynak hataları `ProviderError(message, transient)` ile bildirilir: `transient = true` ise artan beklemeyle en fazla 3 kez denenir, değilse denenmez. API anahtarları yalnızca sunucu ortam değişkenlerinde tutulur, tarayıcıya gönderilmez, veritabanına yazılmaz.

## Güven derecesi

Her alanın `confidence` değeri şu kuralla verilir:

- **high**: Kaynağın yapılandırılmış ve doğrudan beyan ettiği alan (ör. resmî API'deki firma adı, il/ilçe, web sitesi).
- **medium**: Kaynakta bulunan ama serbest metinden ayrıştırılan ya da kaynağın doğrulamadığı alan (ör. adres metni, kategori, telefon).
- **low**: Dolaylı veya tahmine yakın alan (ör. tanıtım metni, çalışan sayısı aralığı).

`verified` yalnızca değer ikinci, bağımsız bir kaynakla doğrulandığında `true` olur (şimdilik hiçbir kaynak bu işareti koymuyor; iki bağımsız gerçek kaynağın aynı değeri vermesi kontrolü sonraki bir sürüme bırakıldı).

## Kaynaklar

| Kaynak | Durum | Not |
| --- | --- | --- |
| DEMO kaynak | Hazır | Örnek veri. Adlar "Örnek …", web/e-posta `.example` (IANA'nın ayırdığı, gerçek olamayan alan adı), telefonlar `+90 000`. Kriterlere göre il/ilçe ve sektör üretir; süzmeyi göstermek için bazı kayıtlar bölge dışı ya da ilgisiz sektördendir. İkinci sayfanın ilk denemesinde geçici hata benzetir. `ENABLE_DEMO_PROVIDER=false` ile kapatılır. |
| Google Places API (New) | Hazır (anahtar bekleniyor; şimdilik örnek modda) | Aşağıya bakın. |
| Firma web siteleri | Hazır | Google sonuçlarının siteleri otomatik okunur. Ayrı kaynak olarak seçildiğinde yüklediğiniz CSV listelerindeki siteleri okur (`src/modules/providers/website/adapter.ts`); eşleştirme listedeki bilgilerle, saklama yalnızca sitede bulunanla yapılır. |
| CSV içe aktarma | Hazır | Kullanıcının kendi listeleri (`/csv-listeleri`). UTF-8 (BOM'lu/BOM'suz) veya Windows-1254; `;`, `,` ya da sekme ayırıcı otomatik bulunur. En fazla 5 MB ve 20.000 satır. Alan kaynağı: güven `medium`, kaynak adresi yok. İstek ve maliyet yok. |

Kaynağı olmayan veya tahmin edilmiş hiçbir değer kaydedilmez ve gösterilmez. DEMO kayıtları hiçbir zaman gerçek veri gibi gösterilmez.

## Google Places (New)

Kod: `src/modules/providers/google/`. Uç nokta: `POST https://places.googleapis.com/v1/places:searchText` (Text Search New).

- **Sorgular**: her sektör anahtar kelimesi (ve özel sektörler) × her seçili il/ilçe için bir Türkçe metin sorgusu ("lojistik Şişli, İstanbul"). `languageCode=tr`, `regionCode=TR`. Arama başına en fazla `GOOGLE_PLACES_MAX_QUERIES` sorgu (varsayılan 10, en fazla 50).
- **Sayfalama**: sayfa başına 20, sorgu başına en fazla 60 sonuç (Google sınırı). Kalıcı olarak kapanmış işletmeler alınmaz.
- **Alan maskesi**: `GOOGLE_PLACES_FIELDS=contact` → ad, adres, adres bileşenleri, kategori, durum, web sitesi, telefon (Text Search **Enterprise** SKU). `basic` → web sitesi ve telefon olmadan (Text Search **Pro** SKU); bu modda okunacak web sitesi olmadığı için ids_only modunda neredeyse hiç firma eklenmez.
- **Maliyet** (Google fiyat listesi, Ekim 2026, ilk kademe): Pro 1.000 istekte 32 $ (ayda 5.000 ücretsiz), Enterprise 1.000 istekte 35 $ (ayda 1.000 ücretsiz). Google istek başına ücretlendirir, sonuç başına değil. Her arama işinin kullanımı `search_runs.usage` içinde tutulur. `GOOGLE_PLACES_MONTHLY_REQUEST_LIMIT` (varsayılan 1.000) dolunca aramalar durur. Bağlantı testi yalnızca `places.id` ister, Google'ın ücretsiz "Essentials (IDs Only)" kalemine girer.
- **Hatalar**: 429 ve 5xx geçici (yeniden denenir), 401/403 kalıcı ("anahtar reddedildi"), diğer 4xx kalıcı.

### Saklama kuralı (önemli)

Google Maps Platform şartları Places içeriğinin önceden çekilmesini, önbelleğe alınmasını ve saklanmasını yasaklar. İstisnalar: `place_id` süresiz saklanabilir, enlem/boylam en fazla 30 gün tutulabilir. Kaynak: [Places API politikaları](https://developers.google.com/maps/documentation/places/web-service/policies), [Hizmete özel şartlar](https://cloud.google.com/maps-platform/terms/maps-service-terms).

Bu yüzden varsayılan mod `GOOGLE_PLACES_STORE=ids_only`:

1. Google sonuçları yalnızca bellekte, kriterlere göre süzmek için kullanılır.
2. Elenen kayıtlardan yalnızca `place_id` (kayıt kimliği) ve eleme nedeni saklanır.
3. Uygun kayıtların web sitesi okunur; firma adı, adres, il/ilçe, telefon, e-posta ve tanıtım **firmanın kendi sitesinden** alınır ve kaynak izi o sayfanın adresidir.
4. Sitesi olmayan, ulaşılamayan ya da sitesinde firma adı bulunamayan kayıtlar eklenmez ("Saklanabilir bilgi yok").
   - İstisna: "Sitesi hiç yok" kriteri ya da "Web sitesi olmayan firmalar" seçiliyse sitesiz işletme, Google'daki adı yazılmadan "Web sitesi olmayan işletme (…)" olarak ve yalnızca `place_id` ile eklenir. Ekranda adı ve adresi `google/live.ts` ile Google'dan **canlı** alınır (Place Details Pro, ayda 5.000 ücretsiz, sonra 1.000 istekte 17 $); veritabanına, önbelleğe ya da dışa aktarmaya yazılmaz. Yalnızca görünen satırlar için istek atılır, aylık sınır `GOOGLE_PLACES_MONTHLY_DETAILS_LIMIT` (sayaç: `api_usage`). Dışa aktarmada adın yerine Google Maps bağlantısı bulunur. Herhangi bir fırsat kriteri seçiliyse sitesi okunamayan firma, alan adıyla eklenir ve kriterleri "doğrulanamadı" görünür.
5. Firma sayfasında "Google Maps'te aç" bağlantısı `place_id` ile kurulur.

`GOOGLE_PLACES_STORE=full` Google'ın ad, adres ve telefonunu da saklar ve Veri Kaynakları sayfasında uyarı gösterir. Bu mod Google şartlarına aykırıdır, anahtarın askıya alınmasına yol açabilir; yalnızca bilinçli bir kararla açılmalıdır. Google içeriği gösterilen yerde kaynak "Google Maps" olarak yazılır (atıf kuralı).

### Örnek mod

Anahtar yokken (ve `GOOGLE_PLACES_SAMPLE=false` ile kapatılmadıysa) bağdaştırıcı gerçek API yerine `google/sample.ts` içindeki örnek yanıtları kullanır. Kayıtlar DEMO olarak saklanır, adlar "Örnek …", siteler `.example`, telefonlar `+90 000` ile başlar. Örnek sitelerin sayfaları `website/sample.ts` içinde üretilir, ağa çıkılmaz. Anahtar girildiğinde örnek mod kendiliğinden devre dışı kalır.

## Fırsat kriterleri

Tanımlar ve ağırlıklar `src/modules/search/signals.ts`, karar kuralları `src/modules/leads/opportunity.ts`, site ölçümü `src/modules/providers/website/audit.ts` içindedir. Her kriter "puana katkı" ya da "zorunlu" seçilir ve `match` / `fail` / `unknown` (doğrulanamadı) sonucu verir. Zorunlu kriter yalnızca `fail` durumunda eler. Puan = karşılanan ağırlık / geçerli ağırlık × 100; doğrulanamayan kriter puan kazandırmaz.

- **Google yorumları**: "Yorum sayısı ve puan aralığı" `rating` ve `userRatingCount` alanlarını ister (Enterprise, ek ücret yok). "Aktif işletme" `reviews` alanını ister; istek Enterprise + Atmosphere SKU'suna geçer (1.000 istekte 40 $, Aralık 2026). Alanlar yalnızca bu kriterler seçiliyse istenir. Google en fazla 5 yorumu ilgi sırasıyla verir; hepsi eskiyse ve daha fazla yorum varsa sonuç "doğrulanamadı" olur. Yorum sayısı, puan ve tarih saklanmaz; yalnızca kriterin sonucu saklanır. API işletme sahibinin yorum yanıtlarını vermez, bu yüzden "yorumlara yanıt veriyor" kriteri yoktur.
- **Site ölçümü** en fazla 3 sayfanın HTML'inden yapılır. Sayfa JavaScript ile çiziliyorsa, kesildiyse ya da iletişim sayfası okunamadıysa "yok" denmez, "doğrulanamadı" denir. Mobil uyum `viewport` ayarına, güncellik telif yılına bakar; yavaşlık tek ölçümdür (3 sn).
- **Zincir tespiti**: `src/data/chains.ts` listesi; ayrıca bir aramada aynı site 3+ adreste ya da aynı ad 4+ adreste (farklı siteler olmadan) çıkarsa şube sayılır.
- Instagram, Facebook, pazar yeri vb. adresler firmanın kendi sitesi sayılmaz (`src/lib/own-website.ts`).

## Firma web siteleri

Kod: `src/modules/providers/website/`.

- **robots.txt** (RFC 9309) okunur: kendi adımıza (`MusteriBulucuBot`) ya da `*` grubuna göre en uzun kural uygulanır. robots.txt 5xx dönerse ya da okunamazsa site okunmaz. `Crawl-delay` (en fazla 10 sn) dikkate alınır.
- **Sınırlar**: site başına en fazla 3 sayfa (ana sayfa + İletişim/Hakkımızda bağlantıları), sayfalar arasında en az 0,5 sn, 8 sn zaman aşımı, 1 MB boyut sınırı, yalnızca HTML, başka siteye yönlendirme izlenmez.
- **SSRF koruması**: yalnızca http/https ve 80/443; `localhost`, `.local`, özel/yerel IP aralıkları ve bunlara çözümlenen alan adları reddedilir.
- **Çıkarılan bilgiler**: schema.org (JSON-LD) Organization/LocalBusiness adı, adresi, telefonu; `og:site_name` ya da sayfa başlığı; meta açıklama; `mailto:` ve metindeki e-postalar; `tel:` ve metindeki Türk numaraları (`+90 212 555 12 34` biçimine çevrilir, `000 00 00` gibi yer tutucular atılır); adresteki il/ilçe.
- **KVKK**: yalnızca firmanın **kendi alan adındaki** ve **kurumsal görevli** e-postalar alınır (info@, satis@, iletisim@, destek@ …). `ad.soyad@` gibi kişiye ait görünen adresler ve başka alan adlarındaki (ör. gmail) adresler alınmaz.
- Güven: ad ve adres orta, e-posta yüksek (firmanın kendi sitesinde yayımlanmış), telefon orta, tanıtım düşük.
