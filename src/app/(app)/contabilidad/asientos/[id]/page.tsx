import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta } from "@/components/ui/basicos";
import { etiqueta, fmtCLP, fmtFecha, toNum } from "@/lib/format";

export default async function Asiento({ params }: { params: Promise<{ id: string }> }) {
  await requerirPagina("contabilidad.ver");
  const a = await prisma.asientoContable.findUnique({ where: { id: Number((await params).id) || 0 }, include: { lineas: { include: { cuenta: true, centroCosto: true }, orderBy: [{ debe: "desc" }, { id: "asc" }] }, activo: true } });
  if (!a) notFound();
  const debe = a.lineas.reduce((s, l) => s + toNum(l.debe), 0);
  const haber = a.lineas.reduce((s, l) => s + toNum(l.haber), 0);
  return (
    <>
      <Encabezado titulo={`Asiento N° ${a.numero}`} migas={<Link href="/contabilidad/asientos" className="link">Asientos</Link>} />
      <Tarjeta titulo={a.glosa} acciones={a.anulado ? <Badge valor="ANULADO" /> : <Badge color="verde">Vigente</Badge>}>
        <dl className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Dato label="Fecha">{fmtFecha(a.fecha)}</Dato><Dato label="Tipo">{etiqueta(a.tipo)}</Dato>
          <Dato label="Total">{fmtCLP(a.total)}</Dato>
          {a.activo && <Dato label="Bien"><Link className="link" href={`/activos/${a.activo.id}`}>{a.activo.codigo}</Link></Dato>}
        </dl>
        <div className="overflow-x-auto"><table className="tabla">
          <thead><tr><th>Cuenta</th><th>Centro de costo</th><th>Glosa</th><th className="text-right">Debe</th><th className="text-right">Haber</th></tr></thead>
          <tbody>
            {a.lineas.map((l) => <tr key={l.id}><td><span className="font-mono text-xs">{l.cuenta.codigo}</span> {l.cuenta.nombre}</td><td className="text-xs">{l.centroCosto?.nombre ?? "—"}</td><td className="text-xs">{l.glosa}</td><td className="text-right tabular-nums">{toNum(l.debe) ? fmtCLP(l.debe) : ""}</td><td className="text-right tabular-nums">{toNum(l.haber) ? fmtCLP(l.haber) : ""}</td></tr>)}
            <tr className="font-semibold"><td colSpan={3} className="text-right">Totales</td><td className="text-right tabular-nums">{fmtCLP(debe)}</td><td className="text-right tabular-nums">{fmtCLP(haber)}</td></tr>
          </tbody>
        </table></div>
      </Tarjeta>
    </>
  );
}
