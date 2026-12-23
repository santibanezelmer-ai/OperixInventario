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

- **Plan Workers Paid.** Ver la evidencia más abajo.
- **R2 activado**, con el bucket `operix-inventario-archivos` creado y **sin acceso público**. Los archivos sólo se entregan a través de la aplicación, que revisa los permisos.

## Por qué no alcanza Workers Free

El plan gratuito permite 10 ms de CPU por solicitud. Tolera excesos ocasionales, pero si son constantes corta la ejecución con el error 1102 ([límites](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)).

CPU medida el 2026-12-23 en `workerd`, el motor de Workers, en un equipo de pruebas de 2,1 GHz. Incluye unos 4 ms del servidor local. En la red de Cloudflare los valores variarán.

| Solicitud | CPU |
|---|---|
| Página de ingreso | 12 ms |
| Lista de notificaciones | 23 ms |
| Pantallas con sesión | 34 a 47 ms |
| Ingreso con contraseña | 164 ms |

Cambiar el algoritmo de contraseñas no lo resuelve. Argon2id toma 99 ms, PBKDF2 con 600.000 iteraciones 88 ms y scrypt 288 ms. Además, las pantallas superan el límite por sí solas.

`limits.cpu_ms` es 30000 (30 s): acota el gasto si una solicitud se descontrola.

## Consumo de Neon

El navegador consulta las notificaciones cada 5 minutos, sólo con la pestaña visible y en uso, en una sola consulta de 0,14 KB (antes, cada minuto y 8 KB). Neon se suspende tras 5 minutos sin consultas: de noche, o con las pestañas ocultas, la base puede descansar. Mientras alguien use el sistema seguirá activa.

## Secretos

Nunca se guardan en el repositorio. `wrangler.jsonc` los declara obligatorios: sin ellos no se puede publicar. En la primera publicación se envían junto con el código (`--secrets-file`); después se cambian con `npx wrangler secret put NOMBRE`.

- `DATABASE_URL`: conexión de Neon con **Connection pooling activado** (`-pooler`), el usuario limitado `operix_app`, no el dueño, y `sslmode=verify-full`.
- `CRON_TOKEN`: al menos 24 caracteres aleatorios.

`APP_URL` no es secreto y está en `vars` de `wrangler.jsonc`. **Queda impresa en los códigos QR:** defina la dirección definitiva antes de imprimir etiquetas. Si más adelante se usa un dominio propio, mantenga activa la dirección `workers.dev` para que las etiquetas anteriores sigan funcionando.

Las migraciones usan la conexión **directa**, sin `-pooler`, y el usuario dueño, y se ejecutan con `npx prisma migrate deploy` antes de publicar una versión que las necesite.

Neon está al día con las migraciones de esta rama (23 de diciembre de 2026). Vea [SEGURIDAD.md](SEGURIDAD.md).

## Probar y publicar

`npm run cf:build` compila. `npm run cf:dev` corre el Worker en el equipo con las variables de `.dev.vars` y un R2 simulado. `npm run cf:deploy` **publica**.

### Primera publicación

1. Activar Workers Paid y R2 en la cuenta.
2. Crear el bucket, sin acceso público: `npx wrangler r2 bucket create operix-inventario-archivos --location enam`.
3. `npm run cf:build` y `npx wrangler deploy --secrets-file ARCHIVO`, con un archivo fuera del repositorio que se borra al terminar.
4. Comprobar ingreso, cambio de la contraseña temporal, carga y descarga de un adjunto, y la CPU y memoria en el panel.
5. Definir en Cloudflare un límite de gasto de Workers.

Para volver atrás: `npx wrangler rollback`. No revierte la base de datos.

## Diferencias que conviene conocer

- **Archivos de hasta 25 MB** en Cloudflare, por el límite de 128 MB de memoria. En servidor propio sigue siendo `MAX_UPLOAD_MB`.
- **Hora:** Workers trabaja en UTC. Las fechas del sistema se calculan en la zona de `TZ` (`src/lib/zona.ts`), no en la del servidor.
- **`src/proxy.ts`:** OpenNext considera experimental este tipo de middleware. Aquí sólo redirige al ingreso; la autorización se valida en cada página y ruta de la API.
- **Respaldos:** `scripts/backup.sh` es para servidor propio. En la nube se respaldan Neon y R2 por separado: vea [RESPALDOS.md](RESPALDOS.md).
- **Dirección del cliente:** se toma de `cf-connecting-ip`, que fija Cloudflare. De ella dependen los límites de ingreso.
- **Contraseñas:** Argon2id se calcula de corrido, para que varios ingresos simultáneos no sumen memoria (límite de 128 MB).
