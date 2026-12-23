import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Dato, Tarjeta } from "@/components/ui/basicos";
import { fmtNum } from "@/lib/format";

export const metadata = { title: "Respaldos y recuperación" };

const Codigo = ({ children }: { children: string }) => <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{children}</pre>;

export default async function Respaldos() {
  await requerirPagina("admin.parametros");
  const [[db], archivos] = await Promise.all([
    prisma.$queryRaw<{ tamano: bigint; version: string }[]>`SELECT pg_database_size(current_database()) AS tamano, version() AS version`,
    prisma.archivo.aggregate({ _sum: { tamano: true }, _count: true }),
  ]);
  return (
    <>
      <Encabezado titulo="Respaldos y recuperación" descripcion="Procedimiento institucional de respaldo de la base de datos y de los archivos adjuntos" />
      <div className="mb-4 grid gap-4 md:grid-cols-3">
        <Tarjeta><Dato label="Tamaño de la base de datos">{fmtNum(Number(db.tamano) / 1048576)} MB</Dato></Tarjeta>
        <Tarjeta><Dato label="Archivos adjuntos">{fmtNum(archivos._count)} archivos · {fmtNum((archivos._sum.tamano ?? 0) / 1048576)} MB</Dato></Tarjeta>
        <Tarjeta><Dato label="Motor">{db.version.split(" on ")[0]}</Dato></Tarjeta>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta titulo="1. Respaldo diario automático">
          <p className="mb-2 text-sm text-slate-600">El script <code>scripts/backup.sh</code> genera un volcado comprimido de PostgreSQL (<code>pg_dump -Fc</code>) y un archivo <code>tar.gz</code> del directorio de adjuntos (<code>STORAGE_DIR</code>), con suma SHA-256 y rotación de respaldos antiguos. Prográmelo en el cron del servidor:</p>
          <Codigo>{`# /etc/cron.d/operix-respaldo
30 2 * * * operix /opt/operix-inventario/src/scripts/backup.sh >> /var/log/operix/backup.log 2>&1`}</Codigo>
          <p className="mt-2 text-sm text-slate-600">Copie diariamente el directorio de respaldos a un equipo o medio externo (otra sede, NAS institucional). Un respaldo que sólo existe en el mismo servidor no protege ante fallas de disco.</p>
        </Tarjeta>
        <Tarjeta titulo="2. Restauración">
          <p className="mb-2 text-sm text-slate-600">Detenga la aplicación y ejecute el script indicando el respaldo. Restaura la base y los adjuntos tras verificar la suma de control:</p>
          <Codigo>{`sudo systemctl stop operix-inventario
sudo -u operix /opt/operix-inventario/src/scripts/restore.sh /var/backups/operix/20260101-023000
sudo systemctl start operix-inventario`}</Codigo>
          <p className="mt-2 text-sm text-slate-600">Con Docker: <code>docker compose stop app</code>, luego <code>scripts/restore.sh</code> con las variables de conexión del contenedor <code>db</code>.</p>
        </Tarjeta>
        <Tarjeta titulo="3. Prueba de recuperación">
          <p className="text-sm text-slate-600">Al menos una vez por semestre, restaure el último respaldo en un servidor de pruebas, ingrese al sistema y verifique la ficha de un bien con adjuntos, el último proceso de depreciación y un kardex. Registre el resultado en el acta de control.</p>
        </Tarjeta>
        <Tarjeta titulo="4. Buenas prácticas">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
            <li>Los respaldos contienen datos personales: almacénelos cifrados y con acceso restringido.</li>
            <li>El archivo <code>.env</code> (secretos) no se incluye en el respaldo de datos: resguárdelo por separado.</li>
            <li>Antes de actualizar la versión del sistema, ejecute un respaldo manual.</li>
            <li>Detalle completo en <code>docs/INSTALACION.md</code>, sección «Respaldos». Si el sistema está en la nube (Neon y Cloudflare), <code>docs/RESPALDOS.md</code>.</li>
          </ul>
        </Tarjeta>
      </div>
    </>
  );
}
