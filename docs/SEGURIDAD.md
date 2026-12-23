# Informe de seguridad — diciembre de 2026

Cambios hechos en la rama `claude/exciting-lovelace-xkbuy1`. **La aplicación no está publicada.** La base de Neon ya tiene la migración y el usuario limitado.

## Qué cambió

| Tema | Antes | Ahora |
|---|---|---|
| Cambio de contraseña | Las demás sesiones seguían abiertas | Se cierran todas; el navegador que hizo el cambio recibe un token nuevo |
| Intentos de ingreso | Contador por cuenta | Contadores por origen, atómicos, en la tabla `limites_ingreso` |
| Bloqueo | Afectaba a la cuenta completa | Afecta al origen que falla |
| Mensajes de ingreso | Distinguían cuentas bloqueadas o inactivas | Iguales exista o no la cuenta |
| Auditoría de fallos | Un registro por intento, sin tope | Los intentos ya bloqueados no se registran |
| Notificaciones | Una consulta por minuto y pestaña | Cada 5 minutos, sólo con la pestaña visible y en uso |
| Auditoría en PostgreSQL | Protegida contra UPDATE y DELETE | También contra TRUNCATE, con disparadores siempre activos |
| Usuario de la base | El dueño | Script para `operix_app`, con privilegios mínimos |
| Cabeceras | Sin CSP | CSP básica (`frame-ancestors`, `form-action`, `base-uri`, `object-src`) |
| Tamaño de las solicitudes en Cloudflare | Hasta 25 MB | Hasta 10 MB en subidas y 1 MB en el resto, rechazado antes de leer |

## Sesiones

- El cambio de contraseña y el cierre de sesiones ocurren en la misma transacción. Un ingreso simultáneo con la contraseña antigua tampoco sobrevive.
- Restablecer la contraseña desde Administración también cierra todas las sesiones de esa persona.
- «Cerrar sesión» termina sólo la sesión de ese navegador.

## Límites de ingreso

| Contador | Máximo | Ventana |
|---|---|---|
| Misma cuenta y misma dirección | 5 | 15 min |
| Misma cuenta desde un equipo conocido | 5 | 15 min |
| Cualquier cuenta desde la misma dirección | 30 | 15 min |
| Misma cuenta desde muchas direcciones | 50 | 1 h |
| Contraseña actual, al cambiarla | 5 | 15 min |

- Un **equipo conocido** es un navegador donde la persona ya ingresó. Recibe una cookie firmada, válida 180 días, que no da acceso: sólo le asigna un contador propio. Por eso un tercero no puede dejar a alguien sin entrar desde su equipo habitual.
- Los ingresos correctos no consumen cupo.
- El intento se cuenta antes de verificar la contraseña, así que muchas solicitudes simultáneas no eluden el límite.
- Administración › Usuarios muestra las cuentas con algún bloqueo y permite levantarlo.
- Los valores están en `src/lib/limites.ts`.
- En servidor propio la dirección llega por `X-Forwarded-For`, que nginx sobrescribe (`deploy/nginx.conf`). No exponga el puerto de la aplicación sin ese proxy.

## Notificaciones

- El sondeo se detiene con la pestaña oculta o tras 10 minutos sin actividad, y se reanuda al volver. Si el servidor falla, espacia los reintentos hasta 30 minutos.
- Las pestañas abiertas comparten el resultado.
- El sondeo no renueva la sesión: una pestaña olvidada ya no la mantiene viva.
- Una alerta diaria sin leer se actualiza en vez de repetirse, y sólo una solicitud a la vez genera alertas.

| Medición local | Antes | Ahora |
|---|---|---|
| Consultas del navegador en una hora de uso | 60 | 12 |
| En una hora con la pestaña oculta | 60 | 0 |
| Datos desde PostgreSQL por consulta | 8 KB | 0,14 KB |

## PostgreSQL

`scripts/rol-aplicacion.sql` crea `operix_app`: lee y escribe datos, pero no puede cambiar la estructura, vaciar tablas, crear roles ni omitir RLS. En `auditoria`, `movimientos_activo`, `kardex`, `cierres_eventos`, `asientos_lineas` y `procesos_detalle` sólo consulta y agrega. El dueño (`operix`) queda para migraciones y seed. `scripts/rol-respaldo.sql` crea `operix_respaldo`, de sólo lectura, para las copias.

Se conservan las 94 claves foráneas y las 21 restricciones CHECK. El esquema no usa políticas RLS: la autorización por rol y centro de costo se valida en el servidor, y no se modificó.

## Estado en Neon

El 23 de diciembre de 2026 se aplicó la migración y se creó `operix_app`, después de un snapshot (`antes-seguridad-20261223`) y un volcado. Los registros de auditoría previos quedaron idénticos. Se rotó también la contraseña del dueño.

Después de cada migración que agregue tablas, el dueño vuelve a ejecutar `scripts/rol-aplicacion.sql`; la contraseña de `operix_app` no cambia. El orden importa: si se publica una versión antes que su migración, el ingreso puede fallar.

## Pruebas

| Conjunto | Node.js, PostgreSQL 17.12 local | Workers, PostgreSQL 17.12 local | Workers, Neon (17.12, pooler) |
|---|---|---|---|
| Integración existente (73) | 73 correctas | 73 correctas | 73 correctas |
| Integración de seguridad (25) | 25 correctas | 25 correctas | 25 correctas |
| Unitarias (24) | 24 correctas | No aplica | No aplica |

La aplicación corrió siempre con `operix_app`, y Workers es `workerd` local, no la red de Cloudflare. En Neon se usó una base temporal, ya eliminada. También se comprobó que Workers valida el certificado TLS de PostgreSQL y rechaza uno no confiable. Para repetirlas, use una base vacía cuyo nombre contenga `test`, aplique migraciones, seed y `scripts/rol-aplicacion.sql`, indique la conexión de `operix_app` en `APP_DATABASE_URL` y ejecute `npm test` y `npm run test:integracion`.

## Riesgos pendientes

| Riesgo | Nivel | Qué falta |
|---|---|---|
| Respaldo automático preparado pero sin activar | Medio | Seguir la activación de `docs/RESPALDOS.md` |
| En el plan gratuito, solicitudes repetidas de un tercero agotan la cuota diaria y detienen el sistema hasta las 00:00 UTC | Medio | Aceptarlo, o poner reglas de Cloudflare con un dominio propio |
| Sin segundo factor de autenticación | Medio | Desarrollo aparte; prioritario para administradores |
| Ataque desde muchas direcciones contra una cuenta | Bajo | Puede hacer esperar hasta una hora a su dueño, sólo en un equipo nuevo; el administrador lo levanta. Un desafío como Turnstile lo reduciría |
| La CSP no restringe scripts | Bajo | Requiere un nonce por solicitud |
| El dueño de la base puede desactivar los disparadores | Bajo | Inherente a PostgreSQL: reservar esa credencial y copiar la auditoría fuera |
| Avisos de `npm audit` en dependencias | Bajo | No se encontró una vía de uso con datos de usuarios; revisar en cada actualización |
| Memoria con muchos ingresos simultáneos en Workers | Bajo | El cálculo ya no se intercala; falta medirlo en la red de Cloudflare |
| Repositorio público | Decisión | No contiene credenciales, pero expone el código y este informe. Se recomienda hacerlo privado |
