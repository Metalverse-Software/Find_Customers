# Veri modeli

## Faz 1 tabloları

| Tablo | Amaç | Önemli alanlar |
| --- | --- | --- |
| `user` | Kullanıcı hesabı | `email` (tekil), `email_verified` |
| `account` | Giriş yöntemi; şifre özeti burada | `provider_id`, `password` (hash) |
| `session` | Oturumlar | `token`, `expires_at`, `active_organization_id` |
| `verification` | E-posta doğrulama ve şifre sıfırlama jetonları | `identifier`, `value`, `expires_at` |
| `organization` | Çalışma alanı | `name`, `slug` (tekil) |
| `member` | Kullanıcının çalışma alanındaki üyeliği ve rolü | `organization_id`, `user_id`, `role` (varsayılan `viewer`); `(organization_id, user_id)` tekil |
| `invitation` | Bekleyen davetler | `email`, `role`, `status`, `expires_at`, `inviter_id` |
| `rate_limit` | Giriş denemesi sınırlama | `key`, `count`, `last_request` |
| `audit_events` | İşlem kayıtları | `workspace_id`, `actor_user_id`, `action`, `target_type`, `target_id`, `metadata` (jsonb), `created_at` |

Tüm kimlikler uuid'dir. `audit_events.workspace_id` silinen çalışma alanıyla birlikte silinir (cascade). Kullanıcı silinirse kaydı kalır, `actor_user_id` boşaltılır.

İndeksler: `audit_events (workspace_id, created_at)`, `member (organization_id, user_id)` tekil, Better Auth'un oturum ve hesap indeksleri.

## Veritabanı fonksiyonları ve uzantılar

- `pg_trgm`: benzerlik ve `%sorgu%` aramalarını hızlandırır (Faz 4'te firma adı indeksleri).
- `tr_normalize(text)`: NFC normalleştirme, Türkçe küçük harf (`tr-TR-x-icu`), ç/ğ/ı/ö/ş/ü/â/î/û sadeleştirme, harf ve rakam dışı karakterleri tek boşluğa indirme. IMMUTABLE olduğu için ifade indeksinde kullanılabilir.

## Sonraki fazlarda eklenecekler (plan)

- `search_criteria`, `search_runs` (Faz 2–3)
- `companies`, `company_locations`, `contacts` (e-posta 1–3, telefon), `field_provenance` (her alanın kaynağı, alınma zamanı ve güven derecesi) (Faz 3–4)
- `lead_lists`, `lead_list_items`, `lead_scores` (Faz 4)
- `exports` (Faz 6)

Her firma alanı için kaynak kaydı tutulacak: hangi sağlayıcıdan, hangi adresten, ne zaman alındığı. Kaynağı olmayan değer gösterilmeyecek.
