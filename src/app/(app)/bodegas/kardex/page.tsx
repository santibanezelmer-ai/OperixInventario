import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Vacio } from "@/components/ui/basicos";
import { etiqueta, fmtCLP, fmtFecha, fmtNum, toNum } from "@/lib/format";

export const metadata = { title: "Kardex" };

export default async function Kardex({ searchParams }: { searchParams: Promise<{ bodega?: string; producto?: string }> }) {
  const u = await requerirPagina("bodegas.ver");
  const sp = await searchParams;
  const [bodegas, productos] = await Promise.all([
    prisma.bodega.findMany({ where: u.centros ? { centroCostoId: { in: u.centros } } : {}, orderBy: { codigo: "asc" } }),
    prisma.producto.findMany({ orderBy: { nombre: "asc" }, select: { id: true, codigo: true, nombre: true, unidad: true } }),
  ]);
  const bodegaId = Number(sp.bodega) || bodegas[0]?.id;
  const productoId = Number(sp.producto) || 0;
  const valida = bodegas.some((b) => b.id === bodegaId);
  const filas = valida && productoId ? await prisma.kardex.findMany({ where: { bodegaId, productoId }, orderBy: { id: "asc" }, include: { movimiento: { select: { numero: true, observacion: true } } }, take: 5000 }) : [];
  const prod = productos.find((p) => p.id === productoId);
  return (
    <>
      <Encabezado titulo="Kardex valorizado" descripcion="Historial de entradas y salidas con saldo y costo promedio ponderado" modulo="bodegas"
        acciones={filas.length > 0 && <><a className="btn-secundario" href={`/api/reportes/kardex?formato=xlsx&bodega=${bodegaId}&producto=${productoId}`}>Excel</a><a className="btn-secundario" href={`/api/reportes/kardex?formato=pdf&bodega=${bodegaId}&producto=${productoId}`}>PDF</a></>} />
      <form className="card card-body mb-4 flex flex-wrap gap-2">
        <select name="bodega" defaultValue={bodegaId ?? ""} className="input w-56">{bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}</select>
        <select name="producto" defaultValue={productoId || ""} className="input w-80" required><option value="">— Producto —</option>{productos.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.nombre}</option>)}</select>
        <button className="btn-secundario">Ver kardex</button>
      </form>
      <section className="card overflow-x-auto">
        {!productoId ? <Vacio texto="Seleccione bodega y producto" /> : filas.length === 0 ? <Vacio texto="Sin movimientos para este producto en la bodega" /> : (
          <table className="tabla">
            <thead><tr><th>Fecha</th><th>Documento</th><th>Tipo</th><th className="text-right">Entrada</th><th className="text-right">Salida</th><th className="text-right">Costo unit.</th><th className="text-right">Saldo</th><th className="text-right">Costo prom.</th><th className="text-right">Saldo valorizado</th></tr></thead>
            <tbody>{filas.map((k) => (
              <tr key={k.id}><td>{fmtFecha(k.fecha)}</td><td className="font-mono text-xs">{k.movimiento.numero}</td><td>{etiqueta(k.tipo)}</td>
                <td className="text-right tabular-nums">{toNum(k.entrada) ? fmtNum(k.entrada) : ""}</td><td className="text-right tabular-nums">{toNum(k.salida) ? fmtNum(k.salida) : ""}</td>
                <td className="text-right tabular-nums">{fmtCLP(k.costoUnitario)}</td><td className="text-right font-medium tabular-nums">{fmtNum(k.saldoCantidad)} {prod?.unidad}</td>
                <td className="text-right tabular-nums">{fmtCLP(k.saldoCostoProm)}</td><td className="text-right tabular-nums">{fmtCLP(k.saldoValor)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </>
  );
}
