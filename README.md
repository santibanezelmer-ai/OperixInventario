# OPERIX Inventario

Sistema web institucional de gestión de inventario y activo fijo: bienes con ficha e historial completo, clasificador de 4 niveles con cuentas contables, etiquetas QR/código de barras con lectura por cámara, movimientos con aprobación, depreciación y corrección monetaria con asientos, inventario físico con captura móvil, bodegas de fungibles con kardex, compras con importación de factura electrónica (XML SII), préstamos, mantenciones y garantías, solicitudes en línea, informes Excel/PDF y administración con roles, auditoría y cierre mensual.

Se instala en un servidor Linux propio. No depende de servicios comerciales en la nube. Opcionalmente puede correr en Cloudflare Workers con PostgreSQL en Neon: ver [docs/CLOUDFLARE.md](docs/CLOUDFLARE.md).

## Tecnología

| Capa | Herramienta |
| --- | --- |
| Interfaz y API | Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4 |
| Base de datos | PostgreSQL 14+ con Prisma ORM (migraciones versionadas) |
| Seguridad | Argon2id, sesiones en base de datos con cookie httpOnly, RBAC validado en servidor, protección CSRF, auditoría inalterable |
| Documentos | exceljs (Excel), jsPDF + autotable (PDF), qrcode / bwip-js (etiquetas), ZXing (lectura por cámara), fast-xml-parser (DTE) |
| Despliegue | Docker Compose (PostgreSQL + app + nginx TLS) o systemd + nginx |

## Módulos

1. **Panel de control** — indicadores, alertas y accesos rápidos.
2. **Gestión de activos** — ficha del bien, historial de movimientos, contable, préstamos, mantenciones, auditoría, fotos, videos y documentos.
3. **Clasificador** — 4 niveles (grupo, clase, subclase, tipo) con cuentas de activo, depreciación y gasto, y vida útil.
4. **QR y códigos de barras** — etiquetas imprimibles, lector por cámara, acceso directo a la ficha.
5. **Movimientos** — traslados, cambios de responsable, solicitudes y aprobaciones, bajas con resolución y destino final.
6. **Contabilidad** — depreciación mensual, corrección monetaria con factores SII administrables (el sistema no trae factores predefinidos), asientos y exportación.
7. **Inventario físico** — campañas, captura móvil por QR, encontrados, faltantes, no registrados, diferencias e informes.
8. **Bodegas** — múltiples bodegas, familias, productos con hasta 3 códigos de barra de proveedor, entradas, salidas, traspasos, ajustes, stock mínimo, alertas, valorización y kardex.
9. **Compras** — proveedores, documentos, importación XML de factura electrónica e incorporación como bienes o existencias.
10. **Préstamos** — solicitud, aprobación, entrega, devolución, agenda diaria y atrasos.
11. **Mantenciones y garantías** — preventivas periódicas, correctivas, vencimientos, fotos y documentos.
12. **Solicitudes y consultas** — pedidos de fungibles en línea, anulación, despacho parcial, consultas al Encargado y comunicación entre centros, también vinculadas a solicitudes de traslado y baja.
13. **Informes** — por centro, cuenta, responsable, clasificación, ubicación, bodega, producto, stock, movimientos, depreciación, inventario físico, préstamos, bajas, mantenciones, solicitudes y auditoría, en Excel y PDF.
14. **Administración** — usuarios, roles y permisos, acceso por centro, datos maestros, parámetros, auditoría, cierre mensual con reapertura autorizada, videos tutoriales y procedimiento de respaldos.

**Carga inicial de inventarios (Excel)**: plantillas descargables de bienes y de existencias de bodega, validación fila a fila sin persistir nada y confirmación todo-o-nada (menú *Carga inicial Excel* o Bienes › Carga Excel).

## Inicio rápido (desarrollo)

Requisitos: Node.js 20.9+ y PostgreSQL 14+ (o la base embebida de desarrollo).

```bash
npm ci --ignore-scripts
cp .env.example .env            # ajustar DATABASE_URL, STORAGE_DIR=./.storage, APP_ENV=development
npm run db:dev                  # opcional: PostgreSQL embebido en el puerto 5433 (sólo desarrollo)
npx prisma migrate deploy && npx prisma generate
npm run db:seed                 # permisos, roles base, parámetros y administrador inicial
npm run dev
```

Pruebas y verificación:

```bash
npm test          # pruebas unitarias de cálculos (depreciación, CM, costo promedio, RUT, DTE)
# Pruebas de integración contra servidor + PostgreSQL. Requieren una base NUEVA cuyo nombre contenga "test"
# (migrate deploy + seed) y el servidor apuntando a ella. Ver docs/AUDITORIA.md.
DATABASE_URL=postgresql://…/operix_test OPERIX_URL=http://localhost:3000 npm run test:integracion
npm run typecheck
npm run build
```

## Producción

Vea [docs/INSTALACION.md](docs/INSTALACION.md) (Docker Compose o instalación directa con systemd + nginx, HTTPS, cron de alertas y respaldos) y [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) (diseño, seguridad y modelo de datos).
