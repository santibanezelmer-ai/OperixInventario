"use client";
import { Plus } from "lucide-react";
import { ModalForm, CampoCaptura } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoArea, type Opcion } from "@/components/ui/campos";
import { SelectorActivos } from "@/components/activos/selector-activos";

export function NuevoPrestamo({ responsables, activoInicial }: { responsables: Opcion[]; activoInicial?: number }) {
  return (
    <ModalForm boton={<><Plus className="size-4" /> Solicitar préstamo</>} titulo="Solicitud de préstamo" url="/api/prestamos" exito="redirect:id:/prestamos/:id" adjuntarA="prestamo" textoBoton="Enviar solicitud" ancho="max-w-2xl">
      <SelectorActivos nombre="activoId" multiple={false} soloPrestables inicial={activoInicial ? [activoInicial] : []} label="Equipo (sólo bienes habilitados para préstamo)" />
      <CampoSelect name="responsableId" label="Responsable que retira" required opciones={responsables} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Campo name="fechaRetiro" label="Retiro (fecha y hora)" type="datetime-local" required />
        <Campo name="fechaDevolucionPrevista" label="Devolución prevista" type="datetime-local" required />
      </div>
      <CampoArea name="motivo" label="Motivo / actividad" required maxLength={1000} />
      <CampoCaptura etiqueta="Fotografías y videos del equipo (opcional)" />
    </ModalForm>
  );
}
