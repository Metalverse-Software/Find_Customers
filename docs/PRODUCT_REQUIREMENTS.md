# Ürün gereksinimleri

Ayrıntılı plan ve ekran tasarımları proje alanında paylaşıldı. Bu belge kapsamın özetidir.

## Amaç

Satış ekiplerinin, belirledikleri kriterlere (sektör, il, ilçe, anahtar kelime, firma büyüklüğü) uyan Türkiye'deki firmaları bulması, bilgilerinin kaynağını görmesi, puanlaması, listelere ayırması ve dışa aktarması.

## Kullanıcılar ve roller

| Rol | Yetki |
| --- | --- |
| Sahip | Her şey, çalışma alanını silme ve Sahip atama dahil |
| Yönetici | Kullanıcılar, veri kaynakları, ayarlar |
| Araştırmacı | Arama yapar, müşterileri düzenler ve dışa aktarır |
| İzleyici | Yalnızca görüntüler |

## Ana akış

1. **Müşteri Bul**: kriterleri girer, tahmini sonuç ve maliyeti inceler, aramayı başlatır.
2. **Arama ilerlemesi**: kaynak bazında ilerleme, bulunan ve elenen kayıtlar.
3. **Potansiyel Müşteriler**: firma, il, ilçe, adres, web sitesi, telefon, e-posta 1–3, puan, veri durumu sütunlu tablo; Türkçe aksansız arama ve filtreler.
4. **Firma detayı**: her alanın kaynağı ve alınma tarihi, puan gerekçesi.
5. **Listeler ve dışa aktarma**: CSV (UTF-8 BOM, `;` ayırıcı, Excel uyumlu) ve XLSX.

## Fazlar

| Faz | Kapsam | Durum |
| --- | --- | --- |
| 1 | Altyapı, giriş, çalışma alanı, roller, Türkçe arama temeli | Tamamlandı |
| 2 | Arama kriterleri, kayıtlı aramalar | Tamamlandı |
| 3 | Arka plan işleri, sağlayıcı altyapısı, DEMO kaynak, kaynak izi | Tamamlandı |
| 4 | Firma tablosu, tekilleştirme, puanlama, listeler | Tamamlandı |
| 5 | Google Places entegrasyonu, firma web sitelerini okuma | Tamamlandı (anahtar bekleniyor; örnek modda çalışıyor) |
| 6 | Dışa aktarma, CSV içe aktarma, KVKK araçları, saklama süreleri | Tamamlandı |
| 7 | Yayına alma (Hostinger VPS, HTTPS, yedekleme, izleme, CI) | Hazırlandı; sunucuya kurulum VPS erişimi bekliyor |

## Kısıtlar

- Arayüz tamamen Türkçe; Türkçe karakterle ve karaktersiz arama aynı sonucu verir.
- Uydurma veri yok; her değerin kaynağı gösterilir.
- KVKK'ya uygun veri en aza indirme ve silme talepleri.
