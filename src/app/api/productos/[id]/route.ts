import { ruta, idParam } from "@/lib/api";
import { guardarProducto } from "@/lib/productos";

export const PUT = ruta(async (req, ctx) => guardarProducto(req, await idParam(ctx)));
