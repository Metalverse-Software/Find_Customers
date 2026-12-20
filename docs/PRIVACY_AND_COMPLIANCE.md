# Gizlilik ve KVKK

## Faz 1'de işlenen veriler

| Kategori | Veri | Amaç | Saklama |
| --- | --- | --- | --- |
| Hesap | Ad soyad, e-posta, şifre özeti | Giriş ve hesap yönetimi | Hesap silinene kadar |
| Oturum | IP adresi, tarayıcı bilgisi, oturum jetonu | Güvenlik, oturum yönetimi | Oturum süresi (varsayılan 7 gün) |
| Üyelik | Çalışma alanı, rol, davet e-postası | Yetkilendirme | Üyelik veya davet sona erene kadar; davetler 7 günde geçersizleşir |
| İşlem kayıtları | Kim, ne zaman, hangi işlemi yaptı | Hesap verebilirlik | Çalışma alanı silinene kadar (Faz 6'da süre ayarı eklenecek) |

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

## Planlanan haklar akışı (Faz 6)

- Firma veya kişi için "veri silme / itiraz" kaydı ve bu kaydın sonraki aramalarda dışlanması (bastırma listesi)
- Dışa aktarma kayıtları: kim, ne zaman, hangi listeyi indirdi
- Saklama süreleri ve otomatik temizlik
- KVKK aydınlatma metni ve ticari elektronik ileti (İYS) uyarısı dışa aktarma ekranında

> Bu belge hukuki görüş değildir. Yayına almadan önce aydınlatma metni ve veri işleme envanteri bir hukukçuyla gözden geçirilmelidir.
