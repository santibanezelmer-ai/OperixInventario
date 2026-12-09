import { z } from "zod";
import { zId, zTexto, zTextoOpt, zBool, zActivo } from "./api";

export const schemaUsuario = z.object({
  nombre: zTexto(150), email: z.string().trim().toLowerCase().email("Correo inválido").max(150), rut: zTextoOpt(12),
  rolId: zId, activo: zActivo, centros: z.array(zId).default([]),
});
