"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { ModalForm } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoArea, type Opcion } from "@/components/ui/campos";

export function NuevaConsulta({ centrosPropios, centros, activoInicial, solicitudMovId, asuntoInicial }: { centrosPropios: Opcion[]; centros: Opcion[]; activoInicial?: number; solicitudMovId?: number; asuntoInicial?: string }) {
  const [tipo, setTipo] = useState("CONSULTA_INVENTARIO");
  return (
    <ModalForm boton={<><Plus className="size-4" /> Nueva consulta</>} titulo="Nueva consulta o comunicación" url="/api/consultas" exito="redirect:id:/consultas/:id" textoBoton="Enviar" ancho="max-w-2xl" extra={{ ...(activoInicial ? { activoId: activoInicial } : {}), ...(solicitudMovId ? { solicitudMovId } : {}) }}>
      <CampoSelect name="tipo" label="Tipo" vacio={false} value={tipo} onChange={(e) => setTipo(e.target.value)} opciones={[{ value: "CONSULTA_INVENTARIO", label: "Consulta al Encargado de Inventario" }, { value: "COMUNICACION_CENTROS", label: "Comunicación con otro centro" }]} />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoSelect name="centroOrigenId" label="Centro de origen" opciones={centrosPropios} defaultValue={centrosPropios.length === 1 ? centrosPropios[0].value : ""} required={centrosPropios.length > 0 && tipo === "COMUNICACION_CENTROS"} />
        {tipo === "COMUNICACION_CENTROS" && <CampoSelect name="centroDestinoId" label="Centro de destino" required opciones={centros} />}
      </div>
      {activoInicial && <p className="text-xs text-slate-500">La consulta quedará asociada al bien seleccionado.</p>}
      {solicitudMovId && <p className="text-xs text-slate-500">La consulta quedará asociada a la solicitud y visible en su ficha.</p>}
      <Campo name="asunto" label="Asunto" required maxLength={200} defaultValue={asuntoInicial} />
      <CampoArea name="mensaje" label="Mensaje" required maxLength={4000} rows={6} />
    </ModalForm>
  );
}
