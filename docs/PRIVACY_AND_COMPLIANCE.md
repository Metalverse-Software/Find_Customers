# Gizlilik ve KVKK

## Faz 1'de işlenen veriler

| Kategori | Veri | Amaç | Saklama |
| --- | --- | --- | --- |
| Hesap | Ad soyad, e-posta, şifre özeti | Giriş ve hesap yönetimi | Hesap silinene kadar |
| Oturum | IP adresi, tarayıcı bilgisi, oturum jetonu | Güvenlik, oturum yönetimi | Oturum süresi (varsayılan 7 gün) |
| Üyelik | Çalışma alanı, rol, davet e-postası | Yetkilendirme | Üyelik veya davet sona erene kadar; davetler 7 günde geçersizleşir |
| İşlem kayıtları | Kim, ne zaman, hangi işlemi yaptı | Hesap verebilirlik | Çalışma alanı silinene kadar |

Şifreler yalnızca tek yönlü özet (hash) olarak saklanır. Giriş denemeleri veritabanında sınırlandırılır.

## İlkeler

- **Veri en aza indirme**: Uygulama yalnızca kurumsal iletişim bilgilerini toplar (firma adı, adres, kurumsal telefon ve e-posta). Kişisel sosyal medya, özel cep numarası gibi veriler hedeflenmez.
- **Kaynak gösterme**: Her alanın nereden ve ne zaman alındığı kaydedilir (alan bazında kaynak adresi ve güven derecesi).
- **Uydurma veri yok**: Bulunamayan değer boş bırakılır.
- **Çalışma alanı izolasyonu**: Bir ekibin verisi başka bir ekibe hiçbir sorguda görünmez; entegrasyon testleriyle doğrulanır.
- **Gizli anahtarlar**: API anahtarları ve şifreler yalnızca ortam değişkenlerinde tutulur, depoya ve sohbete yazılmaz.
- **Üçüncü taraf istekleri**: Yazı tipleri uygulamayla birlikte sunulur; ziyaretçi tarayıcısından Google'a istek gitmez.

## Faz 3–5'te işlenen firma verileri

| Kategori | Veri | Kaynak | Not |
| --- | --- | --- | --- |
| Firma | Ad, adres, il/ilçe, web sitesi, kurumsal telefon ve e-posta, tanıtım | Firmanın kendi web sitesi; DEMO kaynakta örnek veri | Her alanın kaynak adresi ve toplanma zamanı saklanır |
| Google kaydı | Yalnızca `place_id` | Google Places | Google şartları gereği diğer alanlar saklanmaz (`GOOGLE_PLACES_STORE=ids_only`) |
| Ekip verisi | Durum, not, etiket, liste | Kullanıcılar | Notlar yalnızca çalışma alanı üyelerine görünür |

Web sitesi okuyucu yalnızca firmanın kendi alan adındaki kurumsal görevli e-postaları (info@, satis@ …) alır. `ad.soyad@` gibi bir kişiyi tanımlayan adresler ve başka alan adlarındaki adresler alınmaz. Telefonlar firmanın kendi sitesinde yayımladığı numaralardır. robots.txt'e uyulur.

## Haklar akışı ve uyum araçları (Faz 6)

- **Engelleme listesi** (`/kvkk`, Sahip ve Yönetici): alan adı, e-posta, telefon veya firma adı + il. Eklenince eşleşen mevcut firmalar "Hariç tutuldu" yapılır ve telefon/e-postaları silinir. Sonraki aramalarda eşleşen kayıtların verisi saklanmaz (`rejectReason = suppressed`). Engellenen firmalar dışa aktarılmaz.
- **Silme / itiraz talebi** (firma sayfası, `lead:delete` yetkisi): firma, notları, etiketleri, durum geçmişi ve kaynak kayıtları kalıcı silinir; tüm anahtarları engelleme listesine eklenir. Denetim kaydında yalnızca firma kimliği ve gerekçe kalır.
- **Dışa aktarma kayıtları**: kim, ne zaman, hangi filtre veya listeyle, kaç firma indirdi. İndirmeden önce KVKK/İYS onayı zorunludur; ekranda 6563 sayılı Kanun ve İYS uyarısı gösterilir.
- **CSV yükleme**: kişisel görünen e-posta adresleri (ör. `ad.soyad@`) alınmaz; yalnızca kurumsal görevli adresleri saklanır. Verinin işlenme dayanağı yükleyen kuruluşa aittir.
- **Saklama süreleri** (çalışma alanı başına ayarlanır, işçi her gece 03:30'da uygular):

| Veri | Varsayılan | Aralık |
| --- | --- | --- |
| Kriterlere uymayan kaynak kayıtları | 90 gün | 7–730 |
| Arama olay günlükleri | 180 gün | 30–1825 |
| Yüklenen CSV listeleri | 365 gün | 7–1825 |
| Dışa aktarım kayıtları | 730 gün | 180–3650 |

Firmalar, notlar ve kabul edilen kaynak kayıtları otomatik silinmez (iş ilişkisi değerlendirmesi süresince tutulur; talep halinde silme akışı kullanılır).

- **Aydınlatma metni** (`/gizlilik`, herkese açık): veri sorumlusu bilgileri `PRIVACY_CONTROLLER_NAME`, `PRIVACY_CONTROLLER_ADDRESS`, `PRIVACY_CONTACT_EMAIL`, `PRIVACY_KEP_ADDRESS` ile doldurulur; boş olanlar köşeli parantezle gösterilir.

> Bu belge hukuki görüş değildir. Yayına almadan önce aydınlatma metni ve veri işleme envanteri bir hukukçuyla gözden geçirilmelidir.
