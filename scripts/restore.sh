#!/usr/bin/env bash
# Restauración de OPERIX Inventario desde un respaldo generado por backup.sh.
# Uso: scripts/restore.sh /var/backups/operix/AAAAMMDD-HHMMSS
# IMPORTANTE: detenga la aplicación antes de restaurar. Reemplaza la base y los adjuntos actuales.
set -euo pipefail

ORIGEN="${1:?Indique el directorio del respaldo}"
ENV_FILE="${OPERIX_ENV_FILE:-/etc/operix/operix.env}"
if [[ -z "${DATABASE_URL:-}" && -r "$ENV_FILE" ]]; then
  set -a; # shellcheck disable=SC1090
  . "$ENV_FILE"; set +a
fi
: "${DATABASE_URL:?Defina DATABASE_URL}"
: "${STORAGE_DIR:?Defina STORAGE_DIR}"
PG_URL="$(sed -E 's/([?&])schema=[^&]*(&|$)/\1/; s/[?&]$//' <<< "${BACKUP_DATABASE_URL:-$DATABASE_URL}")"

[[ -f "$ORIGEN/base.dump" && -f "$ORIGEN/archivos.tar.gz" ]] || { echo "Respaldo incompleto en $ORIGEN" >&2; exit 1; }
echo "Verificando sumas de control..."
( cd "$ORIGEN" && sha256sum -c SHA256SUMS )

read -r -p "Se reemplazarán la base de datos y los archivos adjuntos actuales. Escriba RESTAURAR para continuar: " ok
[[ "$ok" == "RESTAURAR" ]] || { echo "Cancelado."; exit 1; }

echo "Restaurando base de datos..."
pg_restore --clean --if-exists --no-owner --no-privileges --single-transaction --dbname="$PG_URL" "$ORIGEN/base.dump"

echo "Restaurando archivos adjuntos..."
PADRE="$(dirname "$STORAGE_DIR")"
if [[ -d "$STORAGE_DIR" ]]; then
  mv "$STORAGE_DIR" "$STORAGE_DIR.antes-restauracion-$(date +%Y%m%d%H%M%S)"
fi
tar -C "$PADRE" -xzf "$ORIGEN/archivos.tar.gz"

echo "Restauración completada. El directorio de adjuntos anterior se conservó con sufijo .antes-restauracion-*; elimínelo cuando verifique el sistema."
