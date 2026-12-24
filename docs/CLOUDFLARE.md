# OPERIX Inventario a costo $0: Cloudflare, Neon y GitHub gratuitos

El mismo código corre en un servidor propio (Docker o systemd) y en Cloudflare. Esta guía cubre la segunda opción, sólo con planes gratuitos y sin registrar un medio de pago: al agotar una cuota el servicio rechaza solicitudes, no cobra.

**En producción desde el 24-12-2026:** https://operix-inventario.santibanez-elmer.workers.dev

Medido ese día en la red de Cloudflare, desde EE. UU. y con la base casi vacía:

| Qué | Resultado |
|---|---|
| CPU por solicitud en el Durable Object | Interrumpida a los 32,5 s |
| Memoria | 110 MB ocupados sin error |
| Viaje a la base en São Paulo | 120 ms |
| Pantallas | Mediana 1,2 s; máxima 3 s |
| Ingreso con contraseña, primera vez | 5 s |
| 12 visitas simultáneas | Hasta 7 s |
| Adjunto de 10 MB | Sube en 3,3 s y baja en 2 s, idéntico |

Las demás cifras de esta guía son de un equipo de pruebas con `workerd`, el motor de Workers.

## Arquitectura

| Pieza | Qué hace |
|---|---|
| Worker (`cloudflare/worker.ts`) | Recibe la solicitud, rechaza cuerpos demasiado grandes y la reenvía |
| Durable Object `Servidor` (uno) | Corre la aplicación completa y mantiene 5 conexiones a la base |
| Durable Object `Adjunto` (uno por archivo) | Guarda fotos y documentos |
| Neon | Base de datos, usuario limitado `operix_app` |
| Cron Trigger, 11:15 UTC | Alertas diarias |
| GitHub Actions | Respaldo diario cifrado ([RESPALDOS.md](RESPALDOS.md)) |

**Por qué un Durable Object.** Workers Free da 10 ms de CPU por solicitud; una pantalla usa 34 a 47 ms y un ingreso con contraseña 164 ms. Los Durable Objects, también gratuitos, documentan 30 s. Así Argon2id conserva sus parámetros. El límite de 30 s está en la [página de límites](https://developers.cloudflare.com/durable-objects/platform/limits/) y se comprobó en producción.

**Lo que se cede.** Es un solo servidor, probablemente en el este de EE. UU. Alcanza para una institución, no para miles de usuarios simultáneos.

**Alternativas descartadas.** Separar Pages y Workers no ayuda: las funciones de Pages gastan la misma cuota y CPU, y los archivos estáticos ya son gratuitos. R2 exige registrar un medio de pago y no está activado en la cuenta. El almacenamiento de objetos de Neon no existe en São Paulo.

## Límites gratuitos

Consultados en diciembre de 2026.

| Servicio | Límite | Qué significa aquí |
|---|---|---|
| Workers | 100.000 solicitudes al día, **compartidas con los demás Workers de la cuenta** | Unas 400 por usuario normal al día |
| Durable Objects | 100.000 solicitudes y 13.000 GB-s al día | Uno encendido 24 horas usa 11.059 GB-s |
| Durable Objects, espacio | 5 GB en total | La aplicación se detiene en 4,5 GB (`ALMACEN_MAX_MB`) |
| Memoria | 128 MB | Define los topes de la tabla siguiente |
| Neon | 100 CU-h al mes (400 h), 1 GB, 5 GB de transferencia al mes | La transferencia es el límite más ajustado |
| GitHub Actions | 2.000 minutos al mes en repositorios privados | El respaldo usa pocos minutos al día |

**Capacidad estimada:** 70 a 90 usuarios habituales al día y unos 60 a la vez. Con 100 a la vez, y la base en São Paulo, las pantallas demoraron 6 segundos. Con la base cerca del servidor, 200 a la vez respondieron en 0,1 segundos.

Cualquier persona puede agotar la cuota diaria con solicitudes repetidas; el sistema volvería a las 00:00 UTC. Es un riesgo propio de los planes gratuitos.

## Diferencias con el servidor propio

| Tema | En Cloudflare |
|---|---|
| Adjuntos | Hasta 10 MB cada uno. Las fotos se reducen en el navegador. Videos más grandes: con un enlace |
| Informes PDF | Hasta 1.500 filas (`PDF_MAX_FILAS`); el documento lo avisa |
| Informes Excel | Hasta 20.000 filas (`INFORME_MAX_FILAS`); sobre eso pide acotar con filtros |
| Carga desde Excel | 5.000 filas por archivo, igual que en servidor propio |
| Informes, cargas y subidas | De a uno a la vez; los demás esperan su turno |

Con la memoria limitada a 70 MB se ejecutaron sin caídas un Excel de 19.426 filas, un PDF de 1.500, una carga de 5.000 bienes y varias operaciones simultáneas. La depreciación de 24.426 bienes se probó con 90 MB.

- **Hora:** Workers trabaja en UTC; las fechas se calculan en la zona de `TZ` (`src/lib/zona.ts`).
- **Dirección del cliente:** se toma de `cf-connecting-ip`, que fija Cloudflare. De ella dependen los límites de ingreso.
- **`src/proxy.ts`:** sólo redirige al ingreso; la autorización se valida en cada página y ruta de la API.

## Consumo de Neon

El navegador consulta las notificaciones cada 5 minutos, sólo con la pestaña visible y en uso. Los enlaces no precargan páginas: abrir una pantalla pasó de hasta 26 solicitudes a 1. Neon se suspende tras 5 minutos sin consultas y sus 400 horas al mes equivalen a 13 horas diarias.

## Secretos

Nunca se guardan en el repositorio; sin ellos no se puede publicar. Están cargados en el Worker; se reemplazan en Settings → Variables and Secrets o con `npx wrangler secret put NOMBRE`.

- `DATABASE_URL`: conexión `-pooler` de Neon, usuario `operix_app` y `sslmode=verify-full`.
- `CRON_TOKEN` y `RESPALDO_TOKEN`: al menos 24 caracteres aleatorios, distintos entre sí.

`APP_URL` está en `vars` de `wrangler.jsonc` y **queda impresa en los códigos QR:** defina la dirección definitiva antes de imprimir etiquetas.

Las migraciones usan la conexión directa y el usuario dueño: `npx prisma migrate deploy`, antes de publicar la versión que las necesite.

## Probar y publicar

Cloudflare compila y publica desde GitHub (Workers Builds, 3.000 minutos gratuitos al mes). **Cada cambio que llega a la rama `claude/exciting-lovelace-xkbuy1` se publica solo**, salvo los que sólo tocan `docs/`, `tests/`, `.github/` o archivos `.md`. La rama se cambia en Cloudflare: Workers & Pages → operix-inventario → Settings → Builds.

La publicación usa la credencial de compilación que ya existía en la cuenta, «stockapp build token». Si se elimina, la aplicación sigue funcionando, pero no se podrá publicar hasta elegir otra en esa misma pantalla.

Antes de enviar un cambio: `npm test`, `npm run typecheck` y `npm run cf:build`. Después de publicar: comprobar ingreso, un adjunto y un informe.

Para volver atrás: `npx wrangler rollback`. No revierte la base de datos. **No elimine las clases `Servidor` ni `Adjunto` de `migrations`:** borrar `Adjunto` elimina los archivos guardados.
