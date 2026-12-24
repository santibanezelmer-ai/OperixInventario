// Punto de entrada en Cloudflare con el plan gratuito.
//
// Un Worker gratuito dispone de 10 ms de CPU por solicitud y no alcanza para dibujar una página ni para
// verificar una contraseña con Argon2id. Un Durable Object dispone de 30 s. Por eso el Worker sólo reenvía y la
// aplicación completa corre dentro del objeto Servidor, que además conserva abiertas las conexiones a la base.
import { DurableObject } from "cloudflare:workers";
import type { DurableObjectNamespace } from "@cloudflare/workers-types";
// @ts-ignore  Lo genera "opennextjs-cloudflare build".
import app from "../.open-next/worker.js";

interface Entorno { SERVIDOR: DurableObjectNamespace; CRON_TOKEN?: string; APP_URL?: string }

const MB = 1024 * 1024;
const SUBIDAS = /^\/api\/(archivos|admin\/tutoriales|carga-inicial\/[a-z]+|compras\/xml|respaldo\/archivos\/\d+)$/;
const INFORMES = /^\/api\/reportes\//;

/** Largo del cuerpo, o el código de rechazo. Se decide antes de leerlo: la aplicación lo carga completo en memoria. */
function rechazo(solicitud: Request, ruta: string): number | null {
  if (!solicitud.body) return null;
  const largo = solicitud.headers.get("content-length");
  if (!largo) return 411;
  return Number(largo) > (SUBIDAS.test(ruta) ? 11 * MB : MB) ? 413 : null;
}

export class Servidor extends DurableObject<Entorno> {
  private turno: Promise<unknown> = Promise.resolve();

  fetch(solicitud: Request): Promise<Response> {
    const atender = () => app.fetch(solicitud, this.env, this.ctx) as Promise<Response>;
    const ruta = new URL(solicitud.url).pathname;
    if (!INFORMES.test(ruta) && !(["POST", "PUT"].includes(solicitud.method) && SUBIDAS.test(ruta))) return atender();
    // Hay 128 MB de memoria para todos: los informes y las subidas pasan de a uno. Una tarea trabada cede a los 60 s.
    const r = this.turno.then(atender);
    this.turno = Promise.race([r.catch(() => {}), new Promise((listo) => setTimeout(listo, 60_000))]);
    return r;
  }
}

const TRAMO = 1024 * 1024; // un valor admite hasta 2 MB
interface Ficha { tamano: number; tramos: number }

/** Un archivo adjunto. Cada objeto guarda uno solo, dividido en tramos. No es accesible desde internet. */
export class Adjunto extends DurableObject<Entorno> {
  async fetch(solicitud: Request): Promise<Response> {
    if (solicitud.method === "PUT") return this.guardar(solicitud);
    if (solicitud.method === "DELETE") { await this.ctx.storage.deleteAll(); return new Response(null, { status: 204 }); }
    const ficha = await this.ctx.storage.get<Ficha>("ficha");
    if (!ficha) return new Response(null, { status: 404 });
    if (solicitud.method === "HEAD") return new Response(null, { headers: { "x-tamano": String(ficha.tamano) } });
    const q = new URL(solicitud.url).searchParams;
    return new Response(this.leer(Number(q.get("inicio") ?? 0), Math.min(Number(q.get("fin") ?? Infinity), ficha.tamano - 1)));
  }

  private async guardar(solicitud: Request): Promise<Response> {
    if (await this.ctx.storage.get("ficha")) return new Response("Ya existe", { status: 409 });
    let tramo = new Uint8Array(TRAMO), usado = 0, tramos = 0, tamano = 0;
    try {
      const lector = solicitud.body!.getReader();
      for (;;) {
        const { done, value } = await lector.read();
        if (done) break;
        for (let i = 0; i < value.length;) {
          const n = Math.min(value.length - i, TRAMO - usado);
          tramo.set(value.subarray(i, i + n), usado);
          usado += n; i += n; tamano += n;
          if (usado === TRAMO) { await this.ctx.storage.put(`t${tramos++}`, tramo); tramo = new Uint8Array(TRAMO); usado = 0; }
        }
      }
      if (usado) await this.ctx.storage.put(`t${tramos++}`, tramo.slice(0, usado));
      if (tamano !== Number(solicitud.headers.get("x-tamano"))) throw new Error("El archivo llegó incompleto");
      // La ficha va al final: sin ella el archivo no existe.
      await this.ctx.storage.put<Ficha>("ficha", { tamano, tramos });
      await this.ctx.storage.sync();
      return new Response(null, { status: 201 });
    } catch (e) {
      await this.ctx.storage.deleteAll();
      throw e;
    }
  }

  private leer(inicio: number, fin: number): ReadableStream<Uint8Array> {
    let pos = inicio;
    return new ReadableStream<Uint8Array>({
      pull: async (c) => {
        if (pos > fin) return c.close();
        const n = Math.floor(pos / TRAMO);
        const t = await this.ctx.storage.get<Uint8Array>(`t${n}`);
        if (!t) return c.error(new Error("Falta un tramo del archivo"));
        c.enqueue(t.subarray(pos - n * TRAMO, fin + 1 - n * TRAMO));
        pos = (n + 1) * TRAMO;
      },
    });
  }
}

/** Único servidor de la aplicación. "sam" pide Sudamérica; hoy Cloudflare lo ubica en el este de Norteamérica. */
const servidor = (env: Entorno) => env.SERVIDOR.getByName("principal", { locationHint: "sam" });

export default {
  fetch(solicitud: Request, env: Entorno) {
    const codigo = rechazo(solicitud, new URL(solicitud.url).pathname);
    if (codigo) return Response.json({ error: codigo === 413 ? "El archivo o los datos enviados son demasiado grandes" : "Falta indicar el tamaño del envío" }, { status: codigo });
    return servidor(env).fetch(solicitud as never);
  },
  async scheduled(_evento: unknown, env: Entorno) {
    const url = new URL("/api/alertas/ejecutar", env.APP_URL || "https://localhost");
    const r = await servidor(env).fetch(url.toString(), { method: "POST", headers: { authorization: `Bearer ${env.CRON_TOKEN ?? ""}` } });
    if (!r.ok) throw new Error(`Las alertas programadas respondieron ${r.status}`);
  },
};
