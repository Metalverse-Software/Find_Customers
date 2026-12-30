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
| `source_records` | Kaynaktan gelen her kayıt | `run_id`, `provider_key`, `provider_record_id`, `source_url`, `is_demo`, `collected_at`, `data` (`company` ve alan bazında `fields`), `status` (accepted/rejected), `reject_reason`, `match` (grup sonuçları; seçildiyse `opportunity`); `(run_id, provider_key, provider_record_id)` tekil |
| `provider_settings` | Çalışma alanı başına kaynak ayarı | `(workspace_id, provider_key)` birincil anahtar, `enabled`, son bağlantı testi |

`pgboss` şeması kuyruk kütüphanesine aittir ve onun tarafından yönetilir.

### Kaynak izi (provenance)

`source_records.data.fields` her alan için `{ sourceUrl, confidence, verified }` tutar. Kaynak, kaynak kayıt kimliği, adres ve toplanma zamanı satırın kendisindedir. Tekilleştirilmiş firmalar `company_sources` ile bu satırlara bağlanır; firma sayfası her alanın yanında en yeni kaynağını ve güven derecesini gösterir.

## Veritabanı fonksiyonları ve uzantılar

- `pg_trgm`: benzerlik ve `%sorgu%` aramalarını hızlandırır (`companies.search_key` üzerinde GIN trigram indeksi; olası tekrarlar için `similarity(name_norm)`).
- `tr_normalize(text)`: NFC normalleştirme, Türkçe küçük harf (`tr-TR-x-icu`), ç/ğ/ı/ö/ş/ü/â/î/û sadeleştirme, harf ve rakam dışı karakterleri tek boşluğa indirme. IMMUTABLE olduğu için ifade indeksinde kullanılabilir.

## Faz 4 tabloları

| Tablo | Amaç | Önemli alanlar |
| --- | --- | --- |
| `api_usage` | Aramalar dışındaki ücretli istek sayacı (canlı işletme adları) | `key`, `month`, `requests` |
| `companies` | Çalışma alanının tekilleştirilmiş firması (potansiyel müşteri) | `name`, `name_norm` (yasal ekler atılmış, Türkçe sadeleştirilmiş), `domain`, `website`, `description`, `sectors`, `categories`, `city_code`, `district`, `address`, `phones`, `emails` (sıralı; tabloda E-posta 1–3), `employees`, `legal_type`, `audience`, `is_demo`, `status`, `score`, `score_version`, `score_details`, `opportunity` (fırsat kriterlerinin sonuçları ve notları), `opportunity_score`, `conflicts`, `last_run_id`, `first_seen_at`, `last_checked_at`, üretilmiş `search_key` |
| `company_sources` | Firmanın hangi kaynak kayıtlarından oluştuğu | `source_record_id` (birincil anahtar), `company_id`, `run_id`, `match_rule` (new/domain/name_city) |
| `company_status_history` | Durum değişiklikleri | `from_status`, `to_status`, `user_id`, `created_at` |
| `company_notes` | Ekip notları | `body`, `user_id` |
| `tags`, `company_tags` | Etiketler | `name_key = tr_normalize(name)` çalışma alanında tekil |
| `lead_lists`, `lead_list_items` | Listeler | `name_key` tekil; `added_by`, `added_at` |
| `scoring_settings` | Çalışma alanı puanlama kuralları | `weights`, `bands`, `version` |

Firma durumları: `new` (Yeni), `reviewing` (İnceleniyor), `qualified` (Uygun), `contacted` (İletişime geçildi), `not_fit` (Uygun değil), `excluded` (Hariç tutuldu).

### Tekilleştirme kuralları (`src/modules/leads/import.ts`)

1. Aynı web sitesi alan adı (`www.` ve yol yok sayılır) → aynı firma.
2. Alan adı yoksa ya da eşleşmezse: aynı `name_norm` ve aynı il → aynı firma.
3. Aksi hâlde yeni firma.

DEMO kayıtlar yalnızca DEMO firmalarla birleşir. Boş alanlar yeni kaynakla doldurulur, listeler (telefon, e-posta, kategori) tekrarsız birleştirilir. Tek değerli bir alan (ör. adres) kaynaklar arasında farklıysa ilk değer korunur ve alan `conflicts` içine yazılır; hiçbir değer sessizce üzerine yazılmaz. "Hariç tutuldu" durumundaki firmaların verisi değişmez, kaynak kaydı yalnızca izlenebilirlik için bağlanır. Aktarım çalışma alanı başına bir danışma kilidiyle (`pg_advisory_xact_lock`) sırayla yapılır ve tekrar çalıştırılabilir.

### Puanlama (`src/modules/leads/scoring.ts`)

Ölçütler ve varsayılan ağırlıklar: sektör 25, konum 20, büyüklük 10, anahtar kelime 15, web sitesi 10, iletişim kanalı 10, veri bütünlüğü 5, kaynak güvenilirliği 5. Aramada uygulanmayan ölçüt çıkarılır, kalan ağırlıklar 100'e ölçeklenir. Eksik bilgi 0 puan alır. Bantlar: Güçlü ≥ 80, İyi ≥ 60, Olası ≥ 40, altı Zayıf. Kurallar Ayarlar'dan değiştirildiğinde sürüm artar ve tüm puanlar yeniden hesaplanır (her firma, onu son güncelleyen aramanın kriterleriyle).

## Faz 6: uyum ve dışa aktarma (`src/db/schema/compliance.ts`, göç 0005)

- `exports`: her indirme (kullanıcı, biçim, filtre sorgusu, liste, satır sayısı, örnek veri içerip içermediği). Saklama süresi `workspace_settings.export_log_days`.
- `suppressions`: engelleme listesi. Değerin kendisi değil normalleştirilmiş anahtarı saklanır (`domain`: alan adı, `email`: küçük harf adres, `phone`: son 10 hane, `name_city`: normalleştirilmiş ad + il kodu). Çalışma alanı + tür + anahtar tekildir. Aktarımda eşleşen kaynak kaydı `rejected / suppressed` yapılır ve verisi boşaltılır.
- `csv_imports` / `csv_import_rows`: yüklenen liste ve her satırdan oluşturulan normalleştirilmiş firma (`company` jsonb). `status=archived` listeler aranmaz. Liste silinince satırları da silinir; oluşan firmalar kalır.
- `workspace_settings`: saklama süreleri (gün): elenen kayıt 90, olay günlüğü 180, CSV listesi 365, dışa aktarım kaydı 730.

Silme talebi (`eraseCompany`) firmayı (not, etiket, durum geçmişi ile birlikte, cascade) ve bağlı kaynak kayıtlarını tek işlemde siler; denetim kaydında firma adı değil yalnızca kimliği ve gerekçe tutulur.

Her firma alanı için kaynak kaydı tutulur: hangi sağlayıcıdan, hangi adresten, ne zaman alındığı. Kaynağı olmayan değer gösterilmez.
