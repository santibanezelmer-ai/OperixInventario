import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { EN_WORKERS, contextoWorkers } from "./plataforma";

/** Crea un cliente de base de datos. Acepta el parámetro ?schema= de Prisma en la dirección. */
export function crearPrisma(direccion = process.env.DATABASE_URL, conexiones?: number) {
  if (!direccion) throw new Error("Falta DATABASE_URL");
  const url = new URL(direccion);
  const schema = url.searchParams.get("schema") || "public";
  url.searchParams.delete("schema");
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.toString(), ...(conexiones ? { max: conexiones } : {}) }, { schema }),
    log: process.env.APP_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };
// Workers no permite reutilizar una conexión abierta por otra solicitud: hay un cliente por solicitud.
const porSolicitud = new WeakMap<object, PrismaClient>();

function clienteActual(): PrismaClient {
  if (!EN_WORKERS) return (globalForPrisma.prisma ??= crearPrisma());
  const { env, ctx } = contextoWorkers();
  let c = porSolicitud.get(ctx);
  // Workers admite 6 conexiones salientes simultáneas por solicitud; se reserva una para los archivos.
  if (!c) porSolicitud.set(ctx, (c = crearPrisma(env.DB?.connectionString ?? process.env.DATABASE_URL, 5)));
  return c;
}

/** Cliente compartido. Se conecta al primer uso, no al importar el módulo. */
export const prisma = new Proxy({} as PrismaClient, {
  get(_, clave) {
    const c = clienteActual();
    const v = Reflect.get(c, clave, c);
    return typeof v === "function" ? v.bind(c) : v;
  },
});

export type Tx = Prisma.TransactionClient;
export { Prisma };
