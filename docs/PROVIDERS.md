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
| `healthCheck()` | Bağlantı testi |

Sayfalama, yeniden deneme, iptal, sonuç sınırı ve kayıt yalnızca yürütücüde (`src/modules/runs/runner.ts`) yapılır; kaynaklar bunları bilmez. Kaynak hataları `ProviderError(message, transient)` ile bildirilir: `transient = true` ise artan beklemeyle en fazla 3 kez denenir, değilse denenmez. API anahtarları yalnızca sunucu ortam değişkenlerinde tutulur, tarayıcıya gönderilmez, veritabanına yazılmaz.

## Güven derecesi

Her alanın `confidence` değeri şu kuralla verilir:

- **high**: Kaynağın yapılandırılmış ve doğrudan beyan ettiği alan (ör. resmî API'deki firma adı, il/ilçe, web sitesi).
- **medium**: Kaynakta bulunan ama serbest metinden ayrıştırılan ya da kaynağın doğrulamadığı alan (ör. adres metni, kategori, telefon).
- **low**: Dolaylı veya tahmine yakın alan (ör. tanıtım metni, çalışan sayısı aralığı).

`verified` yalnızca değer ikinci, bağımsız bir kaynakla doğrulandığında `true` olur (gerçek kaynaklar bağlandığında, Faz 5'te iki bağımsız kaynağın aynı değeri vermesiyle).

## Kaynaklar

| Kaynak | Durum | Not |
| --- | --- | --- |
| DEMO kaynak | Hazır | Örnek veri. Adlar "Örnek …", web/e-posta `.example` (IANA'nın ayırdığı, gerçek olamayan alan adı), telefonlar `+90 000`. Kriterlere göre il/ilçe ve sektör üretir; süzmeyi göstermek için bazı kayıtlar bölge dışı ya da ilgisiz sektördendir. İkinci sayfanın ilk denemesinde geçici hata benzetir. `ENABLE_DEMO_PROVIDER=false` ile kapatılır. |
| Google Places API (New) | Faz 5 | API anahtarı gerekir. Kullanım koşulları gereği yalnızca `place_id` kalıcı saklanabilir; koordinatlar en fazla 30 gün tutulur. Diğer alanlar gösterim anında yenilenir. |
| Firma web siteleri | Faz 5 | robots.txt'e uyulur, hız sınırı uygulanır, özel ağ adreslerine istek atılmaz (SSRF koruması); yalnızca kurumsal iletişim bilgileri (info@, satış@ gibi) alınır. |
| CSV içe aktarma | Faz 6 | Kullanıcının kendi listeleri; UTF-8 (BOM) ve `;` ayırıcı desteklenir. |

Kaynağı olmayan veya tahmin edilmiş hiçbir değer kaydedilmez ve gösterilmez. DEMO kayıtları hiçbir zaman gerçek veri gibi gösterilmez.
