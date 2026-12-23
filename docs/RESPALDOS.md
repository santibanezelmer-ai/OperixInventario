# Respaldo y recuperación en la nube (Neon y R2)

Estrategia propuesta. **No hay respaldos automáticos activos todavía y no se ha ensayado ninguna restauración.** Para servidor propio, vea `docs/INSTALACION.md`.

## Frecuencia y retención

| Capa | Frecuencia | Retención | Plan Neon |
|---|---|---|---|
| Historial de Neon (volver a un instante) | Continuo | 6 horas en Free; hasta 7 días en Launch | Todos |
| Snapshot manual | Antes de cada migración | Hasta reemplazarlo (Free admite 1) | Todos |
| Snapshot programado | Diario | 35 días, el máximo de Neon | Sólo de pago |
| `pg_dump` cifrado fuera de Neon | Diario | 30 diarios y 12 mensuales | Todos |
| Copia del bucket R2 fuera de Cloudflare | Diaria | 30 días para lo borrado o reemplazado | — |

La copia externa es imprescindible en cualquier plan: el historial y los snapshots se pierden si se pierde el proyecto o la cuenta.

| Objetivo | Free | Launch |
|---|---|---|
| Pérdida máxima de datos | 24 h (minutos si se detecta antes de 6 h) | Minutos dentro de 7 días; después, 24 h |
| Tiempo de recuperación | 4 h | 2 h |

Los tiempos son metas, no mediciones: se confirman con el primer ensayo.

## Copia externa de la base

Se necesita `pg_dump` 17 o superior, el usuario dueño y la conexión **directa**, sin `-pooler`. El usuario `operix_app` no sirve, porque no lee el control de migraciones.

```bash
pg_dump --format=custom --compress=9 --no-owner --no-privileges --file=base.dump "$BACKUP_DATABASE_URL"
pg_restore --list base.dump > /dev/null && sha256sum base.dump > SHA256SUMS
```

- El archivo contiene datos personales y hashes de contraseñas: cífrelo antes de copiarlo (por ejemplo, con `age`) y guarde la clave en otro lugar.
- No lo genere desde GitHub Actions mientras el repositorio sea público.
- Vigile que exista un respaldo de las últimas 26 horas. Un respaldo que falla en silencio equivale a no tenerlo.

## Archivos adjuntos

La base guarda sólo la referencia; el contenido está en R2. Copie el bucket con una credencial de **sólo lectura** y **después** de la base: así todo adjunto citado en el volcado existe en la copia.

## Restauración

Nunca sobre la rama activa. Requiere autorización de quien administra el sistema.

1. **Detener el uso** y anotar la hora del incidente. No borre nada.
2. **Elegir el origen:** menos de 6 horas (o 7 días en Launch), el historial de Neon; más antiguo, un snapshot; si se perdió el proyecto, la copia externa.
3. **Recuperar en una rama nueva.**
   - Historial: crear una rama desde el instante previo al incidente.
   - Snapshot: Backup & Restore › **Multi-step restore**, que deja intacta la rama actual.
   - Copia externa: comprobar `SHA256SUMS`, crear una base vacía y usar `pg_restore --no-owner --no-privileges --single-transaction --exit-on-error`, sin `--clean`.
4. **Reaplicar permisos** con `scripts/rol-aplicacion.sql` y asignar la contraseña de `operix_app`. La copia externa no los incluye.
5. **Cerrar las sesiones recuperadas** vaciando `sesiones` en la rama nueva: el respaldo revive sesiones y contraseñas antiguas. Quien la haya cambiado después del respaldo debe cambiarla otra vez.
6. **Verificar** con la lista siguiente.
7. **Cambiar** el secreto `DATABASE_URL` hacia la rama nueva y conservar la anterior al menos 7 días.
8. **Registrar** hora, responsable, origen usado y datos que hubo que reingresar.

### Lista de verificación

- [ ] `npx prisma migrate status` no indica pendientes.
- [ ] Hay 94 claves foráneas, 21 restricciones CHECK y 4 disparadores activos.
- [ ] La cantidad de bienes, movimientos y registros de auditoría es la esperada.
- [ ] Se puede ingresar, abrir un bien con adjunto, el último proceso de depreciación y un kardex.
- [ ] Existen en R2 los archivos citados en `archivos`.

## Ensayo

Uno antes de entrar en producción y luego cada seis meses, en una rama temporal de Neon. Anote cuánto tomó y corrija los objetivos de este documento.

Fuente de los límites de Neon: [Backup & restore](https://neon.com/docs/guides/backup-restore) y [planes](https://neon.com/docs/introduction/plans), consultados en diciembre de 2026.
