# Veri kaynakları

> Faz 1'de hiçbir veri kaynağı bağlı değildir. Bu belge plandaki sözleşmeyi tanımlar. Uygulama Faz 3'te kodlanacak.

## Sağlayıcı sözleşmesi (plan)

Her kaynak aynı arayüzü uygular:

- `id`, `label`: kaynak adı (örn. "Google Places")
- `capabilities`: hangi kriterleri desteklediği (sektör, il/ilçe, anahtar kelime)
- `search(criteria, context)`: sayfalı sonuç döner; her alanın yanında kaynak adresi ve alınma zamanı bulunur
- `quota`: günlük/aylık sınırlar ve maliyet tahmini
- `terms`: saklama kuralları (ör. ne kadar süre saklanabilir)

## İlk kaynaklar (Türkiye odaklı)

| Kaynak | Faz | Not |
| --- | --- | --- |
| Google Places API (New) | 5 | API anahtarı gerekir. Kullanım koşulları gereği yalnızca `place_id` kalıcı saklanabilir; koordinatlar en fazla 30 gün tutulur. Diğer alanlar gösterim anında yenilenir. |
| Firma web siteleri | 3 | robots.txt'e uyulur, hız sınırı uygulanır; yalnızca kurumsal iletişim bilgileri (info@, satış@ gibi) alınır. |
| CSV içe aktarma | 3 | Kullanıcının kendi listeleri; UTF-8 (BOM) ve `;` ayırıcı desteklenir. |

Kaynağı olmayan veya tahmin edilmiş hiçbir değer kaydedilmez ve gösterilmez.
