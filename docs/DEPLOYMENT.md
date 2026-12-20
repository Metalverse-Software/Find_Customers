# Yayına alma: Hostinger VPS

Bu rehber uygulamayı tek bir Hostinger VPS üzerinde `https://findcustomers.io` adresinde çalıştırır. Sunucuda Docker Compose ile beş servis çalışır:

| Servis | Görevi |
| --- | --- |
| `caddy` | Dışarıya açık tek kapı (80/443). Let's Encrypt sertifikasını kendisi alır ve yeniler. |
| `web` | Next.js uygulaması (yalnızca Caddy'ye açık). |
| `worker` | Arka plan işleri: aramalar ve gece saklama temizliği. |
| `postgres` | Veritabanı (dışarıya kapalı). |
| `backup` | Her gece veritabanı yedeği alır (`./backups`, 14 gün saklanır). |

Komutlar Windows'ta **PowerShell** ile, sunucuda **SSH** ile çalıştırılır. `<SUNUCU_IP>` gibi köşeli ayraçlı yerleri kendi değerlerinizle değiştirin.

## 1. VPS'i hazırlayın (Hostinger paneli)

1. hPanel → **VPS** → sunucunuz → **İşletim sistemi**: **Ubuntu 24.04** seçin (Hostinger'ın "Ubuntu 24.04 with Docker" şablonu varsa onu seçin, Docker kurulu gelir).
2. Aynı sayfada **SSH anahtarları** bölümüne bilgisayarınızın genel anahtarını ekleyin. Anahtarınız yoksa PowerShell'de:
   ```powershell
   ssh-keygen -t ed25519 -C "findcustomers-vps"
   Get-Content $env:USERPROFILE\.ssh\id_ed25519.pub
   ```
   Çıkan tek satırı panele yapıştırın.
3. Sunucunun **IP adresini** not edin.

En az 2 GB RAM önerilir (derleme sırasında). 1 GB'lık planda 2 GB takas alanı açın (aşağıda, 3. adım).

## 2. Alan adını sunucuya yönlendirin (DNS)

Alan adınızın DNS yönetiminde (Hostinger'da: **Alan adları → findcustomers.io → DNS / Ad sunucuları**):

| Tür | Ad | Değer |
| --- | --- | --- |
| A | `@` | `<SUNUCU_IP>` |
| A | `www` | `<SUNUCU_IP>` |

Resend için daha önce eklediğiniz kayıtlara (SPF, DKIM, MX) dokunmayın. Yayılması birkaç dakika ile birkaç saat sürebilir. Kontrol: `nslookup findcustomers.io` sunucu IP'sini göstermeli.

## 3. Sunucuya bağlanın ve temel güvenlik

```powershell
ssh root@<SUNUCU_IP>
```

Sunucuda:

```bash
apt update && apt -y upgrade
# Güvenlik duvarı: yalnızca SSH, HTTP ve HTTPS
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw allow 443/udp && ufw --force enable
# Otomatik güvenlik güncellemeleri
apt -y install unattended-upgrades && dpkg-reconfigure -f noninteractive unattended-upgrades
# (1 GB RAM ise) 2 GB takas alanı
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

Docker kurulu değilse (şablon kullanmadıysanız):

```bash
curl -fsSL https://get.docker.com | sh
docker compose version
```

## 4. Kodu sunucuya alın

Depo özel olduğu için sunucuya **salt okunur dağıtım anahtarı** tanımlayın:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "findcustomers-vps"
cat ~/.ssh/github_deploy.pub
```

GitHub → depo → **Settings → Deploy keys → Add deploy key**: çıkan satırı yapıştırın, "Allow write access" işaretlemeyin. Sonra sunucuda:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github.com
  IdentityFile ~/.ssh/github_deploy
EOF
git clone git@github.com:Metalverse-Software/Find_Customers.git /opt/find_customers
cd /opt/find_customers
```

## 5. Ortam dosyasını (.env) doldurun

```bash
cp .env.example .env
openssl rand -base64 32   # BETTER_AUTH_SECRET için
openssl rand -hex 24      # POSTGRES_PASSWORD için
nano .env
```

Değiştirilmesi gerekenler:

| Değişken | Değer |
| --- | --- |
| `APP_URL` | `https://findcustomers.io` |
| `DOMAIN` | `findcustomers.io` |
| `ACME_EMAIL` | Sertifika uyarıları için bir e-posta adresi |
| `POSTGRES_PASSWORD` | Ürettiğiniz uzun parola (`DATABASE_URL` satırındaki parolayı da aynı yapın) |
| `BETTER_AUTH_SECRET` | Ürettiğiniz değer |
| `RESEND_API_KEY` | Resend panelinden **yeni** anahtar |
| `EMAIL_FROM` | `"Müşteri Bulucu <info@findcustomers.io>"` |
| `REQUIRE_EMAIL_VERIFICATION` | `true` (Resend çalışıyorsa) |
| `ENABLE_DEMO_PROVIDER` | `false` (gerçek kullanımda örnek veriyi gizler) |
| `GOOGLE_PLACES_API_KEY` | Google anahtarı (varsa); anahtar girilince örnek mod kendiliğinden kapanır |
| `PRIVACY_*` | Aydınlatma metni için şirket unvanı, adres, KVKK e-postası, KEP adresi |

Gizli değerleri sohbete veya depoya yazmayın; yalnızca bu dosyada durur (`chmod 600 .env`).

## 6. Başlatın

```bash
cd /opt/find_customers
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.yml -f docker-compose.prod.yml ps
```

İlk derleme birkaç dakika sürer. `migrate` servisi veritabanını hazırlayıp çıkar ("exited (0)" normaldir). Ardından `https://findcustomers.io` açılmalı; sertifikayı Caddy ilk istekte alır.

Kontrol: `curl https://findcustomers.io/api/saglik?tam=1` → `{"ok":true,"database":true,"worker":true,...}`

İlk hesabı oluşturun (çalışma alanının Sahibi olursunuz). Başka kimsenin kendiliğinden kaydolmasını istemiyorsanız `.env` içinde `ALLOW_SIGNUP=false` yapıp `up -d` komutunu tekrarlayın; ekibi davetle eklersiniz.

## 7. Yedekler

- `backup` servisi her gece 03:00'te (İstanbul) `/opt/find_customers/backups/` altına sıkıştırılmış yedek alır, 14 günden eskileri siler (`BACKUP_HOUR`, `BACKUP_KEEP_DAYS`).
- Hemen yedek almak: `docker compose -f docker-compose.yml -f docker-compose.prod.yml exec backup bash /backup.sh once`
- **Sunucu dışına kopya** (önerilir, haftada bir): Windows PowerShell'de
  ```powershell
  scp -r root@<SUNUCU_IP>:/opt/find_customers/backups C:\Users\<KULLANICI>\Desktop\findcustomers-yedek
  ```
  Ayrıca hPanel → VPS → **Yedekler / Anlık görüntü** ile Hostinger'ın haftalık sunucu yedeğini açık tutun.
- Geri yükleme (mevcut veriyi değiştirir, onay ister):
  ```bash
  bash deploy/restore.sh backups/musteri_bulucu-20270101-0300.dump
  ```

## 8. İzleme

- Ücretsiz bir çalışma süresi izleyicisi (ör. UptimeRobot) ile `https://findcustomers.io/api/saglik?tam=1` adresini 5 dakikada bir kontrol ettirin. Veritabanı veya işçi durursa 503 döner ve e-posta alırsınız.
- Günlükler: `docker compose -f docker-compose.yml -f docker-compose.prod.yml logs -f --tail=200 web worker`
- Disk: `df -h` ve `du -sh /opt/find_customers/backups`
- Docker, sağlık kontrolü başarısız olan `web` konteynerini ve çöken servisleri kendiliğinden yeniden başlatır (`restart: unless-stopped`).

## 9. Güncelleme

Elle:

```bash
cd /opt/find_customers && git pull && docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Veritabanı değişiklikleri (`migrate`) her başlatmada kendiliğinden uygulanır.

### Otomatik yayın (isteğe bağlı)

`main` dalına gelen her değişiklik CI'dan (lint, tür denetimi, testler, derleme, uçtan uca testler) geçince sunucuya kendiliğinden yüklenebilir:

1. Sunucuda GitHub Actions için ayrı bir anahtar üretin ve yetkilendirin:
   ```bash
   ssh-keygen -t ed25519 -f ~/.ssh/gha_deploy -N "" -C "github-actions"
   cat ~/.ssh/gha_deploy.pub >> ~/.ssh/authorized_keys
   cat ~/.ssh/gha_deploy        # gizli anahtar: yalnızca GitHub Secrets'a yapıştırın
   ```
2. GitHub → depo → **Settings → Secrets and variables → Actions**:
   - Secrets: `VPS_HOST` = sunucu IP, `VPS_USER` = `root`, `VPS_SSH_KEY` = gizli anahtarın tamamı. (Farklıysa `VPS_PORT`, `APP_DIR`.)
   - Variables: `DEPLOY_ENABLED` = `true`
3. **Settings → Environments** altında `production` ortamı oluşur; isterseniz "Required reviewers" ile her yayını onaya bağlayabilirsiniz.

Yayın iş akışı sunucudaki kodu `origin/main` ile birebir eşitler (`git reset --hard`). `.env` ve `backups/` git dışında olduğu için etkilenmez; sunucuda koda elle değişiklik yapmayın.

## Sorun giderme

| Belirti | Ne yapmalı |
| --- | --- |
| Tarayıcı sertifika hatası veriyor | DNS'in sunucuyu gösterdiğini ve 80/443'ün açık olduğunu kontrol edin: `docker compose ... logs caddy` |
| `migrate` hata verdi | `docker compose ... logs migrate`; genellikle `.env` içindeki parola ile `DATABASE_URL` uyuşmuyordur |
| Derleme bellek yetmezliğiyle duruyor | Takas alanı açın (3. adım) |
| Aramalar "Sırada" kalıyor | İşçi çalışmıyor: `docker compose ... logs worker`, sonra `docker compose ... restart worker` |
| E-posta gitmiyor | `RESEND_API_KEY` ve `EMAIL_FROM` alan adının Resend'de doğrulandığını kontrol edin; anahtar yoksa e-postalar `web` günlüğüne yazılır |
