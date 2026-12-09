import { ruta } from "@/lib/api";
import { guardarProducto } from "@/lib/productos";

export const POST = ruta(async (req) => guardarProducto(req, null));
