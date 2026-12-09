import type { Tx } from "./db";

/** Obtiene el siguiente número correlativo de forma atómica (UPDATE ... RETURNING). */
export async function siguiente(tx: Tx, clave: string): Promise<number> {
  const rows = await tx.$queryRaw<{ valor: number }[]>`
    INSERT INTO correlativos (clave, valor) VALUES (${clave}, 1)
    ON CONFLICT (clave) DO UPDATE SET valor = correlativos.valor + 1
    RETURNING valor`;
  return Number(rows[0].valor);
}

export async function folio(tx: Tx, clave: string, prefijo: string, largo = 6): Promise<string> {
  const n = await siguiente(tx, clave);
  return `${prefijo}-${String(n).padStart(largo, "0")}`;
}
