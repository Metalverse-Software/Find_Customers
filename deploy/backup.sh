#!/usr/bin/env bash
# Daily PostgreSQL backup (custom format, compressed) into /backups, keeping BACKUP_KEEP_DAYS days.
#   bash /backup.sh once   -> one backup now
#   bash /backup.sh loop   -> run every day at BACKUP_HOUR (container entrypoint)
set -euo pipefail

backup_once() {
  local file="/backups/${PGDATABASE}-$(date +%Y%m%d-%H%M).dump"
  pg_dump --format=custom --compress=6 --no-owner --file="${file}.part"
  mv "${file}.part" "${file}"
  find /backups -name "${PGDATABASE}-*.dump" -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
  echo "[yedek] $(date '+%F %T') ${file} ($(du -h "${file}" | cut -f1))"
}

if [[ "${1:-once}" == "once" ]]; then
  backup_once
  exit 0
fi

echo "[yedek] her gün saat ${BACKUP_HOUR:-3}:00'te yedek alınacak, ${BACKUP_KEEP_DAYS:-14} gün saklanacak."
until pg_isready -q; do sleep 5; done
while true; do
  now=$(date +%s)
  next=$(date -d "today ${BACKUP_HOUR:-3}:00" +%s)
  (( next <= now )) && next=$(date -d "tomorrow ${BACKUP_HOUR:-3}:00" +%s)
  sleep $(( next - now ))
  backup_once || echo "[yedek] HATA: yedek alınamadı" >&2
done
