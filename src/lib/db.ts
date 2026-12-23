import { PrismaClient, Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { EN_WORKERS, contextoWorkers } from "./plataforma";

/** Crea un cliente de base de datos. Acepta el parámetro ?schema= de Prisma en la dirección. */
export function crearPrisma(direccion = process.env.DATABASE_URL, conexiones?: number, inactivaMs?: number) {
  if (!direccion) throw new Error("Falta DATABASE_URL");
  const url = new URL(direccion);
  const schema = url.searchParams.get("schema") || "public";
  url.searchParams.delete("schema");
  return new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.toString(), ...(conexiones ? { max: conexiones } : {}), ...(inactivaMs ? { idleTimeoutMillis: inactivaMs } : {}) }, { schema }),
    log: process.env.APP_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

// En globalThis porque Next incluye este módulo más de una vez (páginas y API) y las conexiones deben ser las mismas.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaPorContexto?: WeakMap<object, PrismaClient> };
// En Workers las conexiones pertenecen al objeto Servidor y las comparten todas sus solicitudes.
const porContexto = (globalForPrisma.prismaPorContexto ??= new WeakMap());

function clienteActual(): PrismaClient {
  if (!EN_WORKERS) return (globalForPrisma.prisma ??= crearPrisma());
  const { env, ctx } = contextoWorkers();
  let c = porContexto.get(ctx);
  // Se admiten 6 conexiones salientes simultáneas; se reserva una para los archivos. Abrir una conexión cuesta varios
  // viajes hasta la base, así que se conserva un minuto sin uso; después se cierra y el objeto puede descansar.
  if (!c) porContexto.set(ctx, (c = crearPrisma(env.DB?.connectionString ?? process.env.DATABASE_URL, 5, 60_000)));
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
