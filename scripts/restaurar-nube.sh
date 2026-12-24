#!/usr/bin/env bash
# Recupera las copias que genera respaldo-nube.sh. No borra ni reemplaza nada: la base sólo se restaura en una vacía
# y los adjuntos sólo se reponen si faltan. Guía completa: docs/RESPALDOS.md.
#   restaurar-nube.sh base ARCHIVO.dump.gpg    restaura en DESTINO_DATABASE_URL y cierra las sesiones copiadas
#   restaurar-nube.sh archivos DIRECTORIO      repone en APP_URL los adjuntos de los archivos-*.tar.gpg y los comprueba
# Variables: RESPALDO_CLAVE; DESTINO_DATABASE_URL (conexión directa del dueño); APP_URL y RESPALDO_TOKEN.
set -euo pipefail
umask 077
MODO="${1:?Indique base o archivos}"; ORIGEN="${2:?Indique la copia}"
: "${RESPALDO_CLAVE:?Defina RESPALDO_CLAVE}"
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
abrir() { gpg --batch --quiet --pinentry-mode loopback --passphrase-fd 3 --decrypt -o "$2" "$1" 3<<< "$RESPALDO_CLAVE"; }

if [[ "$MODO" == base ]]; then
  : "${DESTINO_DATABASE_URL:?Defina DESTINO_DATABASE_URL}"
  case "$DESTINO_DATABASE_URL" in *-pooler.*) echo "Use la conexión directa de Neon, sin -pooler" >&2; exit 1 ;; esac
  sql() { psql -X -q -v ON_ERROR_STOP=1 -At "$DESTINO_DATABASE_URL" "$@"; }
  [[ "$(sql -c "SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'")" == 0 ]] || { echo "La base de destino no está vacía. No se hizo ningún cambio." >&2; exit 1; }
  abrir "$ORIGEN" "$T/base.dump"
  # La copia incluye el esquema. RESTRICT impide borrarlo si contiene algo.
  sql -c "DROP SCHEMA IF EXISTS public RESTRICT"
  pg_restore --no-owner --no-privileges --exit-on-error --single-transaction --dbname="$DESTINO_DATABASE_URL" "$T/base.dump"
  # Las sesiones que estaban abiertas al hacer la copia no deben volver a valer.
  sql -c "DELETE FROM sesiones"
  sql -c "SELECT 'Base restaurada: ' || (SELECT count(*) FROM pg_tables WHERE schemaname='public') || ' tablas, ' || (SELECT count(*) FROM usuarios) || ' usuarios, ' || (SELECT count(*) FROM activos) || ' bienes, ' || (SELECT count(*) FROM archivos) || ' adjuntos registrados, ' || (SELECT count(*) FROM auditoria) || ' registros de auditoría'"
  echo "Falta: scripts/rol-aplicacion.sql, scripts/rol-respaldo.sql y sus contraseñas."
elif [[ "$MODO" == archivos ]]; then
  : "${APP_URL:?Defina APP_URL}" "${RESPALDO_TOKEN:?Defina RESPALDO_TOKEN}"
  # El token viaja por la entrada estándar para no aparecer en la lista de procesos.
  pedir() { curl -fsS --retry 3 --max-time 300 -K - "$@" <<< "header = \"Authorization: Bearer $RESPALDO_TOKEN\""; }
  : > "$T/lista"; DESDE=0
  while :; do
    pedir "$APP_URL/api/respaldo/archivos?desde=$DESDE" > "$T/l.json"
    [[ "$(jq '.archivos | length' "$T/l.json")" -gt 0 ]] || break
    jq -r '.archivos[] | [.rutaRelativa, .id, .sha256] | @tsv' "$T/l.json" >> "$T/lista"
    DESDE="$(jq '.archivos[-1].id' "$T/l.json")"
  done
  REPUESTOS=0; YA=0
  shopt -s nullglob
  # De a un paquete, para no necesitar espacio para todos a la vez.
  for p in "$ORIGEN"/archivos-*.tar.gpg; do
    rm -rf "$T/p"; mkdir "$T/p"; abrir "$p" "$T/a.tar"; tar -C "$T/p" --no-same-owner -xf "$T/a.tar"; rm "$T/a.tar"
    while IFS=$'\t' read -r ruta id sha; do
      f="$T/p/archivos/$ruta"; [[ -f "$f" && ! -L "$f" ]] || continue
      R="$(pedir -X PUT -H "Origin: $APP_URL" -H "Content-Type: application/octet-stream" --data-binary "@$f" "$APP_URL/api/respaldo/archivos/$id")" || { echo "No se pudo reponer el adjunto #$id" >&2; continue; }
      if [[ "$(jq -r .repuesto <<< "$R")" == true ]]; then REPUESTOS=$((REPUESTOS + 1)); else YA=$((YA + 1)); fi
    done < "$T/lista"
  done
  # Comprobación final: cada adjunto registrado se descarga y se compara, venga o no de la copia.
  MAL=0; TOTAL=0
  while IFS=$'\t' read -r _ id sha; do
    TOTAL=$((TOTAL + 1))
    [[ "$(pedir "$APP_URL/api/respaldo/archivos/$id" 2> /dev/null | sha256sum | cut -d' ' -f1)" == "$sha" ]] || { echo "Adjunto #$id: falta o está dañado" >&2; MAL=$((MAL + 1)); }
  done < "$T/lista"
  echo "Adjuntos repuestos: $REPUESTOS; ya estaban: $YA; comprobados: $((TOTAL - MAL)) de $TOTAL"
  [[ "$MAL" == 0 ]]
else echo "Modo desconocido: $MODO" >&2; exit 1; fi
