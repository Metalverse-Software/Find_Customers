#!/usr/bin/env bash
# Restores a backup made by backup.sh. Run on the server from the project folder:
#   bash deploy/restore.sh backups/musteri_bulucu-20270101-0300.dump
# The web app and worker are stopped during the restore and started again afterwards.
set -euo pipefail
file="${1:?Kullanım: bash deploy/restore.sh backups/<dosya>.dump}"
[[ -f "$file" ]] || { echo "Dosya bulunamadı: $file" >&2; exit 1; }
compose="docker compose -f docker-compose.yml -f docker-compose.prod.yml"

read -r -p "Mevcut veritabanı '$file' ile DEĞİŞTİRİLECEK. Devam edilsin mi? (evet/hayır) " answer
[[ "$answer" == "evet" ]] || { echo "Vazgeçildi."; exit 0; }

$compose stop web worker
$compose exec -T postgres sh -c 'pg_restore --clean --if-exists --no-owner -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$file"
$compose start web worker
echo "Geri yükleme tamamlandı."
