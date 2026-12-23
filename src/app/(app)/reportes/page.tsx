import { FileSpreadsheet, FileText } from "lucide-react";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";
import { reportesDisponibles } from "@/lib/reportes";
import { Encabezado } from "@/components/ui/encabezado";
import { Vacio } from "@/components/ui/basicos";
import { etiqueta, MESES, periodoTexto } from "@/lib/format";
import { partesLocales } from "@/lib/zona";

export const metadata = { title: "Informes" };

const TIPOS_MOV = ["ALTA", "TRASLADO", "CAMBIO_RESPONSABLE", "CAMBIO_UBICACION", "BAJA", "DESTINO_FINAL", "PRESTAMO", "DEVOLUCION_PRESTAMO", "INGRESO_MANTENCION", "SALIDA_MANTENCION", "ACTUALIZACION"];
const ESTADOS: Record<string, string[]> = {
  prestamos: ["SOLICITADO", "APROBADO", "ENTREGADO", "ATRASADO", "DEVUELTO", "RECHAZADO", "ANULADO"],
  mantenciones: ["PROGRAMADA", "EN_CURSO", "COMPLETADA", "ANULADA"],
  solicitudes: ["PENDIENTE", "APROBADA", "ENTREGADA", "ENTREGA_PARCIAL", "RECHAZADA", "ANULADA"],
};

export default async function Reportes() {
  const u = await requerirPagina("reportes.ver");
  const lista = reportesDisponibles(u);
  const sc = u.centros ? { in: u.centros } : undefined;
  const [centros, responsables, procesos, campanas, bodegas, productos] = await Promise.all([
    prisma.centroCosto.findMany({ where: { activo: true, ...(sc ? { id: sc } : {}) }, orderBy: { codigo: "asc" } }),
    prisma.responsable.findMany({ where: { activo: true }, orderBy: { nombre: "asc" } }),
    prisma.procesoContable.findMany({ orderBy: [{ anio: "desc" }, { mes: "desc" }, { id: "desc" }], take: 60 }),
    prisma.campanaInventario.findMany({ orderBy: { id: "desc" }, take: 50 }),
    prisma.bodega.findMany({ where: { activa: true, ...(sc ? { centroCostoId: sc } : {}) }, orderBy: { nombre: "asc" } }),
    prisma.producto.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, select: { id: true, codigo: true, nombre: true } }),
  ]);
  const anioActual = partesLocales().anio;

  const campo = (clave: string, f: string) => {
    const sel = (name: string, label: string, ops: { v: string | number; t: string }[], vacio = "Todos") => (
      <label key={name} className="block"><span className="label">{label}</span><select name={name} className="input"><option value="">{vacio}</option>{ops.map((o) => <option key={o.v} value={o.v}>{o.t}</option>)}</select></label>
    );
    switch (f) {
      case "centro": return sel("centro", "Centro de costo", centros.map((c) => ({ v: c.id, t: `${c.codigo} — ${c.nombre}` })));
      case "responsable": return sel("responsable", "Responsable", responsables.map((r) => ({ v: r.id, t: r.nombre })));
      case "situacion": return sel("situacion", "Situación", ["VIGENTE", "EN_PRESTAMO", "EN_MANTENCION", "BAJA_SOLICITADA", "DADO_DE_BAJA"].map((s) => ({ v: s, t: etiqueta(s) })), "Vigentes (sin bajas)");
      case "tipo": return clave === "asientos" ? sel("tipo", "Tipo de asiento", ["ALTA", "DEPRECIACION", "CORRECCION_MONETARIA", "BAJA", "AJUSTE"].map((s) => ({ v: s, t: etiqueta(s) })))
        : clave === "movimientos-bodega" ? sel("tipo", "Tipo", ["ENTRADA", "SALIDA", "TRASPASO", "AJUSTE_POSITIVO", "AJUSTE_NEGATIVO"].map((s) => ({ v: s, t: etiqueta(s) })))
        : sel("tipo", "Tipo de movimiento", TIPOS_MOV.map((s) => ({ v: s, t: etiqueta(s) })));
      case "estado": return sel("estado", "Estado", (ESTADOS[clave] ?? []).map((s) => ({ v: s, t: s === "ATRASADO" ? "Atrasado" : etiqueta(s) })));
      case "destino": return sel("destino", "Destino final", ["DONACION", "REMATE", "RECICLAJE", "DESTRUCCION"].map((s) => ({ v: s, t: etiqueta(s) })));
      case "proceso": return sel("proceso", "Proceso contable", procesos.map((p) => ({ v: p.id, t: `${etiqueta(p.tipo)} ${periodoTexto(p.anio, p.mes)}${p.estado !== "PROCESADO" ? " (anulado)" : ""}` })), "Último procesado");
      case "campana": return sel("campana", "Campaña", campanas.map((c) => ({ v: c.id, t: `${c.codigo} — ${c.nombre}` })), "Última campaña");
      case "bodega": return sel("bodega", "Bodega", bodegas.map((b) => ({ v: b.id, t: b.nombre })), clave === "kardex" ? "— Seleccione —" : "Todas");
      case "producto": return sel("producto", "Producto", productos.map((p) => ({ v: p.id, t: `${p.codigo} — ${p.nombre}` })), "— Seleccione —");
      case "anio": return sel("anio", "Año", Array.from({ length: 8 }, (_, i) => ({ v: anioActual - i, t: String(anioActual - i) })));
      case "mes": return sel("mes", "Mes", MESES.map((m, i) => ({ v: i + 1, t: m })));
      case "critico": return <label key="critico" className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="critico" value="1" className="size-4" /> Sólo stock crítico</label>;
      case "desde": return <label key="desde" className="block"><span className="label">Desde</span><input type="date" name="desde" className="input" /></label>;
      case "hasta": return <label key="hasta" className="block"><span className="label">Hasta</span><input type="date" name="hasta" className="input" /></label>;
      default: return null;
    }
  };

  return (
    <>
      <Encabezado titulo="Informes" descripcion="Informes por centro, cuenta, responsable, clasificación, bodega, producto, stock, movimientos, depreciación, inventario físico, préstamos y bajas — exportables a Excel y PDF" modulo="reportes" />
      {lista.length === 0 ? <Vacio texto="Su rol no tiene acceso a informes" /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {lista.map((r) => (
            <form key={r.clave} action={`/api/reportes/${r.clave}`} method="get" target="_blank" className="card card-body flex flex-col gap-3">
              <div><h2 className="font-semibold">{r.titulo}</h2><p className="text-sm text-slate-500">{r.descripcion}</p></div>
              {r.filtros.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{r.filtros.map((f) => campo(r.clave, f))}</div>}
              <div className="mt-auto flex justify-end gap-2 pt-2">
                <button name="formato" value="xlsx" className="btn-secundario btn-sm"><FileSpreadsheet className="size-4" /> Excel</button>
                <button name="formato" value="pdf" className="btn-secundario btn-sm"><FileText className="size-4" /> PDF</button>
              </div>
            </form>
          ))}
        </div>
      )}
    </>
  );
}
