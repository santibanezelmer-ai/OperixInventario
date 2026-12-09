# Auditoría técnica — OPERIX Inventario

Fecha: 2026-12-03. Fuente de validación: texto literal de los apartados 3.1, 3.2 y 3.3 del requerimiento.

**Método.** Cada requisito se comprobó con la suite de integración `tests/integracion/sistema.test.ts`. La suite ejecuta operaciones reales por HTTP contra el servidor y verifica el resultado directamente en PostgreSQL: filas, saldos, asientos, auditoría y archivos. Además corren 13 pruebas unitarias de cálculo (`tests/*.test.ts`), el chequeo de tipos (`tsc --noEmit`) y el build de producción.

Lo que no puede ejecutarse en el equipo de desarrollo se marca **Pendiente de prueba**. Esto incluye Docker, nginx/HTTPS y `pg_dump`/`pg_restore`, que no están instalados en esa máquina.

Estados posibles: **Cumplido y comprobado** · **Parcialmente implementado** · **No implementado** · **Pendiente de prueba**.

## 3.1 Alcances

| # | Alcance | Estado | Evidencia / observación |
|---|---|---|---|
| 1 | Desarrollo y configuración de los módulos de inventario, préstamos y bodega | Cumplido y comprobado | Ver 3.2 y 3.3. Resultado de la suite: 73/73 pruebas de integración aprobadas (ver al final). |
| 2 | Instalación y configuración en el servidor del Servicio Local | Pendiente de prueba | `docker-compose.yml`, `Dockerfile`, `deploy/nginx.conf`, `deploy/systemd/*` y `docs/INSTALACION.md` se revisaron estáticamente. Falta instalarlos en el servidor Linux real. |
| 3 | Carga inicial de inventarios desde Excel (obligatoria) | Cumplido y comprobado | La funcionalidad faltaba y se implementó en esta auditoría: `src/lib/carga-inicial.ts`, `/api/carga-inicial/{bienes,existencias}` y la pantalla *Carga inicial Excel*. Pruebas: plantilla con hojas de referencia; validación fila a fila sin persistir; confirmación con errores → 422 sin grabar nada; permisos 403; archivo no xlsx → 400; carga válida con saldos de apertura (dep. acumulada), proveedor nuevo y documento; re-carga detecta códigos existentes; existencias con entrada valorizada y kardex; auditoría `CargaInicial`. |
| 4 | Capacitación presencial | Fuera del alcance del software | Actividad contractual: no se verifica en el código. |
| 5 | Entrega de material de apoyo | Parcialmente implementado | `README.md` y `docs/INSTALACION.md`, `docs/ARQUITECTURA.md` y este documento, más el módulo de videos tutoriales (3.3.11). No existe manual de usuario final. |
| 6 | Marcha blanca con datos reales | Pendiente de prueba | Requiere el servidor y los datos institucionales. |
| 7 | Soporte técnico post implementación sin costo | Fuera del alcance del software | Compromiso contractual. |
| 8 | Garantía de corrección de errores imputables al desarrollo | Fuera del alcance del software | Compromiso contractual. |

## 3.2 Especificaciones mínimas (excluyentes)

| # | Especificación | Estado | Evidencia |
|---|---|---|---|
| 1 | Altas de activo fijo y bienes controlables, con proveedor, documento de adquisición, valor, vida útil, ubicación y adjuntos | Cumplido y comprobado | Prueba «alta de 2 unidades (activo fijo) + 1 bien controlable no depreciable»: crea las filas, el movimiento ALTA y la auditoría. Validaciones: residual > valor rechazado; clasificación que no es de nivel 4 rechazada. Adjuntos foto, video y PDF guardados; firma falsa o extensión prohibida rechazadas. Observación: un bien controlable se registra con «Bien depreciable» desmarcado; no existe una etiqueta explícita «controlable». |
| 2 | Clasificador de al menos 3 niveles ligado a cuentas contables | Cumplido y comprobado | El clasificador tiene 4 niveles con cuentas de activo, depreciación y gasto heredadas; un 5.º nivel se rechaza. |
| 3 | Etiquetado con código de barras o QR, legible por teléfonos y tablets sin lector | Cumplido y comprobado | La página de etiquetas genera QR y Code128; la URL `/q/CÓDIGO` abre la ficha. La captura por cámara (ZXing) se probó en el smoke test del navegador. La lectura con un dispositivo físico queda para la marcha blanca. |
| 4 | Traslados entre centros de costo, cambio de responsable, solicitud de bajas y aprobación por el Encargado | Cumplido y comprobado | Pruebas: alcance por centro (otro centro no ve ni solicita); traslado solicitado por el jefe y aprobado por el Encargado; separación de funciones; cambio de responsable; baja sin resolución → 400 y con resolución → bien `DADO_DE_BAJA`. |
| 5 | Ficha individual con historial completo | Cumplido y comprobado | Historial ALTA → CAMBIO_RESPONSABLE → BAJA → DESTINO_FINAL. La ficha muestra documentos y adjuntos. El historial de movimientos y la auditoría son inmutables: UPDATE/DELETE se rechazan en PostgreSQL. |
| 6 | Depreciación y corrección monetaria con factores SII; asientos de depreciación, CM y bajas exportables a Excel | Cumplido y comprobado | Depreciación lineal en pesos enteros: 1.200.000 / 36 = 33.333; la última cuota absorbe el redondeo (prueba unitaria). Es correlativa: no se saltan meses (409). La CM se detiene si faltan factores y, con factores, calcula valor × %. Los asientos cuadran (debe = haber) y se exportan a xlsx. Los factores SII los ingresa el usuario; el sistema no los trae precargados. |
| 7 | Inventario físico con lectura móvil e informe de faltantes | Cumplido y comprobado | Campaña con lectura por URL de QR, repetidos, no registrados e informe de faltantes. |
| 8 | Bodegas: fungibles por familia, stock mínimo, entradas, salidas, traspasos y valorización | Cumplido y comprobado | Costo promedio ponderado (10×1.000 + 10×1.600 = 20×1.300). Traspasos al costo promedio; stock insuficiente → 409. Kardex: saldo = Σ entradas − Σ salidas = stock, y valor = cantidad × costo. Stock crítico visible en el informe. La valorización por costo promedio ponderado se ajusta a la normativa contable vigente (criterio a validar por contabilidad en la marcha blanca). |
| 9 | Informes: inventario por centro, cuenta, responsable y clasificación; bodega por centro de costo, producto y stock; exportación a Excel | Cumplido y comprobado | Todos los informes generan xlsx y PDF válidos; el contenido se verificó. Se agregó el informe «Consumo de bodega por centro de costo» y el filtro por centro en stock, que faltaban para «bodega por centro de costo». Las exportaciones quedan auditadas. |
| 10 | Seguridad: usuarios, perfiles por centro de costo y registro de transacciones | Cumplido y comprobado | Permisos validados en backend (403). Alcance por centro en bienes, movimientos, adjuntos y consultas. Contraseña temporal: la API devuelve 403 hasta cambiarla (corregido). Bloqueo tras 5 intentos (423). CSRF, cookies HttpOnly/SameSite, cabeceras de seguridad, ids/filtros inválidos → 400, inyección SQL sin efecto. Auditoría con usuario, acción y entidad. |
| 11 | Cierre mensual que impide modificar períodos procesados | Cumplido y comprobado | El cierre es correlativo. En un período cerrado se bloquean altas (incluida la carga Excel), edición de valores, movimientos de bodega y procesos (corregido: antes las altas y ediciones no respetaban el cierre). La reapertura exige permiso especial, motivo y resolución, y queda en bitácora. |
| 12 | Aplicación web sobre HTTPS instalable en el servidor del Servicio Local | Pendiente de prueba | nginx con TLS 1.2/1.3, redirección 80→443 y HSTS; cookies `Secure` con `APP_ENV=production`. Corregido: nginx ahora sobrescribe `X-Forwarded-For`, para que un cliente no pueda falsear la IP de auditoría. Falta probarlo en el servidor Linux con certificados reales. |

## 3.3 Funcionalidades técnicas adicionales

| # | Funcionalidad | Estado | Evidencia |
|---|---|---|---|
| 1 | Importación XML de altas desde factura electrónica | Cumplido y comprobado | Previsualización, importación, duplicado → 409, incorporación de la línea como bienes (IVA no recuperable como costo). XML con DOCTYPE/ENTITY (XXE) rechazado. |
| 2 | Clasificador de 4 niveles | Cumplido y comprobado | Ver 3.2.2. |
| 3 | Garantías con alertas de vencimiento | Cumplido y comprobado | Una garantía por vencer genera alerta mediante el proceso automático, que exige token. |
| 4 | Historial de mantenciones y reparaciones | Cumplido y comprobado | Mantención correctiva programada, iniciada y completada; queda en el historial del bien. |
| 5 | Préstamos: solicitud, entrega, devolución, agenda diaria y atrasos | Cumplido y comprobado | Ciclo completo; reservas cruzadas → 409; agenda diaria; préstamos atrasados en el informe. |
| 6 | Fotos y videos desde móviles en altas, traslados, préstamos y bajas | Cumplido y comprobado | Se agregó en esta auditoría: campo de captura en cada flujo, relación préstamo↔archivo y alcance por centro en los adjuntos de las solicitudes. Prueba: foto en traslado y en entrega de préstamo; video en la baja. |
| 7 | Consultas entre centros y Encargado dentro de los flujos de traslado y baja | Cumplido y comprobado | Se agregó en esta auditoría: consulta asociada a la solicitud y visible en `/movimientos/{id}`; otro centro → 403. |
| 8 | Destino final de bajas (donación, remate, reciclaje, destrucción) | Cumplido y comprobado | Destino registrado con fecha (no anterior a la baja) y acta; aparece en el historial. |
| 9 | Solicitudes de fungibles en línea, con anulación de pendientes | Cumplido y comprobado | Un centro solicita, anula una solicitud pendiente y otra se despacha parcialmente; el stock resultante se verificó. |
| 10 | Hasta 3 códigos de barra de proveedor por producto | Cumplido y comprobado | 3 aceptados; el 4.º se rechaza (también en la carga Excel). |
| 11 | Videos guía por proceso | Parcialmente implementado | El módulo funciona: un video se publica y cualquier usuario lo reproduce (prueba aprobada). **Falta producir y cargar los videos** de cada proceso. |

## Brechas encontradas y corregidas

1. **3.1** La carga inicial desde Excel no existía. Se implementó: plantillas, validación y confirmación todo-o-nada. La validación ahora informa todos los errores de cada fila.
2. **3.2.11** Altas y ediciones de valores ignoraban el cierre mensual.
3. **3.2.10** Un usuario con contraseña temporal podía operar la API.
4. **3.2.10** Los adjuntos de solicitudes de traslado/baja no validaban el centro de costo.
5. **3.3.6** No había captura de fotos/videos en traslados, bajas ni préstamos. Se agregó la migración aditiva `20261203010000_adjuntos_prestamos_consultas_flujo`.
6. **3.3.7** Las consultas no se vinculaban a las solicitudes de traslado/baja.
7. **3.2.9** No existía un informe de bodega por centro de costo.
8. **Seguridad de despliegue**: nginx concatenaba `X-Forwarded-For`, lo que permitía falsear la IP registrada.
9. **Documentación**: ARQUITECTURA.md afirmaba que las altas generan asiento, lo que es falso. Se corrigió.

## Riesgos y pendientes antes de producción

- **No apto para producción todavía**: falta probar en el servidor Linux la instalación Docker o systemd, HTTPS con certificados reales, y el respaldo y restauración (`scripts/backup.sh` / `restore.sh`) con `pg_dump`/`pg_restore`.
- Migración nueva `20261203010000_adjuntos_prestamos_consultas_flujo`: es aditiva y se aplica con `prisma migrate deploy`. Respalde antes de aplicarla.
- Carga Excel: si una fila no trae `codigo`, el sistema lo genera. Recargar el mismo archivo duplicaría esas filas. Use códigos en la carga o cargue cada archivo una sola vez (queda auditado).
- Videos tutoriales sin contenido (3.3.11).
- Factores SII de corrección monetaria: deben ingresarse cada año.
- Lectura de QR con teléfonos y tablets reales y valorización de bodega: validar en la marcha blanca.

## Resultados de verificación (2026-12-03, después de las correcciones)

| Verificación | Resultado |
|---|---|
| Integración (`npm run test:integracion`, base nueva `operix_test2`) | 73 / 73 aprobadas, 0 fallidas |
| Unitarias (`npm test`) | 13 / 13 aprobadas |
| Tipos (`npx tsc --noEmit`) | Sin errores |
| Build de producción (`npx next build`) | Correcto (código 0): 73 páginas generadas y `.next/standalone/server.js` creado. Trae 4 advertencias de Turbopack por acceso dinámico a archivos (`storage.ts`), acotadas con `outputFileTracingExcludes`. |
| Docker Compose, nginx/HTTPS, respaldo y restauración | Pendiente de prueba en el servidor Linux (herramientas no disponibles en el equipo de desarrollo) |

## Cómo repetir las pruebas

```bash
npm test                     # 13 pruebas unitarias de cálculo
npx tsc --noEmit
# Integración: base NUEVA cuyo nombre contenga "test", con migraciones y seed, y el servidor apuntando a ella
DATABASE_URL=postgresql://…/operix_test_N npx prisma migrate deploy && DATABASE_URL=… npx prisma db seed
DATABASE_URL=… STORAGE_DIR=/tmp/operix-test npx next dev -p 3000
DATABASE_URL=… OPERIX_URL=http://localhost:3000 npm run test:integracion
```
