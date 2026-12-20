# Testler

## Komutlar

```bash
pnpm test        # tüm testler (birim + entegrasyon)
pnpm typecheck   # rota tiplerini üretir ve TypeScript kontrolü yapar
pnpm lint        # ESLint
pnpm build       # üretim derlemesi
```

Entegrasyon testleri `.env.test` içindeki `DATABASE_URL` ile gerçek bir PostgreSQL 16 veritabanına bağlanır, migration'ları uygular ve tabloları temizler. **Bu veritabanı yalnızca testlere ayrılmış olmalıdır.**

## Kapsam (Faz 1)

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
| `tests/integration/db.test.ts` | SQL `tr_normalize` = JS `trSearchKey`; çalışma alanı izolasyonu; tekil üyelik; cascade silme; bozuk davet kimliği |

## Elle yapılan uçtan uca kontrol

Faz 1 sonunda üretim derlemesi üzerinde, başsız Chrome ile şu akış denendi: kayıt → panel → kullanıcı davet etme (bağlantı ekranda) → davet bağlantısıyla yeni hesap → daveti kabul → Araştırmacı menüsü → `/kullanicilar` için 403 → çıkış → yanlış şifre mesajı → doğru şifreyle giriş. 390, 800 ve 1440 piksel genişlikte yatay taşma olmadığı kontrol edildi.

Faz 2'de bu akış Playwright ile otomatik teste dönüştürülecek.
