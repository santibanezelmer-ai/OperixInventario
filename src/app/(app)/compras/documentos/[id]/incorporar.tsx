"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { ModalForm } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoCheck, type Opcion } from "@/components/ui/campos";
import { Modal } from "@/components/ui/modal";
import { llamarApi } from "@/components/ui/api-client";
import { useToast } from "@/components/ui/toaster";

interface OpcionesIncorp {
  clasificaciones: (Opcion & { vida: number | null })[]; centros: Opcion[]; ubicaciones: (Opcion & { centro: number })[]; responsables: Opcion[];
}

/** Incorporación de una línea como bienes de activo fijo (crea un registro por unidad). */
export function IncorporarActivo({ docId, linea, opciones }: { docId: number; linea: { id: number; numeroLinea: number; descripcion: string; cantidad: number }; opciones: OpcionesIncorp }) {
  const [centro, setCentro] = useState<number | null>(null);
  const ubic = useMemo(() => opciones.ubicaciones.filter((u) => u.centro === centro), [opciones.ubicaciones, centro]);
  return (
    <ModalForm boton="Como bienes" claseBoton="btn-secundario btn-sm" titulo={`Incorporar línea ${linea.numeroLinea} como bienes`} url={`/api/compras/documentos/${docId}/incorporar`} extra={{ destino: "ACTIVO", lineaId: linea.id }} textoBoton={`Crear ${linea.cantidad} bien(es)`} ancho="max-w-2xl">
      <p className="text-sm text-slate-600">Se creará un registro por cada unidad ({linea.cantidad}) con código correlativo y su ficha completa, vinculados a este documento.</p>
      <Campo name="descripcion" label="Descripción del bien" defaultValue={linea.descripcion.slice(0, 300)} maxLength={300} />
      <CampoSelect name="clasificacionId" label="Clasificación (nivel 4)" required opciones={opciones.clasificaciones} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoSelect name="centroCostoId" label="Centro de costo" required opciones={opciones.centros} onChange={(e) => setCentro(Number(e.target.value) || null)} />
        <CampoSelect name="ubicacionId" label="Ubicación" opciones={ubic} vacio={centro ? "— Sin ubicación específica —" : "Seleccione el centro"} />
        <CampoSelect name="responsableId" label="Responsable" opciones={opciones.responsables} />
        <Campo name="vidaUtilMeses" label="Vida útil (meses)" type="number" min={1} max={1200} placeholder="Por defecto la de la clasificación" />
      </div>
      <CampoCheck name="prestable" label="Disponible para préstamo" />
    </ModalForm>
  );
}

/** Incorporación de varias líneas como existencias de bodega (entrada con kardex). */
export function IncorporarProductos({ docId, lineas, bodegas, productos }: { docId: number; lineas: { id: number; numeroLinea: number; descripcion: string; cantidad: number; codigoItem: string | null }[]; bodegas: Opcion[]; productos: (Opcion & { codigos: string[] })[] }) {
  const router = useRouter();
  const toast = useToast();
  const [abierto, setAbierto] = useState(false);
  const [bodega, setBodega] = useState("");
  const sugerido = (codigo: string | null) => (codigo ? productos.find((p) => p.codigos.includes(codigo))?.value ?? "" : "");
  const [mapa, setMapa] = useState<Record<number, string>>(() => Object.fromEntries(lineas.map((l) => [l.id, String(sugerido(l.codigoItem))])));
  const [enviando, setEnviando] = useState(false);
  const enviar = async () => {
    const sel = lineas.filter((l) => mapa[l.id]).map((l) => ({ lineaId: l.id, productoId: Number(mapa[l.id]) }));
    if (!bodega) return toast("error", "Seleccione la bodega de destino");
    if (!sel.length) return toast("error", "Asocie al menos una línea a un producto");
    setEnviando(true);
    try {
      const r = await llamarApi<{ mensaje: string }>(`/api/compras/documentos/${docId}/incorporar`, { body: { destino: "PRODUCTO", bodegaId: Number(bodega), lineas: sel } });
      toast("exito", r.mensaje); setAbierto(false); router.refresh();
    } catch (e) { toast("error", (e as Error).message); } finally { setEnviando(false); }
  };
  return (
    <>
      <button className="btn-secundario" onClick={() => setAbierto(true)}>Ingresar a bodega</button>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo="Ingresar líneas a bodega" ancho="max-w-3xl">
        <div className="space-y-4">
          <CampoSelect label="Bodega de destino" opciones={bodegas} value={bodega} onChange={(e) => setBodega(e.target.value)} />
          <p className="text-sm text-slate-600">Asocie cada línea a un producto del catálogo. Las líneas sin producto quedan pendientes. Las cantidades se suman al stock y se valorizan a costo promedio ponderado.</p>
          <div className="max-h-96 overflow-y-auto"><table className="tabla">
            <thead><tr><th>#</th><th>Línea</th><th className="text-right">Cant.</th><th>Producto</th></tr></thead>
            <tbody>{lineas.map((l) => (
              <tr key={l.id}><td>{l.numeroLinea}</td><td className="text-xs">{l.descripcion}{l.codigoItem && <span className="block text-slate-500">Cód. {l.codigoItem}</span>}</td><td className="text-right">{l.cantidad}</td>
                <td><select className="input" value={mapa[l.id] ?? ""} onChange={(e) => setMapa({ ...mapa, [l.id]: e.target.value })}><option value="">— No ingresar —</option>{productos.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></td></tr>
            ))}</tbody>
          </table></div>
          <div className="flex justify-end gap-2"><button className="btn-secundario" onClick={() => setAbierto(false)}>Cancelar</button><button className="btn-primario" onClick={enviar} disabled={enviando}>{enviando && <Loader2 className="size-4 animate-spin" />} Registrar entrada</button></div>
        </div>
      </Modal>
    </>
  );
}
