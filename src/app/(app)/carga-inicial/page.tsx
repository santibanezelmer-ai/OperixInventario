import { requerirPagina, tiene } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { MAX_FILAS } from "@/lib/carga-inicial";
import { Cargador } from "./cargador";

export const metadata = { title: "Carga inicial desde Excel" };

export default async function CargaInicial() {
  const u = await requerirPagina("activos.crear", "bodegas.gestionar");
  const bienes = tiene(u, "activos.crear");
  const existencias = tiene(u, "bodegas.gestionar") && tiene(u, "bodegas.operar");
  return (
    <>
      <Encabezado titulo="Carga inicial de inventarios (Excel)" descripcion={`Incorpora bienes patrimoniales y existencias de bodega desde planillas .xlsx (hasta ${MAX_FILAS} filas por archivo). El archivo se valida completo antes de grabar.`} modulo="carga-inicial" />
      <div className="grid gap-6 xl:grid-cols-2">
        {bienes && <Cargador tipo="bienes" titulo="Bienes de activo fijo y controlables" descripcion="Una fila por bien: clasificación, valores de apertura, centro de costo, ubicación, responsable, proveedor y documento de adquisición. Cada bien queda con su movimiento de alta e historial." />}
        {existencias && <Cargador tipo="existencias" titulo="Existencias de bodega" descripcion="Una fila por producto y bodega: crea los productos nuevos (con hasta 3 códigos de barra) y registra una entrada valorizada por bodega con el stock inicial." conFecha />}
      </div>
    </>
  );
}
