import { prisma } from "./db";

/** Parámetros configurables del sistema con sus valores por defecto. */
export const PARAMETROS_DEFECTO: Record<string, { valor: string; descripcion: string }> = {
  "institucion.nombre": { valor: "", descripcion: "Nombre de la institución (encabezado de informes y etiquetas)" },
  "institucion.rut": { valor: "", descripcion: "RUT de la institución (validación de receptor en XML de facturas)" },
  "activos.prefijo": { valor: "ACT", descripcion: "Prefijo del código interno de bienes" },
  "activos.iva_es_costo": { valor: "true", descripcion: "Incluir el IVA en el valor de adquisición (IVA no recuperable)" },
  "depreciacion.inicio": { valor: "MES_SIGUIENTE", descripcion: "Inicio de la depreciación: MES_SIGUIENTE o MES_ADQUISICION" },
  "contabilidad.cuenta_perdida_baja": { valor: "", descripcion: "Código de cuenta contable para pérdida por baja de bienes" },
  "contabilidad.cuenta_correccion": { valor: "", descripcion: "Código de cuenta contable de corrección monetaria (resultado)" },
  "alertas.garantia_dias": { valor: "30", descripcion: "Días de anticipación para alertar vencimiento de garantías" },
  "alertas.mantencion_dias": { valor: "7", descripcion: "Días de anticipación para alertar mantenciones programadas" },
  "etiquetas.texto_pie": { valor: "Propiedad institucional — no retirar", descripcion: "Texto al pie de las etiquetas" },
};

export async function obtenerParametros(): Promise<Record<string, string>> {
  const filas = await prisma.parametroSistema.findMany();
  const r: Record<string, string> = {};
  for (const [k, v] of Object.entries(PARAMETROS_DEFECTO)) r[k] = v.valor;
  for (const f of filas) r[f.clave] = f.valor;
  return r;
}

export async function parametro(clave: string): Promise<string> {
  const f = await prisma.parametroSistema.findUnique({ where: { clave } });
  return f?.valor ?? PARAMETROS_DEFECTO[clave]?.valor ?? "";
}
