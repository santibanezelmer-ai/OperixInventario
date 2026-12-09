"use client";
import { useMemo, useState } from "react";
import { ApiForm, CampoCaptura } from "@/components/ui/formularios";
import { CampoSelect, CampoArea, type Opcion } from "@/components/ui/campos";
import { SelectorActivos } from "@/components/activos/selector-activos";

export function SolicitudForm({ tipos, centros, ubicaciones, responsables, inicial, tipoInicial }: {
  tipos: Opcion[]; centros: Opcion[]; ubicaciones: (Opcion & { centro: number })[]; responsables: Opcion[]; inicial: number[]; tipoInicial: string;
}) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [centro, setCentro] = useState<number | null>(null);
  const ubs = useMemo(() => ubicaciones.filter((u) => u.centro === centro), [ubicaciones, centro]);
  return (
    <ApiForm url="/api/movimientos" exito="redirect:id:/movimientos/:id" adjuntarA="solicitudMov" textoBoton="Enviar solicitud" className="card card-body space-y-4">
      <CampoSelect name="tipo" label="Tipo de solicitud" required opciones={tipos} vacio={false} value={tipo} onChange={(e) => setTipo(e.target.value)} />
      <SelectorActivos inicial={inicial} />
      {tipo === "TRASLADO" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <CampoSelect name="centroDestinoId" label="Centro de costo de destino" required opciones={centros} onChange={(e) => setCentro(Number(e.target.value) || null)} />
          <CampoSelect name="ubicacionDestinoId" label="Ubicación de destino" opciones={ubs} vacio={centro ? "— Sin ubicación específica —" : "Seleccione el centro"} />
          <CampoSelect name="responsableDestinoId" label="Nuevo responsable (opcional)" opciones={responsables} vacio="— Mantener actual —" />
        </div>
      )}
      {tipo === "CAMBIO_RESPONSABLE" && <CampoSelect name="responsableDestinoId" label="Nuevo responsable" required opciones={responsables} />}
      {tipo === "BAJA" && (
        <CampoSelect name="destinoFinal" label="Destino final propuesto" required opciones={[{ value: "DONACION", label: "Donación" }, { value: "REMATE", label: "Remate" }, { value: "RECICLAJE", label: "Reciclaje" }, { value: "DESTRUCCION", label: "Destrucción" }]} />
      )}
      <CampoArea name="motivo" label={tipo === "BAJA" ? "Fundamento de la baja (estado, obsolescencia, siniestro, etc.)" : "Motivo"} required maxLength={1000} />
      <CampoCaptura etiqueta={tipo === "BAJA" ? "Fotografías y videos del estado del bien (opcional)" : "Fotografías y videos (opcional)"} />
    </ApiForm>
  );
}
