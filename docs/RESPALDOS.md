# Respaldo y recuperación a costo $0

Diseño para Neon Free, Durable Objects y GitHub Free. **Todavía no está activo:** faltan los pasos 1, 3, 4 y 5 de la activación. El procedimiento está ensayado (ver [Ensayo](#ensayo)); falta su primera ejecución en GitHub. Para servidor propio, vea `docs/INSTALACION.md`.

| Capa | Frecuencia | Retención |
|---|---|---|
| Historial de Neon (volver a un instante) | Continuo | 6 horas |
| Snapshot manual de Neon (Free admite 1) | Antes de cada migración | Hasta reemplazarlo |
| Copia cifrada de la base en GitHub | Diaria, 07:23 UTC | 30 últimas y una mensual por 12 meses |
| Copia cifrada de los adjuntos en GitHub | Diaria, sólo los nuevos | Permanente |

La copia en GitHub es imprescindible: el historial y el snapshot se pierden si se pierde el proyecto o la cuenta. Se puede perder hasta un día de datos, o minutos si el problema se detecta antes de 6 horas.

## Cómo funciona

`.github/workflows/respaldo.yml` ejecuta `scripts/respaldo-nube.sh`: vuelca la base con un usuario de sólo lectura, **la restaura en una base desechable para comprobarla**, la cifra (AES-256) y la publica como archivo de una *release* privada. Los adjuntos se descargan por una ruta protegida con token y se compara su SHA-256. Si algo falla, GitHub avisa por correo.

El aviso «Sin copia válida» indica adjuntos dañados o perdidos y aparece una sola vez: la ejecución siguiente continúa desde el último id. Revise esos adjuntos ese mismo día.

## Activación

1. **Hacer privado el repositorio.** El proceso se niega a correr si es público.
2. Crear el usuario con `scripts/rol-respaldo.sql` y asignarle contraseña. *Hecho el 24-12-2026.*
3. En GitHub, Settings › Secrets and variables › Actions:
   - Secretos: `RESPALDO_DATABASE_URL` (conexión directa, usuario `operix_respaldo`, `sslmode=verify-full&sslrootcert=system`), `RESPALDO_CLAVE` (20 caracteres o más) y `RESPALDO_TOKEN` (el mismo de Cloudflare).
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

Los adjuntos salen en la misma estructura de carpetas que usa `STORAGE_DIR` en un servidor propio.

## Restauración

Nunca sobre la rama activa. Requiere autorización de quien administra el sistema.

1. **Detener el uso** y anotar la hora del incidente. No borre nada.
2. **Elegir el origen:** menos de 6 horas, el historial de Neon; más antiguo, un snapshot; si se perdió el proyecto, la copia externa.
3. **Recuperar en una rama nueva.**
   - Historial: crear una rama desde el instante previo al incidente.
   - Snapshot: Backup & Restore › **Multi-step restore**, que deja intacta la rama actual.
   - Copia externa: descifrarla, crear una base vacía y restaurar con:

     ```bash
     RESPALDO_CLAVE=... DESTINO_DATABASE_URL=... scripts/restaurar-nube.sh base base-AAAAMMDD-HHMMSS.dump.gpg
     ```

     Se niega a trabajar sobre una base con datos y cierra las sesiones copiadas.
4. **Reaplicar permisos** con `scripts/rol-aplicacion.sql` y `scripts/rol-respaldo.sql`, y asignar las contraseñas de `operix_app` y `operix_respaldo`. La copia externa no los incluye.
5. **Cerrar las sesiones recuperadas** vaciando `sesiones` en la rama nueva (`restaurar-nube.sh` ya lo hace): el respaldo revive sesiones y contraseñas antiguas. Quien la haya cambiado después del respaldo debe cambiarla otra vez.
6. **Cambiar** el secreto `DATABASE_URL` hacia la rama nueva y conservar la anterior al menos 7 días.
7. **Reponer los adjuntos** que falten, con todos los `archivos-*.tar.gpg` en una carpeta:

   ```bash
   RESPALDO_CLAVE=... RESPALDO_TOKEN=... APP_URL=https://... scripts/restaurar-nube.sh archivos CARPETA
   ```

   Repone sólo los que faltan, exige que el contenido coincida con el SHA-256 de la base y al final descarga y compara todos. Se puede repetir sin riesgo. Si la base se recuperó pero Cloudflare no perdió nada, igual conviene ejecutarlo: sirve de comprobación.
8. **Verificar** con la lista siguiente.
9. **Registrar** hora, responsable, origen usado y datos que hubo que reingresar.

### Lista de verificación

- [ ] `npx prisma migrate status` no indica pendientes.
- [ ] Hay 94 claves foráneas, 21 restricciones CHECK y 4 disparadores activos.
- [ ] La cantidad de bienes, movimientos y registros de auditoría es la esperada.
- [ ] Se puede ingresar, abrir un bien con adjunto, el último proceso de depreciación y un kardex.
- [ ] Se abren varios de los archivos citados en `archivos`.

## Ensayo

Cada seis meses, sobre sistemas vacíos. Anote cuánto tomó.

| Fecha | Qué se ensayó | Resultado |
|---|---|---|
| 24-12-2026 | Datos de prueba: base y adjuntos recuperados en una base y un almacén vacíos (`workerd`) | 51 tablas y 8.526 filas idénticas, sin contar `sesiones`; 10 de 10 adjuntos con el mismo SHA-256; ingreso, pantallas e informe correctos; 7 s |
| 24-12-2026 | Producción respaldada con `operix_respaldo` y restaurada en una base local | 51 tablas idénticas. Producción aún no tenía adjuntos |

Fuente de los límites de Neon: [Backup & restore](https://neon.com/docs/guides/backup-restore) y [planes](https://neon.com/docs/introduction/plans), consultados en diciembre de 2026.
