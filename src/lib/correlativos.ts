import type { Tx } from "./db";

/** Obtiene el siguiente número correlativo de forma atómica (UPDATE ... RETURNING). Con `cuantos` reserva un bloque y devuelve el último. */
export async function siguiente(tx: Tx, clave: string, cuantos = 1): Promise<number> {
  const rows = await tx.$queryRaw<{ valor: number }[]>`
    INSERT INTO correlativos (clave, valor) VALUES (${clave}, ${cuantos})
    ON CONFLICT (clave) DO UPDATE SET valor = correlativos.valor + ${cuantos}
    RETURNING valor`;
  return Number(rows[0].valor);
}

export async function folio(tx: Tx, clave: string, prefijo: string, largo = 6): Promise<string> {
  return formatoFolio(prefijo, await siguiente(tx, clave), largo);
}
export const formatoFolio = (prefijo: string, n: number, largo = 6) => `${prefijo}-${String(n).padStart(largo, "0")}`;
