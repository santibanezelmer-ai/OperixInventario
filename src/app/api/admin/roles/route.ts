import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo, zTexto, zTextoOpt } from "@/lib/api";
import { requerirApi } from "@/lib/auth";
import { auditar } from "@/lib/audit";

const schema = z.object({ codigo: z.string().trim().toUpperCase().regex(/^[A-Z0-9_]{2,40}$/, "Código: letras, números y guion bajo"), nombre: zTexto(100), descripcion: zTextoOpt(300) });

export const POST = ruta(async (req) => {
  const u = await requerirApi("admin.roles");
  const d = await cuerpo(req, schema);
  const r = await prisma.rol.create({ data: d });
  await auditar(prisma, u, "CREAR", "Rol", r.id, `Rol ${d.codigo} creado`);
  return { id: r.id, mensaje: "Rol creado. Asigne sus permisos." };
});
