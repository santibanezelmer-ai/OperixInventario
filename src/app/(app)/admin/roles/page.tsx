import Link from "@/components/ui/enlace";
import { Plus } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { ApiButton, ModalForm } from "@/components/ui/formularios";
import { Campo } from "@/components/ui/campos";
import { MatrizPermisos } from "./matriz";

export const metadata = { title: "Roles y permisos" };

export default async function Roles({ searchParams }: { searchParams: Promise<{ rol?: string }> }) {
  await requerirPagina("admin.roles");
  const sp = await searchParams;
  const roles = await prisma.rol.findMany({ orderBy: { nombre: "asc" }, include: { permisos: { include: { permiso: true } }, _count: { select: { usuarios: true } } } });
  const sel = roles.find((r) => r.id === Number(sp.rol)) ?? roles[0];
  return (
    <>
      <Encabezado titulo="Roles y permisos" descripcion="Control de acceso basado en roles: cada permiso se valida también en el servidor"
        acciones={<ModalForm boton={<><Plus className="size-4" /> Nuevo rol</>} titulo="Nuevo rol" url="/api/admin/roles" exito="redirect:id:/admin/roles?rol=:id" ancho="max-w-lg">
          <Campo name="codigo" label="Código" required maxLength={40} placeholder="EJ: JEFE_BODEGA" pattern="[A-Za-z0-9_]{2,40}" />
          <Campo name="nombre" label="Nombre" required maxLength={100} />
          <Campo name="descripcion" label="Descripción" maxLength={300} />
        </ModalForm>} />
      <div className="grid gap-4 lg:grid-cols-4">
        <nav className="card h-fit p-2">
          {roles.map((r) => (
            <Link key={r.id} href={`/admin/roles?rol=${r.id}`} className={`block rounded-lg px-3 py-2 text-sm ${r.id === sel?.id ? "bg-marca-50 font-medium text-marca-700" : "hover:bg-slate-50"}`}>
              {r.nombre}<span className="block text-xs text-slate-500">{r.codigo} · {r._count.usuarios} usuario(s) · {r.permisos.length} permisos</span>
            </Link>
          ))}
        </nav>
        {sel && (
          <section className="card card-body lg:col-span-3">
            <div className="mb-4 flex items-center justify-between gap-2"><h2 className="font-semibold">{sel.nombre} <span className="font-mono text-xs text-slate-500">{sel.codigo}</span></h2>
              {!sel.sistema && sel.codigo !== "ADMIN" && sel._count.usuarios === 0 && <ApiButton url={`/api/admin/roles/${sel.id}`} method="DELETE" className="btn-fantasma btn-sm" confirmar={`¿Eliminar el rol ${sel.nombre}?`} exito="/admin/roles">Eliminar rol</ApiButton>}</div>
            <MatrizPermisos key={sel.id} id={sel.id} nombre={sel.nombre} descripcion={sel.descripcion} permisos={sel.permisos.map((p) => p.permiso.codigo)} bloqueado={sel.codigo === "ADMIN"} />
          </section>
        )}
      </div>
    </>
  );
}
