# Auditoría y plan de migración: PostgreSQL local → Neon

Fecha: 2026-12-23. Estado: **no se usó.** El responsable confirmó que no había datos reales que recuperar, así que Neon se inició desde cero: migraciones al día, seed con 6 roles, 43 permisos y 10 parámetros, y un administrador con cambio de clave obligatorio.

El plan queda como referencia por si aparece una base local con datos. En ese caso hay que revisarlo, porque Neon ya no está vacío.

## 1. Qué está comprobado y qué falta

| Punto | Estado |
|---|---|
| Inventario de la base local real | **Pendiente.** Se obtiene ejecutando `scripts/auditar-db.mjs` en el equipo donde está la base |
| Relaciones y dependencias del modelo | Comprobado: 94 claves foráneas, sin dependencias circulares |
| Neon vacío | Comprobado: 0 filas en las 50 tablas |
| Estructura de Neon igual a la de las migraciones | Comprobado: columnas, índices, restricciones, enumeraciones y disparadores |
| Procedimiento de carga | Ensayado con datos de prueba de PostgreSQL 19 a 17, con un usuario sin superusuario. No se ha ensayado contra Neon |
| Detección de errores | Comprobado: se alteraron datos a propósito y la comparación los detectó |

## 2. Cómo obtener el inventario local

Con la base local encendida (`npm run db:dev`) y `DATABASE_URL` apuntando a ella:

```bash
node scripts/auditar-db.mjs --salida auditoria-local.json
```

Abre una transacción `READ ONLY` y no modifica la base. Informa cantidades por tabla, relaciones, huérfanos, secuencias, controles de negocio, totales y adjuntos en disco. El resultado no incluye nombres, correos, RUT ni claves.

La primera línea dice qué base se auditó, y la segunda qué otras bases hay en el servidor. `npm run db:dev` crea `operix_dev` y `operix_test`: hay que confirmar cuál contiene los datos reales.

Puede haber una tercera base, `operix_inventario_local`, en el puerto 5434, si se usó `docker-compose.local.yml`. Es otro servidor, así que se audita por separado.

> **No la encienda con `docker compose up` antes de migrar**: el servicio `migrate` ejecuta las migraciones y el seed al arrancar. Para encender sólo la base: `docker compose --env-file .env.local -f docker-compose.local.yml up -d db`.

## 3. Qué se migra

| Grupo | Tablas | Decisión |
|---|---|---|
| Usuarios y accesos | `usuarios`, `roles`, `permisos`, `roles_permisos`, `usuarios_centros_costo` | Migrar con sus id y hash de clave. Los usuarios conservan su contraseña |
| Sesiones | `sesiones` | **No migrar.** Todos vuelven a iniciar sesión |
| Establecimientos y maestros | `centros_costo`, `ubicaciones`, `responsables`, `proveedores`, `cuentas_contables`, `clasificaciones` | Migrar. No existe una tabla de establecimientos: el modelo los representa como centros de costo |
| Bodegas y productos | `bodegas`, `familias_producto`, `productos`, `productos_codigos_barra`, `stock_bodega`, `movimientos_bodega`, `movimientos_bodega_detalle`, `kardex`, `solicitudes_producto`, `solicitudes_producto_detalle` | Migrar juntas: el stock debe cuadrar con el kardex |
| Bienes y movimientos | `activos`, `movimientos_activo`, `solicitudes_movimiento`, `solicitudes_movimiento_detalle`, `prestamos`, `garantias`, `mantenciones` | Migrar |
| Documentos | `documentos_adquisicion`, `documentos_lineas`, `archivos`, `tutoriales` | Migrar. Los archivos en sí están en `STORAGE_DIR`, no en la base |
| Inventario físico | `campanas_inventario`, `campanas_centros`, `campanas_detalle`, `lecturas_inventario` | Migrar |
| Contabilidad | `factores_correccion`, `procesos_contables`, `procesos_detalle`, `asientos_contables`, `asientos_lineas`, `cierres_mensuales`, `cierres_eventos` | Migrar |
| Sistema | `auditoria`, `notificaciones`, `consultas`, `consultas_mensajes`, `parametros_sistema`, `correlativos` | Migrar. Sin `correlativos` se repetirían folios |
| Prisma | `_prisma_migrations` | No migrar: Neon ya tiene su registro |

Son 49 tablas. También hay que ajustar las secuencias de los id.

## 4. Dependencias y orden de carga

1. `campanas_inventario`, `centros_costo`, `cierres_mensuales`, `correlativos`, `cuentas_contables`, `factores_correccion`, `parametros_sistema`, `permisos`, `procesos_contables`, `proveedores`, `roles`
2. `bodegas`, `campanas_centros`, `cierres_eventos`, `clasificaciones`, `documentos_adquisicion`, `familias_producto`, `responsables`, `roles_permisos`, `ubicaciones`, `usuarios`
3. `auditoria`, `documentos_lineas`, `notificaciones`, `productos`, `solicitudes_movimiento`, `solicitudes_producto`, `usuarios_centros_costo`
4. `activos`, `movimientos_bodega`, `productos_codigos_barra`, `solicitudes_producto_detalle`, `stock_bodega`
5. `asientos_contables`, `campanas_detalle`, `consultas`, `garantias`, `kardex`, `lecturas_inventario`, `mantenciones`, `movimientos_activo`, `movimientos_bodega_detalle`, `prestamos`, `procesos_detalle`, `solicitudes_movimiento_detalle`
6. `archivos`, `asientos_lineas`, `consultas_mensajes`
7. `tutoriales`

- `clasificaciones` y `familias_producto` se referencian a sí mismas, así que cada una se carga en una sola instrucción.
- Hay **27 referencias sin clave foránea**, casi todas a usuarios (quién solicitó, aprobó o registró). PostgreSQL no las valida; el auditor sí. Por eso los id de usuario deben conservarse.

## 5. Procedimiento propuesto

1. **Detener la aplicación** y no ingresar más datos.
2. **Respaldar.** Con la base embebida: detener `npm run db:dev` y copiar la carpeta `~/.operix-inventario-devdb` completa. Copiar también `STORAGE_DIR` y `.env`. Volver a encender la base.
3. **Auditar el origen**: `auditoria-local.json`. Resolver lo marcado `REVISAR` antes de seguir.
4. **Auditar Neon vacío**, con su conexión directa en `.env.neon` (Git lo ignora), y comparar la estructura:

   ```bash
   node scripts/auditar-db.mjs --env .env.neon --salida auditoria-neon-antes.json
   ```

   ```bash
   node scripts/auditar-db.mjs --comparar auditoria-local.json auditoria-neon-antes.json --solo-estructura
   ```

5. **Cargar** con un script de Node, que se entregará al aprobar este plan:
   - lee el origen en una transacción de solo lectura;
   - se niega a continuar si el destino tiene datos;
   - inserta en el orden de la sección 4, conservando los id, y ajusta las secuencias;
   - usa una sola transacción en Neon: ante cualquier error no queda nada cargado.
6. **Auditar Neon después** y comparar. Debe responder `SIN DIFERENCIAS`:

   ```bash
   node scripts/auditar-db.mjs --env .env.neon --salida auditoria-neon-despues.json
   ```

   ```bash
   node scripts/auditar-db.mjs --comparar auditoria-local.json auditoria-neon-despues.json
   ```

7. **Repetir la auditoría local** y compararla con la primera, para confirmar que el origen no cambió durante la carga.
8. **Cambiar `DATABASE_URL`** a Neon y probar: ingreso, ficha de un bien con foto, stock, un informe y una alta de prueba si se acepta que quede registrada.

**Vuelta atrás:** restaurar el `.env` anterior. La base local queda intacta. Lo que se ingrese en Neon después del cambio no vuelve a la base local.

**No ejecutar el seed antes de migrar**: la carga exige un destino vacío. Después tampoco hace falta, porque roles, permisos, parámetros y administrador ya vienen en los datos.

## 6. Validaciones

| Validación | Criterio |
|---|---|
| Cantidad de filas por tabla | Igual en las 49 tablas |
| Huella del contenido por tabla | Igual, aunque cambie el orden físico |
| Estructura, enumeraciones, claves foráneas y migraciones | Iguales |
| Huérfanos en 94 claves foráneas | 0 |
| Huérfanos en 27 referencias sin clave foránea | 0, o los mismos que en el origen |
| Secuencias y correlativos | No menores al último id o folio usado |
| Stock contra kardex | Sin diferencias |
| Asientos contables | Debe = haber = total |
| Totales de bienes, depreciación, existencias y documentos | Iguales |
| Archivos adjuntos | Presentes y con el SHA-256 registrado |

## 7. Riesgos

| Riesgo | Nivel | Tratamiento |
|---|---|---|
| No se conoce aún el contenido local | Alto | Ejecutar la sección 2 antes de aprobar |
| Migrar la base equivocada (`operix_dev`, `operix_test` u otra) | Alto | Confirmar nombre y cantidades |
| La base embebida del proyecto es PostgreSQL 19 y Neon es 17 | Medio | No se copian archivos internos ni se usan volcados completos; se cargan sólo datos. Ensayado |
| El PostgreSQL embebido no incluye `pg_dump`, y `scripts/backup.sh` lo necesita | Medio | Respaldar copiando la carpeta de datos con la base detenida |
| Datos de prueba mezclados con reales | Medio | Decidirlo antes de migrar: `auditoria` y `movimientos_activo` no permiten borrar ni modificar filas |
| Adjuntos fuera de la base | Medio | Conservar `STORAGE_DIR`. Si la aplicación cambia de servidor, copiarlo también |
| La base local tiene cambios de estructura no incluidos en las migraciones | Medio | La comparación del paso 4 lo detecta |
| Plan gratuito de Neon: 1 GB por rama y 6 horas de historial | Medio | Revisar el tamaño en la auditoría y mantener respaldos propios |
| Datos personales (RUT, correos, claves cifradas) alojados en Brasil | Medio | Confirmar la autorización institucional antes de cargar datos reales |
| Procesos largos (depreciación, carga Excel) más lentos por la distancia a Neon | Medio | Medirlos después de migrar; tienen límites de 2 a 5 minutos |

## 8. Decisiones pendientes

1. Qué base local es la correcta.
2. Si los datos son reales o de prueba. Si son de prueba, puede convenir empezar vacío con el seed.
3. Si se migran el historial de auditoría y las notificaciones (recomendado: sí).
4. Si la institución autoriza guardar esos datos en Neon.
