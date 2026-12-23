# OPERIX Inventario en Cloudflare Workers + Neon

El mismo código corre en un servidor propio (Docker o systemd) y en Cloudflare Workers. Se usa Workers y no Pages, porque el adaptador OpenNext publica Next.js como un Worker con archivos estáticos.

| Función | Servidor propio | Cloudflare |
|---|---|---|
| Aplicación | Node.js | Worker `operix-inventario` (`wrangler.jsonc`) |
| Base de datos | PostgreSQL propio | Neon, secreto `DATABASE_URL` |
| Adjuntos | Carpeta `STORAGE_DIR` | Bucket R2 `operix-inventario-archivos` |
| Alertas | cron del servidor | Cron Trigger diario, 11:15 UTC |
| Conexión a la base | Un grupo compartido | Un cliente por solicitud |

## Requisitos de la cuenta

- **Plan Workers Paid.** El plan gratuito corta cada solicitud a los 10 ms de CPU, y sólo verificar una contraseña con Argon2id toma cerca de 100 ms.
- **R2 activado**, con el bucket `operix-inventario-archivos` creado y **sin acceso público**. Los archivos sólo se entregan a través de la aplicación, que revisa los permisos.

## Secretos

Nunca se guardan en el repositorio. Se cargan con `npx wrangler secret put NOMBRE` o en el panel de Cloudflare:

- `DATABASE_URL`: conexión de Neon con **Connection pooling activado** (`-pooler`).
- `CRON_TOKEN`: al menos 24 caracteres aleatorios.

`APP_URL` no es secreto: se agrega en `vars` de `wrangler.jsonc` cuando se conozca la dirección definitiva, porque queda impresa en los códigos QR.

Las migraciones usan la conexión **directa**, sin `-pooler`, y se ejecutan con `npx prisma migrate deploy` antes de publicar una versión que las necesite.

## Probar y publicar

`npm run cf:build` compila. `npm run cf:dev` corre el Worker en el equipo con las variables de `.dev.vars` y un R2 simulado. `npm run cf:deploy` **publica**.

## Diferencias que conviene conocer

- **Archivos de hasta 25 MB** en Cloudflare, por el límite de 128 MB de memoria. En servidor propio sigue siendo `MAX_UPLOAD_MB`.
- **Hora:** Workers trabaja en UTC. Las fechas del sistema se calculan en la zona de `TZ` (`src/lib/zona.ts`), no en la del servidor.
- **`src/proxy.ts`:** OpenNext considera experimental este tipo de middleware. Aquí sólo redirige al ingreso; la autorización se valida en cada página y ruta de la API.
- **Respaldos:** `scripts/backup.sh` es para servidor propio. En la nube hay que respaldar Neon y R2 por separado.
