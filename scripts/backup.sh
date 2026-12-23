#!/usr/bin/env bash
# Respaldo de OPERIX Inventario: base de datos PostgreSQL + archivos adjuntos.
# Variables (desde el entorno o /etc/operix/operix.env):
#   DATABASE_URL   cadena de conexión PostgreSQL
#   STORAGE_DIR    directorio de adjuntos
#   BACKUP_DIR     destino de los respaldos (por defecto /var/backups/operix)
#   BACKUP_KEEP_DAYS  días de retención (por defecto 30)
set -euo pipefail

ENV_FILE="${OPERIX_ENV_FILE:-/etc/operix/operix.env}"
if [[ -z "${DATABASE_URL:-}" && -r "$ENV_FILE" ]]; then
  set -a; # shellcheck disable=SC1090
  . "$ENV_FILE"; set +a
fi
: "${DATABASE_URL:?Defina DATABASE_URL}"
: "${STORAGE_DIR:?Defina STORAGE_DIR}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/operix}"
KEEP="${BACKUP_KEEP_DAYS:-30}"

# Si la aplicación usa operix_app, BACKUP_DATABASE_URL debe apuntar al usuario dueño.
# pg_dump no acepta el parámetro schema= de Prisma; el resto (sslmode, por ejemplo) se conserva
PG_URL="$(sed -E 's/([?&])schema=[^&]*(&|$)/\1/; s/[?&]$//' <<< "${BACKUP_DATABASE_URL:-$DATABASE_URL}")"
case "$PG_URL" in *-pooler.*) echo "Use la conexión directa de Neon, sin -pooler" >&2; exit 1 ;; esac
SELLO="$(date +%Y%m%d-%H%M%S)"
DESTINO="$BACKUP_DIR/$SELLO"
umask 077
mkdir -p "$DESTINO"

echo "[$(date -Is)] Respaldo en $DESTINO"
pg_dump --format=custom --compress=9 --no-owner --no-privileges --file="$DESTINO/base.dump" "$PG_URL"
tar -C "$(dirname "$STORAGE_DIR")" -czf "$DESTINO/archivos.tar.gz" "$(basename "$STORAGE_DIR")"
( cd "$DESTINO" && sha256sum base.dump archivos.tar.gz > SHA256SUMS )
echo "version=$(date -Is) host=$(hostname)" > "$DESTINO/INFO"

# Verificación básica: el volcado debe poder listarse
pg_restore --list "$DESTINO/base.dump" > /dev/null

# Rotación: elimina respaldos con más de $KEEP días (sólo directorios con formato de fecha)
find "$BACKUP_DIR" -mindepth 1 -maxdepth 1 -type d -name '20[0-9][0-9][01][0-9][0-3][0-9]-*' -mtime "+$KEEP" -print -exec rm -r -- {} +

echo "[$(date -Is)] Respaldo completado: $(du -sh "$DESTINO" | cut -f1)"
