import Link from "@/components/ui/enlace";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina, tiene } from "@/lib/auth";
import { opcionesActivo } from "@/lib/catalogos";
import { EXTENSIONES_ACEPTADAS } from "@/lib/storage";
import { Encabezado } from "@/components/ui/encabezado";
import { Badge, Dato, Tarjeta } from "@/components/ui/basicos";
import { Adjuntos } from "@/components/activos/adjuntos";
import { etiqueta, fmtCLP, fmtFecha, fmtNum, toNum } from "@/lib/format";
import { IncorporarActivo, IncorporarProductos } from "./incorporar";

export const metadata = { title: "Documento de adquisición" };

export default async function DocumentoPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requerirPagina("compras.ver");
  const id = Number((await params).id);
  if (!Number.isInteger(id)) notFound();
  const d = await prisma.documentoAdquisicion.findUnique({
    where: { id },
    include: { proveedor: true, lineas: { orderBy: { numeroLinea: "asc" }, include: { activos: { select: { id: true, codigo: true } } } }, archivos: { orderBy: { createdAt: "desc" } }, movimientos: { select: { id: true, numero: true, bodega: { select: { nombre: true } } } } },
  });
  if (!d) notFound();
  const puedeActivo = tiene(u, "activos.crear");
  const puedeBodega = tiene(u, "bodegas.operar");
  const pendientes = d.lineas.filter((l) => !l.procesada);
  const [opciones, bodegas, productos] = await Promise.all([
    puedeActivo && pendientes.length ? opcionesActivo(u) : null,
    puedeBodega && pendientes.length ? prisma.bodega.findMany({ where: { activa: true, ...(u.centros ? { centroCostoId: { in: u.centros } } : {}) }, orderBy: { nombre: "asc" } }) : [],
    puedeBodega && pendientes.length ? prisma.producto.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, include: { codigosBarra: true } }) : [],
  ]);
  const creador = d.creadoPorId ? await prisma.usuario.findUnique({ where: { id: d.creadoPorId }, select: { nombre: true } }) : null;

  return (
    <>
      <Encabezado titulo={`${etiqueta(d.tipo)} N° ${d.numero}`} descripcion={d.proveedor ? `${d.proveedor.razonSocial} · ${d.proveedor.rut}` : "Sin proveedor"} migas={<Link className="link" href="/compras">Compras</Link>} modulo="compras"
        acciones={puedeBodega && pendientes.length > 0 && bodegas.length > 0 && (
          <IncorporarProductos docId={d.id} bodegas={bodegas.map((b) => ({ value: b.id, label: b.nombre }))}
            productos={productos.map((p) => ({ value: p.id, label: `${p.codigo} — ${p.nombre} (${p.unidad})`, codigos: [p.codigo, ...p.codigosBarra.map((c) => c.codigo)] }))}
            lineas={pendientes.map((l) => ({ id: l.id, numeroLinea: l.numeroLinea, descripcion: l.descripcion, cantidad: toNum(l.cantidad), codigoItem: l.codigoItem }))} />
        )} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Tarjeta titulo="Datos del documento" className="lg:col-span-1">
          <dl className="grid grid-cols-2 gap-3">
            <Dato label="Fecha">{fmtFecha(d.fecha)}</Dato>
            <Dato label="Orden de compra">{d.ordenCompra ?? "—"}</Dato>
            <Dato label="Neto">{fmtCLP(d.montoNeto)}</Dato>
            <Dato label="Exento">{fmtCLP(d.montoExento)}</Dato>
            <Dato label="IVA">{fmtCLP(d.iva)}</Dato>
            <Dato label="Total">{fmtCLP(d.montoTotal)}</Dato>
            <Dato label="Origen">{d.origenXml ? "XML DTE" : "Ingreso manual"}</Dato>
            <Dato label="Registrado por">{creador?.nombre ?? "—"}</Dato>
          </dl>
          {d.observacion && <p className="mt-3 text-sm text-slate-600">{d.observacion}</p>}
          {d.movimientos.length > 0 && <div className="mt-3 text-sm"><p className="font-medium">Entradas a bodega</p>{d.movimientos.map((m) => <p key={m.id}>{m.numero} · {m.bodega.nombre}</p>)}</div>}
        </Tarjeta>
        <Tarjeta titulo={`Detalle (${d.lineas.length} líneas)`} className="lg:col-span-2" sinPadding>
          <div className="overflow-x-auto"><table className="tabla">
            <thead><tr><th>#</th><th>Descripción</th><th className="text-right">Cant.</th><th className="text-right">P. unitario</th><th className="text-right">Total</th><th>Estado</th></tr></thead>
            <tbody>{d.lineas.map((l) => (
              <tr key={l.id}>
                <td>{l.numeroLinea}</td>
                <td className="text-sm">{l.descripcion}{l.codigoItem && <span className="block text-xs text-slate-500">Cód. {l.codigoItem}</span>}
                  {l.activos.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{l.activos.slice(0, 12).map((a) => <Link key={a.id} href={`/activos/${a.id}`} className="link font-mono text-xs">{a.codigo}</Link>)}{l.activos.length > 12 && <span className="text-xs">+{l.activos.length - 12}</span>}</span>}</td>
                <td className="text-right">{fmtNum(l.cantidad)} {l.unidad}</td>
                <td className="text-right tabular-nums">{fmtCLP(l.precioUnitario)}</td>
                <td className="text-right tabular-nums">{fmtCLP(l.montoTotal)}</td>
                <td>{l.procesada ? <Badge color="verde">{l.destino === "ACTIVO" ? "Bienes" : "Bodega"}</Badge> : opciones ? <IncorporarActivo docId={d.id} linea={{ id: l.id, numeroLinea: l.numeroLinea, descripcion: l.descripcion, cantidad: toNum(l.cantidad) }} opciones={opciones} /> : <Badge color="ambar">Pendiente</Badge>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        </Tarjeta>
      </div>
      <Tarjeta titulo="Respaldos del documento" className="mt-4">
        <Adjuntos entidad="documento" entidadId={d.id} aceptar={`${EXTENSIONES_ACEPTADAS},.xml`} puedeEditar={tiene(u, "compras.gestionar")}
          archivos={d.archivos.map((f) => ({ id: f.id, nombre: f.nombreOriginal, categoria: f.categoria, mime: f.mime, tamano: f.tamano, descripcion: f.descripcion, fecha: fmtFecha(f.createdAt, false) }))} />
      </Tarjeta>
    </>
  );
}
