"use client";
import { useMemo, useState } from "react";
import { ApiForm, CampoCaptura } from "../ui/formularios";
import { Campo, CampoSelect, CampoArea, CampoCheck } from "../ui/campos";
import type { OpcionesActivo } from "@/lib/catalogos";

export interface ValoresActivo {
  codigo: string; descripcion: string; marca: string; modelo: string; serie: string; clasificacionId: number; proveedorId: number | null;
  documentoId: number | null; fechaAdquisicion: string; valorAdquisicion: number; valorResidual: number; depreciacionAcumulada: number;
  vidaUtilMeses: number; depreciable: boolean; centroCostoId: number; ubicacionId: number | null; responsableId: number | null;
  estadoConservacion: string; prestable: boolean; observaciones: string;
}

function Seccion({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="card card-body">
      <legend className="sr-only">{titulo}</legend>
      <h3 className="mb-4 text-sm font-semibold text-slate-800">{titulo}</h3>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </fieldset>
  );
}

export function ActivoForm({ opciones, valores, id, valoresBloqueados }: { opciones: OpcionesActivo; valores?: ValoresActivo; id?: number; valoresBloqueados?: boolean }) {
  const [centro, setCentro] = useState<number | null>(valores?.centroCostoId ?? null);
  const [clasif, setClasif] = useState<number | null>(valores?.clasificacionId ?? null);
  const ubicaciones = useMemo(() => opciones.ubicaciones.filter((u) => u.centro === centro), [opciones.ubicaciones, centro]);
  const vidaSugerida = opciones.clasificaciones.find((c) => c.value === clasif)?.vida;
  const edicion = !!id;

  return (
    <ApiForm url={edicion ? `/api/activos/${id}` : "/api/activos"} method={edicion ? "PUT" : "POST"} exito={edicion ? `/activos/${id}` : "redirect:id:/activos/:id"} textoBoton={edicion ? "Guardar cambios" : "Registrar bien"} adjuntarA={edicion ? undefined : "activo"}>
      <Seccion titulo="Identificación">
        <Campo name="codigo" label="Código interno" defaultValue={valores?.codigo} maxLength={40} ayuda={edicion ? undefined : "Déjelo en blanco para generarlo automáticamente"} />
        <Campo name="descripcion" label="Descripción" required maxLength={300} defaultValue={valores?.descripcion} className="sm:col-span-2" />
        <Campo name="marca" label="Marca" maxLength={80} defaultValue={valores?.marca} />
        <Campo name="modelo" label="Modelo" maxLength={80} defaultValue={valores?.modelo} />
        <Campo name="serie" label="N° de serie" maxLength={80} defaultValue={valores?.serie} />
        <CampoSelect name="clasificacionId" label="Clasificación (tipo de bien)" required opciones={opciones.clasificaciones} defaultValue={valores?.clasificacionId ?? ""} onChange={(e) => setClasif(Number(e.target.value) || null)} className="sm:col-span-2 lg:col-span-3"
          ayuda={opciones.clasificaciones.length === 0 ? "No hay clasificaciones de nivel 4. Créelas en el Clasificador." : undefined} />
        <CampoSelect name="estadoConservacion" label="Estado de conservación" opciones={[{ value: "BUENO", label: "Bueno" }, { value: "REGULAR", label: "Regular" }, { value: "MALO", label: "Malo" }]} vacio={false} defaultValue={valores?.estadoConservacion ?? "BUENO"} />
        <CampoCheck name="prestable" label="Disponible para préstamo" defaultChecked={valores?.prestable ?? false} />
      </Seccion>

      <Seccion titulo="Adquisición">
        <CampoSelect name="proveedorId" label="Proveedor" opciones={opciones.proveedores} defaultValue={valores?.proveedorId ?? ""} />
        <CampoSelect name="documentoId" label="Documento de adquisición" opciones={opciones.documentos} defaultValue={valores?.documentoId ?? ""} className="lg:col-span-2" />
        <Campo name="fechaAdquisicion" label="Fecha de adquisición" type="date" required defaultValue={valores?.fechaAdquisicion} disabled={valoresBloqueados} />
        <Campo name="valorAdquisicion" label="Valor de adquisición ($)" type="number" min={0} step="1" required defaultValue={valores?.valorAdquisicion} disabled={valoresBloqueados} />
        {!edicion && <Campo name="cantidad" label="Cantidad de unidades" type="number" min={1} max={500} defaultValue={1} ayuda="Crea un registro por unidad, cada uno con su código" />}
      </Seccion>

      <Seccion titulo="Contabilidad y depreciación">
        <Campo name="vidaUtilMeses" label="Vida útil (meses)" type="number" min={1} max={1200} defaultValue={valores?.vidaUtilMeses} placeholder={vidaSugerida ? `Por defecto: ${vidaSugerida}` : "Obligatoria si la clasificación no la define"} />
        <Campo name="valorResidual" label="Valor residual ($)" type="number" min={0} step="1" defaultValue={valores?.valorResidual ?? 0} disabled={valoresBloqueados} />
        <Campo name="depreciacionAcumulada" label="Depreciación acumulada inicial ($)" type="number" min={0} step="1" defaultValue={valores?.depreciacionAcumulada ?? 0} disabled={valoresBloqueados} ayuda="Sólo para carga inicial de bienes con historia" />
        <CampoCheck name="depreciable" label="Bien depreciable" defaultChecked={valores?.depreciable ?? true} />
        {valoresBloqueados && <p className="text-xs text-amber-700 sm:col-span-2">Los valores y la fecha están bloqueados porque el bien ya tiene procesos contables.</p>}
      </Seccion>

      <Seccion titulo="Asignación">
        {edicion ? (
          <>
            <input type="hidden" name="fechaAdquisicion" value={valoresBloqueados ? valores?.fechaAdquisicion : undefined} disabled={!valoresBloqueados} />
            <input type="hidden" name="valorAdquisicion" value={valoresBloqueados ? valores?.valorAdquisicion : undefined} disabled={!valoresBloqueados} />
            <input type="hidden" name="valorResidual" value={valoresBloqueados ? valores?.valorResidual : undefined} disabled={!valoresBloqueados} />
            <input type="hidden" name="depreciacionAcumulada" value={valoresBloqueados ? valores?.depreciacionAcumulada : undefined} disabled={!valoresBloqueados} />
            <CampoSelect name="ubicacionId" label="Ubicación (dentro del centro actual)" opciones={ubicaciones} defaultValue={valores?.ubicacionId ?? ""} />
            <p className="text-xs text-slate-500 sm:col-span-2">El centro de costo y el responsable se modifican mediante una solicitud de traslado o de cambio de responsable (Movimientos).</p>
          </>
        ) : (
          <>
            <CampoSelect name="centroCostoId" label="Centro de costo" required opciones={opciones.centros} onChange={(e) => setCentro(Number(e.target.value) || null)} />
            <CampoSelect name="ubicacionId" label="Ubicación" opciones={ubicaciones} vacio={centro ? "— Sin ubicación específica —" : "Seleccione primero el centro"} />
            <CampoSelect name="responsableId" label="Responsable" opciones={opciones.responsables} />
          </>
        )}
      </Seccion>

      <fieldset className="card card-body">
        <CampoArea name="observaciones" label="Observaciones" maxLength={1000} defaultValue={valores?.observaciones} />
        {!edicion && <div className="mt-4"><CampoCaptura etiqueta="Fotografías y videos del bien (opcional)" /></div>}
      </fieldset>
    </ApiForm>
  );
}
