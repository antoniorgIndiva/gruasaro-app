#!/usr/bin/env bash
# Copia diaria de la base de datos. Programar con cron:
#   15 3 * * * /opt/gruasaro/deploy/backup.sh >> /var/log/gruasaro-backup.log 2>&1
# Después hay que subir la carpeta backups/ a un almacenamiento externo
# (por ejemplo Object Storage de OVH en otra región, con rclone).
set -euo pipefail
cd "$(dirname "$0")/.."
source .env
FECHA=$(date +%F)
mkdir -p backups
docker compose exec -T db pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > "backups/db-$FECHA.dump"
docker run --rm -v gruasaro_archivos:/datos:ro -v "$PWD/backups:/salida" alpine \
  tar -czf "/salida/archivos-$FECHA.tar.gz" -C /datos .
# Conservar 14 días en local
find backups -type f -mtime +14 -delete
echo "Copia $FECHA terminada"
