# Instalación en servidor institucional

Dos alternativas equivalentes. Ambas dejan el sistema detrás de nginx con HTTPS y sin dependencias de servicios externos.

- **A. Docker Compose** (recomendada): PostgreSQL, aplicación y nginx en contenedores.
- **B. Instalación directa**: Node.js + PostgreSQL del sistema operativo, servicio systemd y nginx.

Requisitos mínimos: Linux x86_64 (Debian 12 / Ubuntu 22.04+ / RHEL 9), 2 vCPU, 4 GB RAM, 20 GB de disco más el espacio para fotos y videos adjuntos.

---

## A. Docker Compose

```bash
sudo apt install -y docker.io docker-compose-plugin git
git clone <repositorio-institucional> /opt/operix-inventario && cd /opt/operix-inventario
cp .env.example .env.production
```

Edite `.env.production`:

| Variable | Valor |
| --- | --- |
| `APP_ENV` | `production` (activa cookies `Secure`) |
| `APP_URL` | URL pública, p. ej. `https://inventario.institucion.cl` (va en los QR de las etiquetas) |
| `POSTGRES_PASSWORD` | clave larga aleatoria (`openssl rand -base64 32`) |
| `CRON_TOKEN` | `openssl rand -hex 32` |
| `ADMIN_EMAIL`, `ADMIN_NOMBRE`, `ADMIN_INITIAL_PASSWORD` | administrador inicial (clave ≥ 12 caracteres, se exige cambiarla al ingresar) |
| `TZ` | zona horaria institucional, p. ej. `America/Santiago` (define la fecha del día y el mes contable) |
| `MAX_UPLOAD_MB` | tamaño máximo de adjuntos (ajuste también `client_max_body_size` en `deploy/nginx.conf`) |

`DATABASE_URL` y `STORAGE_DIR` los define `docker-compose.yml`.

Certificados TLS: copie `fullchain.pem` y `privkey.pem` (institucionales o de Let's Encrypt) a `deploy/certs/`. Luego:

```bash
docker compose --env-file .env.production up -d --build
docker compose logs -f migrate     # migraciones + seed (termina con "Seed completado")
```

Ingrese a `https://<servidor>` con el administrador inicial. **Después del primer ingreso elimine `ADMIN_INITIAL_PASSWORD` de `.env.production`.**

Alertas automáticas (cron del anfitrión):

```cron
5 * * * * root . /opt/operix-inventario/.env.production && curl -fsSk -X POST -H "Authorization: Bearer $CRON_TOKEN" https://127.0.0.1/api/alertas/ejecutar
```

Actualizar a una nueva versión: **respalde primero** y luego `git pull && docker compose --env-file .env.production up -d --build` (el servicio `migrate` aplica las migraciones nuevas).

---

## B. Instalación directa (systemd)

### 1. Paquetes

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo bash -
sudo apt install -y nodejs postgresql nginx git
sudo useradd --system --home /opt/operix-inventario --shell /usr/sbin/nologin operix
sudo mkdir -p /opt/operix-inventario /var/lib/operix/archivos /var/backups/operix /var/log/operix /etc/operix
sudo chown -R operix:operix /opt/operix-inventario /var/lib/operix /var/backups/operix /var/log/operix
```

### 2. PostgreSQL

```bash
sudo -u postgres psql <<'SQL'
CREATE ROLE operix LOGIN PASSWORD 'CLAVE_LARGA_ALEATORIA';
CREATE DATABASE operix_inventario OWNER operix ENCODING 'UTF8' TEMPLATE template0;
SQL
```

Mantenga `listen_addresses = 'localhost'` en `postgresql.conf` y autenticación `scram-sha-256` en `pg_hba.conf`.

### 3. Variables de entorno

`/etc/operix/operix.env` (propietario `root:operix`, modo `640`):

```ini
APP_ENV=production
APP_URL=https://inventario.institucion.cl
TZ=America/Santiago
DATABASE_URL=postgresql://operix:CLAVE_LARGA_ALEATORIA@localhost:5432/operix_inventario?schema=public
STORAGE_DIR=/var/lib/operix/archivos
MAX_UPLOAD_MB=200
SESSION_HOURS=8
CRON_TOKEN=<openssl rand -hex 32>
BACKUP_DIR=/var/backups/operix
BACKUP_KEEP_DAYS=30
ADMIN_EMAIL=admin@institucion.cl
ADMIN_NOMBRE=Administrador del Sistema
ADMIN_INITIAL_PASSWORD=<clave inicial ≥ 12 caracteres>
```

### 4. Compilación, migraciones y datos iniciales

```bash
cd /opt/operix-inventario
sudo -u operix git clone <repositorio-institucional> src && cd src
sudo -u operix npm ci --ignore-scripts
sudo -u operix bash -c 'set -a; . /etc/operix/operix.env; set +a; npx prisma generate && npx prisma migrate deploy && npx prisma db seed && npx next build'
sudo -u operix rsync -a --delete --exclude '.env*' .next/standalone/ ../app/
sudo -u operix rsync -a .next/static ../app/.next/ && sudo -u operix rsync -a public ../app/
```

### 5. Servicio, nginx y tareas programadas

```bash
sudo cp deploy/systemd/operix-inventario.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now operix-inventario
sudo cp deploy/nginx.conf /etc/nginx/sites-available/operix
#   editar: upstream → 127.0.0.1:3000 y rutas ssl_certificate/ssl_certificate_key
sudo ln -s /etc/nginx/sites-available/operix /etc/nginx/sites-enabled/ && sudo nginx -t && sudo systemctl reload nginx
sudo cp deploy/systemd/operix-alertas.cron /etc/cron.d/operix-inventario
```

Los respaldos requieren `pg_dump`/`pg_restore` de la misma versión mayor de PostgreSQL (`postgresql-client`).

---

## Seguridad (lista de verificación)

- [ ] HTTPS obligatorio (nginx redirige 80 → 443; HSTS activo).
- [ ] `APP_ENV=production` (cookie de sesión `Secure`, `HttpOnly`, `SameSite=Lax`).
- [ ] `.env.production` / `/etc/operix/operix.env` con permisos 640 y fuera del repositorio.
- [ ] Cambiar la contraseña del administrador inicial y quitar `ADMIN_INITIAL_PASSWORD`.
- [ ] PostgreSQL sólo en localhost o red interna de Docker; usuario de base sin privilegios de superusuario. Recomendado: `operix_app` (`scripts/rol-aplicacion.sql`) para la aplicación, y `BACKUP_DATABASE_URL` con el usuario dueño para los respaldos.
- [ ] Firewall: sólo 80/443 (y SSH restringido).
- [ ] Respaldos diarios copiados fuera del servidor y prueba de restauración semestral.
- [ ] Revisar periódicamente Administración › Auditoría.

## Respaldos y restauración

`scripts/backup.sh` genera en `BACKUP_DIR/AAAAMMDD-HHMMSS/`: `base.dump` (pg_dump formato custom), `archivos.tar.gz` (adjuntos), `SHA256SUMS` e `INFO`; verifica el volcado y elimina respaldos con más de `BACKUP_KEEP_DAYS` días.

Restauración (con la aplicación detenida):

```bash
sudo systemctl stop operix-inventario
sudo -u operix /opt/operix-inventario/src/scripts/restore.sh /var/backups/operix/AAAAMMDD-HHMMSS
sudo systemctl start operix-inventario
```

Con Docker:

```bash
# respaldo
docker compose exec -T db pg_dump -U operix -Fc operix_inventario > base.dump
docker run --rm -v operix-inventario_archivos:/datos -v "$PWD":/destino debian:12 tar -C /datos -czf /destino/archivos.tar.gz .
# restauración
docker compose stop app
docker compose exec -T db pg_restore -U operix -d operix_inventario --clean --if-exists --no-owner < base.dump
docker run --rm -v operix-inventario_archivos:/datos -v "$PWD":/origen debian:12 tar -C /datos -xzf /origen/archivos.tar.gz
docker compose start app
```

## Ambientes

Use bases y directorios de adjuntos separados para `development`, `staging` y `production` (`APP_ENV` se muestra en la barra superior cuando no es producción). Nunca copie datos de producción a desarrollo sin anonimizarlos.

## Primeros pasos funcionales

1. Administración › Parámetros: nombre y RUT de la institución, cuentas de pérdida por baja y corrección monetaria.
2. Administración › Datos maestros: centros de costo, ubicaciones, responsables y plan de cuentas.
3. Clasificador: grupos, clases, subclases y tipos (nivel 4) con cuentas y vida útil.
4. Contabilidad › Factores: ingresar los factores de corrección monetaria publicados por el SII para cada año (el sistema no los trae precargados).
5. Administración › Usuarios y Roles: crear usuarios y asignar centros.
6. Carga inicial: menú *Carga inicial Excel* → descargar plantilla de bienes y de existencias, completar, **Validar** (no guarda nada) y **Confirmar carga** (todo o nada). Las fechas deben pertenecer a períodos abiertos.
7. Registrar nuevos bienes (Bienes › Nuevo, o desde Compras con XML), imprimir etiquetas y comenzar a operar.
