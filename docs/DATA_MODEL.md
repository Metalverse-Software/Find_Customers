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

## Faz 2 tabloları

| Tablo | Amaç | Önemli alanlar |
| --- | --- | --- |
| `search_profiles` | Kayıtlı arama profilleri | `workspace_id`, `name`, `name_key` (`tr_normalize(name)`, üretilmiş sütun), `criteria` (jsonb), `criteria_version`, `created_by`, `updated_by`, `last_run_at` |

`(workspace_id, name_key)` tekildir: "İzmir Gıda" ile "izmir gida" aynı alanda iki ayrı profil olamaz. Profil, alan silinince silinir; kullanıcı silinirse `created_by` boşaltılır.

### Arama kriterleri (sürüm 1)

`src/modules/search/criteria.ts` içindeki zod şeması tek doğru kaynaktır. Alanlar: `industries` (sektör anahtarları), `customIndustries`, `audience`, `legalTypes`, `locations` (`scope`, `include`, `exclude`; il kodu + isteğe bağlı ilçe), `employees` (min/max), `keywords` (`any`, `all`, `none`), `companyName` (`contains`, `excludes`), `website`, `contacts` (`required`, `mode`), `match` (`mode`, `minGroups`), `sources`, `maxResults`. Saklanan kriterler okunurken yeniden ayrıştırılır; eski sürümler yeni varsayılanlarla açılır.

Eşleştirme kuralları (`match.ts`): konum ve hariç tutmalar her zaman uygulanır. Bilinmeyen bir değer (ör. çalışan sayısı yok) firmayı elemez, "bilinmiyor" olarak işaretlenir. VE modunda açık bir uyuşmazlık eler; VEYA modunda en az `minGroups` grup eşleşmelidir.

## Faz 3 tabloları

| Tablo | Amaç | Önemli alanlar |
| --- | --- | --- |
| `search_runs` | Arama işi | `profile_id`, `profile_name`, `criteria` (başlatıldığı anki kopya), `sources`, `status`, `cancel_requested`, `is_demo`, `started_by`, `started_at`, `finished_at`, `heartbeat_at`, `attempts`, sayaçlar (`discovered`, `accepted`, `rejected`, `duplicates`, `warnings`, `errors`), `usage` (kaynak başına istek ve tahmini maliyet) |
| `search_run_events` | İşin Türkçe olay kaydı | `run_id`, `level` (info/warning/error), `provider_key`, `message` |
| `source_records` | Kaynaktan gelen her kayıt | `run_id`, `provider_key`, `provider_record_id`, `source_url`, `is_demo`, `collected_at`, `data` (`company` ve alan bazında `fields`), `status` (accepted/rejected), `reject_reason`, `match` (grup sonuçları); `(run_id, provider_key, provider_record_id)` tekil |
| `provider_settings` | Çalışma alanı başına kaynak ayarı | `(workspace_id, provider_key)` birincil anahtar, `enabled`, son bağlantı testi |

`pgboss` şeması kuyruk kütüphanesine aittir ve onun tarafından yönetilir.

### Kaynak izi (provenance)

`source_records.data.fields` her alan için `{ sourceUrl, confidence, verified }` tutar. Kaynak, kaynak kayıt kimliği, adres ve toplanma zamanı satırın kendisindedir. Faz 4'te tekilleştirilmiş firma kayıtları bu satırlara bağlanacak; her alanın hangi kaynaktan geldiği firma sayfasında gösterilecek.

## Veritabanı fonksiyonları ve uzantılar

- `pg_trgm`: benzerlik ve `%sorgu%` aramalarını hızlandırır (Faz 4'te firma adı indeksleri).
- `tr_normalize(text)`: NFC normalleştirme, Türkçe küçük harf (`tr-TR-x-icu`), ç/ğ/ı/ö/ş/ü/â/î/û sadeleştirme, harf ve rakam dışı karakterleri tek boşluğa indirme. IMMUTABLE olduğu için ifade indeksinde kullanılabilir.

## Sonraki fazlarda eklenecekler (plan)

- `search_criteria`, `search_runs` (Faz 2–3)
- `companies`, `company_locations`, `contacts` (e-posta 1–3, telefon), `field_provenance` (her alanın kaynağı, alınma zamanı ve güven derecesi) (Faz 3–4)
- `lead_lists`, `lead_list_items`, `lead_scores` (Faz 4)
- `exports` (Faz 6)

Her firma alanı için kaynak kaydı tutulacak: hangi sağlayıcıdan, hangi adresten, ne zaman alındığı. Kaynağı olmayan değer gösterilmeyecek.
