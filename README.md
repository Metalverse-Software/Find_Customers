# Müşteri Bulucu

Kriter tabanlı potansiyel müşteri bulma uygulaması. Sektör, il, ilçe ve anahtar kelimeyle firmaları bulur, kaynaklarını gösterir, puanlar ve dışa aktarır. Arayüz Türkçedir. Arama Türkçe karakterlere duyarsızdır: "sisli" yazınca "Şişli" de bulunur.

> **Durum:** Faz 1 (temel altyapı) tamamlandı. Arama, veri kaynakları ve müşteri tabloları sonraki fazlarda gelecek. Uygulama hiçbir yerde örnek veya uydurma veri göstermez.

## Faz 1'de neler var

- E-posta ve şifreyle kayıt, giriş, çıkış ve şifre sıfırlama
- Çalışma alanları: her ekibin verisi diğerlerinden tamamen ayrı tutulur. Bir kullanıcı birden fazla alana üye olabilir.
- Roller: **Sahip**, **Yönetici**, **Araştırmacı**, **İzleyici**. Menü ve sayfalar role göre açılır. Yetkisiz bir adres açılırsa 403 sayfası gösterilir.
- Davet bağlantısıyla ekibe katılma (7 gün geçerli). Resend ayarlı değilse bağlantı ekranda gösterilir.
- İşlem kayıtları: rol değişikliği, davet, üye çıkarma gibi işlemler kaydedilir.
- PostgreSQL'de Türkçe arama fonksiyonu `tr_normalize()`, uygulamadaki `trSearchKey()` ile birebir aynı sonucu verir.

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

Uygulama http://localhost:3000 adresinde açılır. İlk kaydolan kişi kendi çalışma alanının Sahibi olur. `migrate` servisi her başlatmada bekleyen veritabanı değişikliklerini uygular ve kapanır.

## Geliştirme ortamı

```bash
pnpm install
cp .env.example .env          # DATABASE_URL ve BETTER_AUTH_SECRET doldurun
pnpm db:migrate               # tabloları ve Türkçe arama fonksiyonunu kurar
pnpm dev                      # http://localhost:3000
```

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev` | Geliştirme sunucusu |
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

Hedef: Hostinger VPS üzerinde Docker Compose ve otomatik HTTPS (Caddy). Adım adım yayın rehberi ve GitHub Actions ile otomatik dağıtım Faz 7'de eklenecek. Şimdilik VPS'te yukarıdaki Docker komutları çalışır.

## Belgeler

- [Ürün gereksinimleri](docs/PRODUCT_REQUIREMENTS.md)
- [Mimari](docs/ARCHITECTURE.md)
- [Veri modeli](docs/DATA_MODEL.md)
- [Veri kaynakları](docs/PROVIDERS.md)
- [Gizlilik ve KVKK](docs/PRIVACY_AND_COMPLIANCE.md)
- [Testler](docs/TESTING.md)
