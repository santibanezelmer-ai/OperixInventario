# Arquitectura de OPERIX Inventario

## Vista general

```
Navegador (escritorio / móvil con cámara)
        │  HTTPS
      nginx  ── TLS, HSTS, límite de carga, cache de estáticos
        │  HTTP interno
  Next.js (Node 22) ── páginas React (Server Components) + API REST (/api/*)
        │  Prisma (consultas parametrizadas, transacciones)
   PostgreSQL ── datos, auditoría inmutable, restricciones CHECK
   STORAGE_DIR ── fotos, videos y documentos (fuera del directorio público)
```

Monolito modular: una sola aplicación desplegable, organizada por módulos funcionales. Las páginas leen datos en el servidor (no exponen la base al navegador) y todas las escrituras pasan por la API, que valida con zod, verifica permisos y alcance por centro, y registra auditoría dentro de la misma transacción.

## Estructura del código

| Ruta | Contenido |
| --- | --- |
| `prisma/schema.prisma` | Modelo de datos (≈45 tablas) |
| `prisma/migrations/` | Migraciones versionadas (incluye CHECK y triggers de inmutabilidad) |
| `prisma/seed.ts` | Permisos, roles base, parámetros y administrador inicial (idempotente) |
| `src/proxy.ts` | Redirige a `/login` las páginas sin cookie de sesión |
| `src/app/(auth)` | Ingreso y cambio de contraseña |
| `src/app/(app)` | Páginas de los 14 módulos |
| `src/app/api` | API REST por recurso (`route.ts` sólo exporta manejadores HTTP) |
| `src/lib` | Reglas de negocio: `auth`, `audit`, `periodos` (cierre), `contabilidad`, `calculos`, `bodega`, `activos`, `movimientos`, `prestamos`, `mantenciones`, `solicitudes`, `compras`, `dte`, `reportes`, `exportar`, `alertas`, `storage` |
| `src/components` | Componentes de interfaz reutilizables (formularios, tablas, modales, escáner, adjuntos) |
| `tests/` | Pruebas unitarias (`node:test`) |
| `deploy/`, `scripts/` | nginx, systemd, cron, respaldo y restauración |

## Seguridad

- **Contraseñas**: Argon2id (19 MiB, 2 iteraciones). Política: ≥ 10 caracteres combinando mayúsculas, minúsculas y números (≥ 12 para el administrador inicial). Bloqueo de 15 minutos tras 5 intentos fallidos, aplicado al origen y no a la cuenta (`src/lib/limites.ts`); misma respuesta y tiempo similar ante usuarios inexistentes. Detalle en [SEGURIDAD.md](SEGURIDAD.md).
- **Sesiones**: token aleatorio de 256 bits en cookie `HttpOnly`, `SameSite=Lax`, `Secure` en producción; en la base sólo se guarda su SHA-256. Expiración deslizante (`SESSION_HOURS`). Cambiar rol, desactivar, cambiar o restablecer la clave cierra las sesiones del usuario.
- **Autorización (RBAC)**: permisos atómicos (`src/lib/permisos.ts`) asignados a roles editables. Cada API llama a `requerirApi(permiso)`; las páginas a `requerirPagina`. El alcance por centro de costo (`verificarCentro`, filtros por `u.centros`) se aplica en servidor; el permiso `acceso.global` lo omite.
- **Segregación de funciones**: quien solicita un traslado o baja no puede aprobarlo (salvo el rol Administrador). Las bajas exigen N° de resolución.
- **CSRF**: toda solicitud que modifica datos debe tener `Origin` igual al host.
- **Archivos**: lista blanca de extensiones con verificación de firma (magic bytes), nombres aleatorios, almacenamiento fuera del sitio público y descarga sólo a través de `/api/archivos/:id` con control de permisos y centro, `nosniff` y CSP `sandbox`.
- **XML de facturas**: se rechazan `DOCTYPE`/`ENTITY` (XXE) y archivos > 5 MB.
- **Cabeceras**: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` (cámara sólo propia), HSTS.
- **Auditoría**: tabla `auditoria` de sólo inserción (triggers que impiden UPDATE, DELETE y TRUNCATE) con usuario, IP, agente, datos antes/después. El historial de movimientos de bienes también es inmutable.
- **Cierre mensual**: `asegurarPeriodoAbierto` bloquea altas (incluida la carga inicial Excel), edición de valores de bienes, movimientos de bodega, procesos contables y bajas en meses cerrados. La reapertura requiere un permiso separado, motivo y resolución, y queda en bitácora.

## Reglas contables

- **Depreciación**: lineal mensual sobre el valor actualizado menos el residual, por la vida útil restante; inicio configurable (mes siguiente o mes de adquisición). Los períodos se procesan en orden y sólo se anula el último proceso.
- **Corrección monetaria**: anual, con factores por mes de origen (saldo inicial y meses 1–12) que **ingresa el usuario** desde Contabilidad › Factores. Si falta un factor requerido, el proceso se detiene con error: el sistema nunca supone valores tributarios.
- **Asientos**: se generan automáticamente para depreciación, corrección monetaria y bajas (las altas no generan asiento; se registran contablemente por su documento de adquisición) usando las cuentas del clasificador (heredadas del nivel superior si el tipo no las define).
- **Bodegas**: costo promedio ponderado móvil; kardex con saldo de cantidad, costo y valor; bloqueo de filas `FOR UPDATE` para evitar condiciones de carrera; stock negativo impedido también por CHECK.
- **Compras**: el IVA se incorpora al costo si el parámetro `activos.iva_es_costo` es verdadero (organismos sin crédito fiscal).

## Integridad de datos

- Correlativos (códigos de bien, folios) atómicos con `INSERT … ON CONFLICT … RETURNING`.
- Restricciones CHECK: montos y cantidades no negativos, niveles 1–4 del clasificador, mes 0–12 de factores, etc.
- Índice de texto completo sobre bienes para búsquedas.

## Alertas

`generarAlertas()` crea notificaciones (deduplicadas por clave) para stock crítico, garantías por vencer, préstamos atrasados y mantenciones próximas, dirigidas a los usuarios con el permiso y centro correspondientes. Se ejecuta por cron (`POST /api/alertas/ejecutar` con `CRON_TOKEN`) y, como respaldo, al navegar si pasó más de una hora. Una alerta sin leer se actualiza en vez de repetirse.

## Pruebas

`npm test` ejecuta pruebas unitarias de los cálculos críticos (depreciación, corrección monetaria, costo promedio, RUT, lectura de DTE). `npm run typecheck` y `npm run build` validan tipos y compilación.
