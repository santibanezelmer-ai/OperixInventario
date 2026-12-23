import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { puedeVerConsulta } from "@/lib/solicitudes";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Tarjeta } from "@/components/ui/basicos";
import { ApiForm, ApiButton } from "@/components/ui/formularios";
import { CampoArea } from "@/components/ui/campos";
import { etiqueta, fmtFechaHora } from "@/lib/format";

export const metadata = { title: "Consulta" };

export default async function ConsultaPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("consultas.usar");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const c = await prisma.consulta.findUnique({ where: { id }, include: { mensajes: { orderBy: { createdAt: "asc" } }, centroOrigen: true, centroDestino: true, activo: { select: { id: true, codigo: true, descripcion: true } }, solicitudMov: { select: { id: true, numero: true, tipo: true } } } });
  if (!c || !puedeVerConsulta(u, c)) notFound();
  const autores = new Map((await prisma.usuario.findMany({ where: { id: { in: c.mensajes.map((m) => m.autorId) } }, select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
  return (
    <>
      <Encabezado titulo={c.asunto} descripcion={`${c.numero} · ${c.tipo === "CONSULTA_INVENTARIO" ? "Consulta al Encargado de Inventario" : "Comunicación entre centros"} · ${c.centroOrigen?.nombre ?? "—"} → ${c.centroDestino?.nombre ?? "Encargado"}`}
        migas={<Link className="link" href="/consultas">Consultas</Link>} modulo="consultas"
        acciones={<>{c.solicitudMov && <Link className="btn-secundario" href={`/movimientos/${c.solicitudMov.id}`}>Ver solicitud {c.solicitudMov.numero}</Link>}{c.activo && <Link className="btn-secundario" href={`/activos/${c.activo.id}`}>Ver bien {c.activo.codigo}</Link>}
          {c.estado !== "CERRADA" && <ApiButton url={`/api/consultas/${c.id}`} body={{ cerrar: true, mensaje: "" }} className="btn-secundario" confirmar="¿Cerrar la consulta?">Cerrar consulta</ApiButton>}</>} />
      <div className="mb-3"><Badge valor={c.estado}>{etiqueta(c.estado)}</Badge></div>
      <div className="space-y-3">
        {c.mensajes.map((m) => (
          <div key={m.id} className={`card card-body max-w-3xl ${m.autorId === u.id ? "ml-auto border-marca-200 bg-marca-50/40" : ""}`}>
            <p className="mb-1 text-xs text-slate-500"><span className="font-medium text-slate-700">{autores.get(m.autorId) ?? "Usuario"}</span> · {fmtFechaHora(m.createdAt)}</p>
            <p className="whitespace-pre-line text-sm">{m.mensaje}</p>
          </div>
        ))}
      </div>
      {c.estado !== "CERRADA" && (
        <Tarjeta titulo="Responder" className="mt-4 max-w-3xl">
          <ApiForm url={`/api/consultas/${c.id}`} textoBoton="Enviar mensaje" extra={{ cerrar: false }}>
            <CampoArea name="mensaje" label="Mensaje" required maxLength={4000} rows={4} />
          </ApiForm>
        </Tarjeta>
      )}
    </>
  );
}
