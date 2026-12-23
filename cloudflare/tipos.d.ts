// Los tipos globales de Workers chocan con los de Node y del navegador: se declara sólo lo que usa worker.ts.
declare module "cloudflare:workers" {
  import type { DurableObjectState } from "@cloudflare/workers-types";
  export abstract class DurableObject<Entorno = unknown> {
    constructor(ctx: DurableObjectState, env: Entorno);
    protected ctx: DurableObjectState;
    protected env: Entorno;
  }
}
