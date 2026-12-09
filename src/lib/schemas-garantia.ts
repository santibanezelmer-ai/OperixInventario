import { z } from "zod";
import { zId, zIdOpt, zTexto, zTextoOpt, zFecha } from "./api";
import { parseFecha } from "./periodos";

export const schemaGarantia = z.object({
  activoId: zId, proveedorId: zIdOpt, fechaInicio: zFecha.transform(parseFecha), fechaVencimiento: zFecha.transform(parseFecha),
  cobertura: zTexto(1000), numeroDocumento: zTextoOpt(60),
});
