"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2, Plus, ScanLine, Loader2 } from "lucide-react";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";
import { Modal } from "@/components/ui/modal";
import { Escaner } from "@/components/escaner/escaner";
import { fmtCLP, hoyISO } from "@/lib/format";

type Op = { value: number; label: string };
interface Prod { id: number; codigo: string; nombre: string; unidad: string; barras: string[] }
interface Linea { productoId: number; cantidad: string; costoUnitario: string }
const TIPOS = [
  { value: "ENTRADA", label: "Entrada (compra / recepción)" }, { value: "SALIDA", label: "Salida (entrega a centro de costo)" },
  { value: "TRASPASO", label: "Traspaso entre bodegas" }, { value: "AJUSTE_POSITIVO", label: "Ajuste positivo de inventario" }, { value: "AJUSTE_NEGATIVO", label: "Ajuste negativo de inventario" },
];

export function MovimientoBodegaForm({ bodegas, todasBodegas, centros, proveedores, documentos, productos, inicial }: {
  bodegas: Op[]; todasBodegas: Op[]; centros: Op[]; proveedores: Op[]; documentos: Op[]; productos: Prod[]; inicial?: { tipo?: string; documentoId?: number; proveedorId?: number; lineas?: Linea[] };
}) {
  const router = useRouter();
  const toast = useToast();
  const [tipo, setTipo] = useState(inicial?.tipo ?? "ENTRADA");
  const [lineas, setLineas] = useState<Linea[]>(inicial?.lineas?.length ? inicial.lineas : [{ productoId: 0, cantidad: "", costoUnitario: "" }]);
  const [escanear, setEscanear] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const porBarra = useMemo(() => { const m = new Map<string, Prod>(); for (const p of productos) { m.set(p.codigo.toUpperCase(), p); for (const b of p.barras) m.set(b, p); } return m; }, [productos]);
  const conCosto = tipo === "ENTRADA" || tipo === "AJUSTE_POSITIVO";
  const total = lineas.reduce((s, l) => s + (Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0), 0);
  const set = (i: number, k: keyof Linea, v: string | number) => setLineas((ls) => ls.map((l, j) => (j === i ? { ...l, [k]: v } : l)));

  const agregarPorCodigo = (codigo: string) => {
    const p = porBarra.get(codigo.trim()) ?? porBarra.get(codigo.trim().toUpperCase());
    if (!p) return toast("error", `No hay un producto con el código ${codigo}`);
    setLineas((ls) => {
      const i = ls.findIndex((l) => l.productoId === p.id);
      if (i >= 0) return ls.map((l, j) => (j === i ? { ...l, cantidad: String((Number(l.cantidad) || 0) + 1) } : l));
      const vacias = ls.filter((l) => l.productoId !== 0);
      return [...vacias, { productoId: p.id, cantidad: "1", costoUnitario: "" }];
    });
    toast("exito", `${p.nombre} agregado`);
  };

  const enviar = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = {
      tipo, bodegaId: fd.get("bodegaId"), bodegaDestinoId: fd.get("bodegaDestinoId") ?? "", centroCostoDestinoId: fd.get("centroCostoDestinoId") ?? "",
      proveedorId: fd.get("proveedorId") ?? "", documentoId: fd.get("documentoId") ?? "", fecha: fd.get("fecha"), observacion: fd.get("observacion"),
      items: lineas.filter((l) => l.productoId).map((l) => ({ productoId: l.productoId, cantidad: l.cantidad, costoUnitario: conCosto ? l.costoUnitario : null })),
    };
    setEnviando(true);
    try { const r = await llamarApi<{ mensaje: string }>("/api/bodegas/movimientos", { body }); toast("exito", r.mensaje); router.push("/bodegas/movimientos"); router.refresh(); }
    catch (err) { toast("error", (err as Error).message); } finally { setEnviando(false); }
  };

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div className="card card-body grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label><span className="label">Tipo de movimiento *</span><select className="input" value={tipo} onChange={(e) => setTipo(e.target.value)}>{TIPOS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select></label>
        <label><span className="label">{tipo === "TRASPASO" ? "Bodega de origen *" : "Bodega *"}</span><select name="bodegaId" className="input" required><option value="">— Seleccione —</option>{bodegas.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select></label>
        <label><span className="label">Fecha *</span><input type="date" name="fecha" className="input" required defaultValue={hoyISO()} /></label>
        {tipo === "TRASPASO" && <label><span className="label">Bodega de destino *</span><select name="bodegaDestinoId" className="input" required><option value="">— Seleccione —</option>{todasBodegas.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select></label>}
        {tipo === "SALIDA" && <label><span className="label">Centro de costo receptor</span><select name="centroCostoDestinoId" className="input"><option value="">— Seleccione —</option>{centros.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select></label>}
        {tipo === "ENTRADA" && <>
          <label><span className="label">Proveedor</span><select name="proveedorId" className="input" defaultValue={inicial?.proveedorId ?? ""}><option value="">—</option>{proveedores.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select></label>
          <label><span className="label">Documento de adquisición</span><select name="documentoId" className="input" defaultValue={inicial?.documentoId ?? ""}><option value="">—</option>{documentos.map((b) => <option key={b.value} value={b.value}>{b.label}</option>)}</select></label>
        </>}
        <label className="sm:col-span-2 lg:col-span-3"><span className="label">Observación {tipo.startsWith("AJUSTE") && "* (justificación)"}</span><input name="observacion" className="input" maxLength={500} required={tipo.startsWith("AJUSTE")} /></label>
      </div>

      <div className="card">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <h2 className="card-titulo">Detalle de productos</h2>
          <div className="flex gap-2">
            <button type="button" className="btn-secundario btn-sm" onClick={() => setEscanear(true)}><ScanLine className="size-3.5" /> Escanear</button>
            <button type="button" className="btn-secundario btn-sm" onClick={() => setLineas((l) => [...l, { productoId: 0, cantidad: "", costoUnitario: "" }])}><Plus className="size-3.5" /> Línea</button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="tabla">
            <thead><tr><th className="min-w-72">Producto</th><th className="w-32">Cantidad</th>{conCosto && <th className="w-40">Costo unitario {tipo === "AJUSTE_POSITIVO" && "(opc.)"}</th>}{conCosto && <th className="text-right">Subtotal</th>}<th className="w-10" /></tr></thead>
            <tbody>{lineas.map((l, i) => (
              <tr key={i}>
                <td><select className="input" value={l.productoId || ""} onChange={(e) => set(i, "productoId", Number(e.target.value))} required><option value="">— Producto —</option>{productos.map((p) => <option key={p.id} value={p.id}>{p.codigo} — {p.nombre} ({p.unidad})</option>)}</select></td>
                <td><input className="input" type="number" min="0.001" step="any" required value={l.cantidad} onChange={(e) => set(i, "cantidad", e.target.value)} /></td>
                {conCosto && <td><input className="input" type="number" min="0" step="any" required={tipo === "ENTRADA"} value={l.costoUnitario} onChange={(e) => set(i, "costoUnitario", e.target.value)} placeholder={tipo === "AJUSTE_POSITIVO" ? "Costo promedio" : ""} /></td>}
                {conCosto && <td className="text-right tabular-nums">{fmtCLP((Number(l.cantidad) || 0) * (Number(l.costoUnitario) || 0))}</td>}
                <td><button type="button" className="btn-fantasma btn-sm text-red-600" onClick={() => setLineas((ls) => ls.filter((_, j) => j !== i))} aria-label="Quitar"><Trash2 className="size-3.5" /></button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {conCosto && <p className="border-t border-slate-100 px-4 py-3 text-right text-sm">Total: <b>{fmtCLP(total)}</b></p>}
        {!conCosto && <p className="border-t border-slate-100 px-4 py-3 text-xs text-slate-500">Las salidas, traspasos y ajustes negativos se valorizan automáticamente al costo promedio vigente.</p>}
      </div>
      <div className="flex justify-end"><button className="btn-primario" disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />} Registrar movimiento</button></div>
      <Modal abierto={escanear} onCerrar={() => setEscanear(false)} titulo="Escanear productos" ancho="max-w-lg"><Escaner onLectura={agregarPorCodigo} /></Modal>
    </form>
  );
}
