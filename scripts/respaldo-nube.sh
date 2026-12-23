#!/usr/bin/env bash
# Respaldo cifrado de la base y de los adjuntos cuando el sistema corre en Cloudflare y Neon. Lo usa
# .github/workflows/respaldo.yml. Los archivos resultantes sólo se abren con RESPALDO_CLAVE.
#   respaldo-nube.sh base DESTINO            volcado completo, probado restaurándolo en VERIFICACION_URL
#   respaldo-nube.sh archivos DESTINO DESDE  adjuntos con id mayor que DESDE
# Variables: RESPALDO_DATABASE_URL (usuario operix_respaldo, conexión directa), RESPALDO_CLAVE,
#            VERIFICACION_URL (base vacía y desechable), APP_URL, RESPALDO_TOKEN.
set -euo pipefail
umask 077
MODO="${1:?Indique base o archivos}"; DESTINO="${2:?Indique el directorio de destino}"
: "${RESPALDO_CLAVE:?Defina RESPALDO_CLAVE}"
[[ ${#RESPALDO_CLAVE} -ge 20 ]] || { echo "RESPALDO_CLAVE debe tener al menos 20 caracteres" >&2; exit 1; }
mkdir -p "$DESTINO"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT

cifrar() { # origen destino
  gpg --batch --yes --quiet --pinentry-mode loopback --passphrase-fd 3 --symmetric --cipher-algo AES256 --s2k-digest-algo SHA512 --s2k-count 65011712 -o "$2" "$1" 3<<< "$RESPALDO_CLAVE"
  gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt "$2" 3<<< "$RESPALDO_CLAVE" | cmp - "$1"
}

if [[ "$MODO" == base ]]; then
  : "${RESPALDO_DATABASE_URL:?Defina RESPALDO_DATABASE_URL}" "${VERIFICACION_URL:?Defina VERIFICACION_URL}"
  case "$RESPALDO_DATABASE_URL" in *-pooler.*) echo "Use la conexión directa de Neon, sin -pooler" >&2; exit 1 ;; esac
  export PGOPTIONS="-c default_transaction_read_only=on"
  pg_dump --format=custom --compress=9 --no-owner --no-privileges --schema=public --file="$T/base.dump" "$RESPALDO_DATABASE_URL"
  unset PGOPTIONS
  # Un respaldo que no se ha restaurado no es un respaldo.
  psql -q -v ON_ERROR_STOP=1 "$VERIFICACION_URL" -c "DROP SCHEMA IF EXISTS public CASCADE" > /dev/null
  pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$VERIFICACION_URL" "$T/base.dump"
  RESUMEN="SELECT (SELECT count(*) FROM pg_tables WHERE schemaname='public') || ' tablas, ' || (SELECT count(*) FROM usuarios) || ' usuarios, ' || (SELECT count(*) FROM activos) || ' bienes, ' || (SELECT count(*) FROM auditoria) || ' registros de auditoría'"
  R="$(psql -v ON_ERROR_STOP=1 -Atc "$RESUMEN" "$VERIFICACION_URL")"
  [[ "$(psql -v ON_ERROR_STOP=1 -Atc "SELECT count(*) FROM usuarios" "$VERIFICACION_URL")" -gt 0 ]] || { echo "La copia restaurada no tiene usuarios" >&2; exit 1; }
  S="$DESTINO/base-$(date -u +%Y%m%d-%H%M%S).dump.gpg"
  cifrar "$T/base.dump" "$S"
  echo "Base respaldada y restaurada de prueba: $R"
elif [[ "$MODO" == archivos ]]; then
  : "${APP_URL:?Defina APP_URL}" "${RESPALDO_TOKEN:?Defina RESPALDO_TOKEN}"
  DESDE="${3:?Indique desde qué id}"; HASTA="$DESDE"; N=0; mkdir "$T/archivos"
  # El token viaja por la entrada estándar para no aparecer en la lista de procesos.
  pedir() { curl -fsS --retry 3 --max-time 300 -K - "$APP_URL$1" <<< "header = \"Authorization: Bearer $RESPALDO_TOKEN\""; }
  while :; do
    pedir "/api/respaldo/archivos?desde=$HASTA" > "$T/lista.json"
    [[ "$(jq '.archivos | length' "$T/lista.json")" -gt 0 ]] || break
    while IFS=$'\t' read -r id ruta sha; do
      [[ "$ruta" =~ ^[0-9]{4}/[0-9]{2}/[0-9a-f-]{36}\.[a-z0-9]+$ ]] || { echo "Ruta inesperada en el archivo #$id" >&2; exit 1; }
      mkdir -p "$T/archivos/${ruta%/*}"
      # Un archivo dañado no detiene el respaldo de los demás, pero al final se informa como error.
      if pedir "/api/respaldo/archivos/$id" > "$T/archivos/$ruta" && [[ "$(sha256sum < "$T/archivos/$ruta" | cut -d' ' -f1)" == "$sha" ]]; then N=$((N + 1))
      else rm -f "$T/archivos/$ruta"; echo "$id" >> "$T/fallidos"; fi
      HASTA="$id"
    done < <(jq -r '.archivos[] | [.id, .rutaRelativa, .sha256] | @tsv' "$T/lista.json")
    # Paquetes de tamaño razonable; lo que quede se retoma en la próxima ejecución.
    [[ "$(du -sm "$T/archivos" | cut -f1)" -lt 1000 ]] || break
  done
  if [[ "$N" -gt 0 ]]; then tar -C "$T" -cf "$T/a.tar" archivos; cifrar "$T/a.tar" "$DESTINO/archivos-$DESDE-$HASTA.tar.gpg"; fi
  echo "Adjuntos respaldados: $N (ids $DESDE a $HASTA)"
  if [[ -s "$T/fallidos" ]]; then echo "Sin copia válida: $(paste -sd, "$T/fallidos")" | tee "$DESTINO/fallidos.txt" >&2; fi
else echo "Modo desconocido: $MODO" >&2; exit 1; fi
