/**
 * Datos estructurales mínimos: permisos, roles base, parámetros y el usuario
 * administrador inicial. NO crea bienes, centros, cuentas ni datos ficticios.
 */
import { PrismaClient } from "@prisma/client";
import { hash } from "@node-rs/argon2";
import { PERMISOS, ROLES_BASE } from "../src/lib/permisos";
import { PARAMETROS_DEFECTO } from "../src/lib/parametros";

const prisma = new PrismaClient();

async function main() {
  for (const [codigo, [modulo, descripcion]] of Object.entries(PERMISOS)) {
    await prisma.permiso.upsert({ where: { codigo }, create: { codigo, modulo, descripcion }, update: { modulo, descripcion } });
  }
  const permisos = await prisma.permiso.findMany();
  const idDe = new Map(permisos.map((p) => [p.codigo, p.id]));

  for (const r of ROLES_BASE) {
    const existente = await prisma.rol.findUnique({ where: { codigo: r.codigo } });
    if (!existente) {
      await prisma.rol.create({
        data: {
          codigo: r.codigo, nombre: r.nombre, descripcion: r.descripcion, sistema: true,
          permisos: { create: r.permisos.map((p) => ({ permisoId: idDe.get(p)! })) },
        },
      });
      console.log(`Rol creado: ${r.codigo}`);
    } else if (r.codigo === "ADMIN") {
      // El administrador siempre recibe los permisos nuevos que se agreguen en actualizaciones.
      await prisma.rolPermiso.createMany({
        data: permisos.map((p) => ({ rolId: existente.id, permisoId: p.id })),
        skipDuplicates: true,
      });
    }
  }

  for (const [clave, { valor, descripcion }] of Object.entries(PARAMETROS_DEFECTO)) {
    await prisma.parametroSistema.upsert({ where: { clave }, create: { clave, valor, descripcion }, update: { descripcion } });
  }

  const email = process.env.ADMIN_EMAIL?.toLowerCase().trim();
  const clave = process.env.ADMIN_INITIAL_PASSWORD;
  if (email && !(await prisma.usuario.findUnique({ where: { email } }))) {
    if (!clave || clave.length < 12) throw new Error("Defina ADMIN_INITIAL_PASSWORD (mínimo 12 caracteres) para crear el administrador inicial");
    const rol = await prisma.rol.findUniqueOrThrow({ where: { codigo: "ADMIN" } });
    await prisma.usuario.create({
      data: {
        email, nombre: process.env.ADMIN_NOMBRE || "Administrador", rolId: rol.id,
        passwordHash: await hash(clave, { memoryCost: 19456, timeCost: 2, parallelism: 1 }),
        debeCambiarClave: process.env.APP_ENV !== "development",
      },
    });
    await prisma.auditoria.create({ data: { accion: "CREAR", entidad: "Usuario", descripcion: `Administrador inicial ${email} creado por instalación` } });
    console.log(`Administrador inicial creado: ${email}`);
  }
  console.log("Seed completado.");
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
