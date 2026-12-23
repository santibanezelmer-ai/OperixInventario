# Respaldo y recuperación a costo $0

Diseño para Neon Free, Durable Objects y GitHub Free. **Todavía no está activo.** El procedimiento se probó completo en un equipo de pruebas; falta ejecutarlo en GitHub. Para servidor propio, vea `docs/INSTALACION.md`.

| Capa | Frecuencia | Retención |
|---|---|---|
| Historial de Neon (volver a un instante) | Continuo | 6 horas |
| Snapshot manual de Neon (Free admite 1) | Antes de cada migración | Hasta reemplazarlo |
| Copia cifrada de la base en GitHub | Diaria, 07:23 UTC | 30 últimas y una mensual por 12 meses |
| Copia cifrada de los adjuntos en GitHub | Diaria, sólo los nuevos | Permanente |

La copia en GitHub es imprescindible: el historial y el snapshot se pierden si se pierde el proyecto o la cuenta. Se puede perder hasta un día de datos, o minutos si el problema se detecta antes de 6 horas.

## Cómo funciona

`.github/workflows/respaldo.yml` ejecuta `scripts/respaldo-nube.sh`: vuelca la base con un usuario de sólo lectura, **la restaura en una base desechable para comprobarla**, la cifra (AES-256) y la publica como archivo de una *release* privada. Los adjuntos se descargan por una ruta protegida con token y se compara su SHA-256. Si algo falla, GitHub avisa por correo.

## Activación

1. **Hacer privado el repositorio.** El proceso se niega a correr si es público.
2. Crear el usuario con `scripts/rol-respaldo.sql` y asignarle contraseña.
3. En GitHub, Settings › Secrets and variables › Actions:
   - Secretos: `RESPALDO_DATABASE_URL` (conexión directa, usuario `operix_respaldo`), `RESPALDO_CLAVE` (20 caracteres o más) y `RESPALDO_TOKEN` (el mismo de Cloudflare).
   - Variable: `APP_URL`.
4. Llevar el archivo a la rama principal: GitHub sólo programa tareas desde ahí.
5. Ejecutarlo a mano una vez y revisar el resultado.

**Guarde `RESPALDO_CLAVE` también fuera de GitHub**, en un gestor de contraseñas. Sin ella los respaldos no se pueden abrir.

## Abrir una copia

```bash
gpg --decrypt --output base.dump base-AAAAMMDD-HHMMSS.dump.gpg
```

```bash
gpg --decrypt archivos-DESDE-HASTA.tar.gpg | tar -x
```

Los adjuntos salen en la misma estructura de carpetas que usa `STORAGE_DIR` en un servidor propio. Reponerlos en Cloudflare requiere un proceso que todavía no existe.

## Restauración

Nunca sobre la rama activa. Requiere autorización de quien administra el sistema.

1. **Detener el uso** y anotar la hora del incidente. No borre nada.
2. **Elegir el origen:** menos de 6 horas, el historial de Neon; más antiguo, un snapshot; si se perdió el proyecto, la copia externa.
3. **Recuperar en una rama nueva.**
   - Historial: crear una rama desde el instante previo al incidente.
   - Snapshot: Backup & Restore › **Multi-step restore**, que deja intacta la rama actual.
   - Copia externa: descifrarla, crear una base vacía y usar `pg_restore --no-owner --no-privileges --single-transaction --exit-on-error`, sin `--clean`.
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
- [ ] Se abren varios de los archivos citados en `archivos`.

## Ensayo

Uno antes de entrar en producción y luego cada seis meses, en una rama temporal de Neon. Anote cuánto tomó y corrija los objetivos de este documento.

Fuente de los límites de Neon: [Backup & restore](https://neon.com/docs/guides/backup-restore) y [planes](https://neon.com/docs/introduction/plans), consultados en diciembre de 2026.
