"use client";
import Link from "@/components/ui/enlace";
import { useState } from "react";
import { Escaner } from "@/components/escaner/escaner";
import { llamarApi } from "@/components/ui/api-client";
import { etiqueta } from "@/lib/format";

type R = { tipo: "activo"; activo: { id: number; codigo: string; descripcion: string; situacion: string; centroCosto: { nombre: string }; ubicacion: { nombre: string } | null; responsable: { nombre: string } | null } }
  | { tipo: "producto"; producto: { id: number; codigo: string; nombre: string; unidad: string } }
  | { tipo: "ninguno"; codigo?: string };

export function Lector() {
  const [r, setR] = useState<R | null>(null);
  const [leido, setLeido] = useState("");
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="card card-body"><Escaner onLectura={async (t) => { setLeido(t); setR(await llamarApi<R>(`/api/activos/buscar?codigo=${encodeURIComponent(t)}`).catch(() => ({ tipo: "ninguno" as const }))); }} /></div>
      <div className="card card-body">
        {!r && <p className="py-10 text-center text-sm text-slate-500">Apunte la cámara a una etiqueta QR o código de barras.</p>}
        {r?.tipo === "activo" && (
          <div>
            <p className="text-xs font-semibold text-emerald-700 uppercase">Bien encontrado</p>
            <p className="mt-1 font-mono text-lg font-semibold">{r.activo.codigo}</p>
            <p className="text-slate-800">{r.activo.descripcion}</p>
            <dl className="mt-3 space-y-1 text-sm text-slate-600">
              <div>Situación: <b>{etiqueta(r.activo.situacion)}</b></div>
              <div>Centro: {r.activo.centroCosto.nombre}{r.activo.ubicacion && ` · ${r.activo.ubicacion.nombre}`}</div>
              <div>Responsable: {r.activo.responsable?.nombre ?? "—"}</div>
            </dl>
            <Link href={`/activos/${r.activo.id}`} className="btn-primario mt-4">Abrir ficha del bien</Link>
          </div>
        )}
        {r?.tipo === "producto" && (
          <div>
            <p className="text-xs font-semibold text-emerald-700 uppercase">Producto de bodega</p>
            <p className="mt-1 font-mono text-lg font-semibold">{r.producto.codigo}</p>
            <p>{r.producto.nombre} ({r.producto.unidad})</p>
            <Link href={`/bodegas/kardex?producto=${r.producto.id}`} className="btn-primario mt-4">Ver stock y kardex</Link>
          </div>
        )}
        {r?.tipo === "ninguno" && <div><p className="text-xs font-semibold text-red-700 uppercase">Sin coincidencias</p><p className="mt-1 text-sm break-all text-slate-700">Código leído: {leido}</p><p className="mt-2 text-sm text-slate-500">No existe un bien ni producto con este código (o no tiene acceso a su centro de costo).</p></div>}
      </div>
    </div>
  );
}
