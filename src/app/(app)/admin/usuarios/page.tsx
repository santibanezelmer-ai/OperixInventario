import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Vacio } from "@/components/ui/basicos";
import { ApiButton } from "@/components/ui/formularios";
import { fmtFechaHora } from "@/lib/format";
import { FormUsuario } from "./formularios";
import { correosBloqueados } from "@/lib/limites";

export const metadata = { title: "Usuarios" };

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const u = await requerirPagina("admin.usuarios");
  const { q } = await searchParams;
  const [usuarios, roles, centros] = await Promise.all([
    prisma.usuario.findMany({
      where: q ? { OR: [{ nombre: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }, { rut: { contains: q } }] } : {},
      orderBy: { nombre: "asc" }, include: { rol: { include: { permisos: { include: { permiso: true } } } }, centros: { include: { centroCosto: true } }, _count: { select: { sesiones: true } } },
    }),
    prisma.rol.findMany({ orderBy: { nombre: "asc" } }),
    prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" } }),
  ]);
  const opRoles = roles.map((r) => ({ value: r.id, label: r.nombre }));
  const opCentros = centros.map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }));
  const bloqueados = await correosBloqueados(usuarios.map((x) => x.email));
  return (
    <>
      <Encabezado titulo="Usuarios" descripcion="Cuentas de acceso, rol asignado y centros de costo autorizados" acciones={<FormUsuario roles={opRoles} centros={opCentros} />} />
      <form className="card card-body mb-4 flex gap-2"><input name="q" defaultValue={q} className="input w-72" placeholder="Nombre, correo o RUT" /><button className="btn-secundario">Buscar</button></form>
      <section className="card">
        {usuarios.length === 0 ? <Vacio /> : (
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>Usuario</th><th>Rol</th><th>Centros</th><th>Último acceso</th><th>Estado</th><th /></tr></thead>
            <tbody>{usuarios.map((x) => {
              const global = x.rol.permisos.some((p) => p.permiso.codigo === "acceso.global");
              const bloqueado = bloqueados.has(x.email);
              return (
                <tr key={x.id}>
                  <td><p className="font-medium">{x.nombre}{x.id === u.id && <span className="ml-1 text-xs text-slate-500">(usted)</span>}</p><p className="text-xs text-slate-500">{x.email}{x.rut && ` · ${x.rut}`}</p></td>
                  <td className="text-sm">{x.rol.nombre}</td>
                  <td className="max-w-xs text-xs">{global ? <Badge color="azul">Todos</Badge> : x.centros.length ? x.centros.map((c) => c.centroCosto.nombre).join(", ") : <span className="text-amber-700">Sin centros asignados</span>}</td>
                  <td className="text-sm">{fmtFechaHora(x.ultimoAcceso)}<span className="block text-xs text-slate-500">{x._count.sesiones} sesión(es) activa(s)</span></td>
                  <td>{!x.activo ? <Badge color="gris">Inactivo</Badge> : bloqueado ? <Badge color="rojo">Bloqueado</Badge> : x.debeCambiarClave ? <Badge color="ambar">Clave temporal</Badge> : <Badge color="verde">Activo</Badge>}</td>
                  <td><div className="flex flex-wrap justify-end gap-1">
                    <FormUsuario id={x.id} roles={opRoles} centros={opCentros} valores={{ nombre: x.nombre, email: x.email, rut: x.rut, rolId: x.rolId, activo: x.activo, centros: x.centros.map((c) => c.centroCostoId) }} />
                    <ApiButton url={`/api/admin/usuarios/${x.id}/clave`} motivo={{ etiqueta: "Nueva contraseña temporal (mín. 10 caracteres, con mayúsculas, minúsculas y números)", campo: "clave" }} confirmar={`Restablecer contraseña de ${x.nombre}`}>Restablecer clave</ApiButton>
                    {bloqueado && <ApiButton url={`/api/admin/usuarios/${x.id}/desbloquear`} confirmar="¿Desbloquear la cuenta?">Desbloquear</ApiButton>}
                    {x._count.sesiones > 0 && x.id !== u.id && <ApiButton url={`/api/admin/usuarios/${x.id}/sesiones`} className="btn-fantasma btn-sm" confirmar="¿Cerrar todas las sesiones de este usuario?">Cerrar sesiones</ApiButton>}
                  </div></td>
                </tr>
              );
            })}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}
