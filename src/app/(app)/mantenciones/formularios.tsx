"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { ModalForm, ApiButton } from "@/components/ui/formularios";
import { Campo, CampoSelect, CampoArea, CampoCheck, type Opcion } from "@/components/ui/campos";
import { SelectorActivos } from "@/components/activos/selector-activos";

export function NuevaMantencion({ proveedores, activoInicial }: { proveedores: Opcion[]; activoInicial?: number }) {
  const [tipo, setTipo] = useState("PREVENTIVA");
  return (
    <ModalForm boton={<><Plus className="size-4" /> Nueva mantención</>} titulo="Programar mantención o reparación" url="/api/mantenciones" exito="redirect:id:/mantenciones/:id" textoBoton="Registrar" ancho="max-w-2xl">
      <SelectorActivos nombre="activoId" multiple={false} inicial={activoInicial ? [activoInicial] : []} label="Bien" />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoSelect name="tipo" label="Tipo" vacio={false} value={tipo} onChange={(e) => setTipo(e.target.value)} opciones={[{ value: "PREVENTIVA", label: "Preventiva" }, { value: "CORRECTIVA", label: "Correctiva / reparación" }]} />
        <Campo name="fechaProgramada" label="Fecha programada" type="date" required />
        <CampoSelect name="proveedorId" label="Proveedor / servicio técnico" opciones={proveedores} />
        {tipo === "PREVENTIVA" && <Campo name="periodicidadMeses" label="Repetir cada (meses)" type="number" min={1} max={120} ayuda="Al completarla se programa la siguiente automáticamente" />}
      </div>
      <CampoArea name="descripcion" label={tipo === "PREVENTIVA" ? "Trabajos a realizar" : "Falla reportada"} required maxLength={1000} />
      <CampoCheck name="enGarantia" label="Cubierta por garantía" />
    </ModalForm>
  );
}

export interface ValoresGarantia { activoId: number; proveedorId: number | null; fechaInicio: string; fechaVencimiento: string; cobertura: string; numeroDocumento: string | null }

export function FormGarantia({ proveedores, id, valores, activoInicial }: { proveedores: Opcion[]; id?: number; valores?: ValoresGarantia; activoInicial?: number }) {
  const act = valores?.activoId ?? activoInicial;
  return (
    <ModalForm boton={id ? "Editar" : <><Plus className="size-4" /> Registrar garantía</>} claseBoton={id ? "btn-secundario" : "btn-primario"} titulo={id ? "Editar garantía" : "Registrar garantía"} url={id ? `/api/garantias/${id}` : "/api/garantias"} method={id ? "PUT" : "POST"} exito={id ? "refresh" : "redirect:id:/mantenciones/garantias/:id"} ancho="max-w-2xl">
      <SelectorActivos nombre="activoId" multiple={false} inicial={act ? [act] : []} label="Bien" />
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoSelect name="proveedorId" label="Proveedor / garante" opciones={proveedores} defaultValue={valores?.proveedorId ?? ""} />
        <Campo name="numeroDocumento" label="N° de certificado / póliza" maxLength={60} defaultValue={valores?.numeroDocumento ?? ""} />
        <Campo name="fechaInicio" label="Inicio" type="date" required defaultValue={valores?.fechaInicio} />
        <Campo name="fechaVencimiento" label="Vencimiento" type="date" required defaultValue={valores?.fechaVencimiento} />
      </div>
      <CampoArea name="cobertura" label="Cobertura" required maxLength={1000} defaultValue={valores?.cobertura} />
    </ModalForm>
  );
}

export function AccionesMantencion({ id, estado, tipo, periodica }: { id: number; estado: string; tipo: string; periodica: boolean }) {
  if (estado !== "PROGRAMADA" && estado !== "EN_CURSO") return null;
  return (
    <div className="flex flex-wrap gap-2">
      {estado === "PROGRAMADA" && <ApiButton url={`/api/mantenciones/${id}/iniciar`} className="btn-secundario" confirmar="¿Iniciar la mantención? El bien quedará en situación «en mantención».">Iniciar</ApiButton>}
      <ModalForm boton="Completar" titulo="Completar mantención" url={`/api/mantenciones/${id}/completar`} textoBoton="Registrar término" ancho="max-w-2xl">
        <CampoArea name="diagnostico" label="Diagnóstico" maxLength={1000} />
        <CampoArea name="solucion" label={tipo === "PREVENTIVA" ? "Trabajos realizados" : "Reparación efectuada"} required maxLength={1000} />
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo name="costo" label="Costo ($)" type="number" min={0} step="1" defaultValue={0} />
          {periodica && <Campo name="proximaFecha" label="Próxima mantención" type="date" ayuda="Vacío: según periodicidad" />}
        </div>
      </ModalForm>
      <ApiButton url={`/api/mantenciones/${id}/anular`} className="btn-fantasma" motivo={{ etiqueta: "Motivo de la anulación", campo: "observacion" }} confirmar="Anular mantención">Anular</ApiButton>
    </div>
  );
}
