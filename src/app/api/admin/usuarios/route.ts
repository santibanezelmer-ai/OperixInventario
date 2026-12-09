import { z } from "zod";
import { prisma } from "@/lib/db";
import { ruta, cuerpo } from "@/lib/api";
import { schemaUsuario } from "@/lib/schemas-admin";
import { AppError } from "@/lib/errors";
import { requerirApi, hashPassword, validarFortaleza } from "@/lib/auth";
import { auditar } from "@/lib/audit";
import { normalizarRut } from "@/lib/rut";

const schemaNuevo = schemaUsuario.extend({ clave: z.string().min(1, "Indique una contraseña inicial") });

export const POST = ruta(async (req) => {
  const u = await requerirApi("admin.usuarios");
  const d = await cuerpo(req, schemaNuevo);
  const err = validarFortaleza(d.clave);
  if (err) throw new AppError(err);
  const rut = d.rut ? normalizarRut(d.rut) : null;
  if (d.rut && !rut) throw new AppError("RUT inválido");
  const nuevo = await prisma.$transaction(async (tx) => {
    const n = await tx.usuario.create({
      data: { nombre: d.nombre, email: d.email, rut, rolId: d.rolId, activo: d.activo, passwordHash: await hashPassword(d.clave), debeCambiarClave: true, centros: { create: d.centros.map((c) => ({ centroCostoId: c })) } },
    });
    await auditar(tx, u, "CREAR", "Usuario", n.id, `Usuario ${d.email} creado`, undefined, { nombre: d.nombre, email: d.email, rolId: d.rolId, centros: d.centros });
    return n;
  });
  return { id: nuevo.id, mensaje: "Usuario creado. Deberá cambiar la contraseña en su primer ingreso." };
});
