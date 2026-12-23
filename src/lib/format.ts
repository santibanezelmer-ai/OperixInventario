// Utilidades de formato compartidas (cliente y servidor).
import { partesLocales } from "./zona";

const clp = new Intl.NumberFormat("es-CL", { style: "currency", currency: "CLP", maximumFractionDigits: 0 });
const num = new Intl.NumberFormat("es-CL", { maximumFractionDigits: 3 });

type Numeric = number | string | { toString(): string } | null | undefined;
export const toNum = (v: Numeric): number => (v === null || v === undefined || v === "" ? 0 : Number(v.toString()));
export const fmtCLP = (v: Numeric) => clp.format(toNum(v));
export const fmtNum = (v: Numeric) => num.format(toNum(v));

const pad = (n: number) => String(n).padStart(2, "0");
/** Fecha DD-MM-AAAA. Las fechas sin hora (DATE) se leen en UTC para evitar desfases. */
export function fmtFecha(d: Date | string | null | undefined, soloFecha = true): string {
  if (!d) return "—";
  const x = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(x.getTime())) return "—";
  if (soloFecha) return `${pad(x.getUTCDate())}-${pad(x.getUTCMonth() + 1)}-${x.getUTCFullYear()}`;
  const p = partesLocales(x);
  return `${pad(p.dia)}-${pad(p.mes)}-${p.anio}`;
}
export function fmtFechaHora(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const x = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(x.getTime())) return "—";
  const p = partesLocales(x);
  return `${fmtFecha(x, false)} ${pad(p.hora)}:${pad(p.minuto)}`;
}
/** AAAA-MM-DD para inputs type=date (fechas DATE en UTC). */
export function isoDate(d: Date | string | null | undefined): string {
  if (!d) return "";
  const x = typeof d === "string" ? new Date(d) : d;
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}
export function hoyISO(): string {
  const p = partesLocales();
  return `${p.anio}-${pad(p.mes)}-${pad(p.dia)}`;
}
export const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
export const periodoTexto = (anio: number, mes: number) => `${MESES[mes - 1]} ${anio}`;

/** Etiquetas legibles para enumeraciones. */
export const ETIQUETAS: Record<string, string> = {
  BUENO: "Bueno", REGULAR: "Regular", MALO: "Malo",
  VIGENTE: "Vigente", EN_PRESTAMO: "En préstamo", EN_MANTENCION: "En mantención",
  BAJA_SOLICITADA: "Baja solicitada", DADO_DE_BAJA: "Dado de baja",
  DONACION: "Donación", REMATE: "Remate", RECICLAJE: "Reciclaje", DESTRUCCION: "Destrucción",
  ALTA: "Alta", TRASLADO: "Traslado", CAMBIO_RESPONSABLE: "Cambio de responsable",
  CAMBIO_UBICACION: "Cambio de ubicación", BAJA: "Baja", DESTINO_FINAL: "Destino final",
  PRESTAMO: "Préstamo", DEVOLUCION_PRESTAMO: "Devolución de préstamo",
  INGRESO_MANTENCION: "Ingreso a mantención", SALIDA_MANTENCION: "Salida de mantención",
  ACTUALIZACION: "Actualización de datos",
  PENDIENTE: "Pendiente", APROBADA: "Aprobada", RECHAZADA: "Rechazada", ANULADA: "Anulada",
  ENTREGADA: "Entregada", ENTREGA_PARCIAL: "Entrega parcial",
  SOLICITADO: "Solicitado", APROBADO: "Aprobado", RECHAZADO: "Rechazado", ENTREGADO: "Entregado",
  DEVUELTO: "Devuelto", ANULADO: "Anulado",
  PLANIFICADA: "Planificada", EN_CURSO: "En curso", CERRADA: "Cerrada",
  ENCONTRADO: "Encontrado", NO_REGISTRADO: "No registrado", FUERA_DE_ALCANCE: "Fuera de alcance", REPETIDO: "Repetido",
  ENTRADA: "Entrada", SALIDA: "Salida", TRASPASO: "Traspaso", AJUSTE_POSITIVO: "Ajuste (+)", AJUSTE_NEGATIVO: "Ajuste (−)",
  CONFIRMADO: "Confirmado",
  PREVENTIVA: "Preventiva", CORRECTIVA: "Correctiva", PROGRAMADA: "Programada", COMPLETADA: "Completada",
  CONSULTA_INVENTARIO: "Consulta al Encargado de Inventario", COMUNICACION_CENTROS: "Comunicación entre centros",
  ABIERTA: "Abierta", RESPONDIDA: "Respondida",
  DOCUMENTO: "Documento", FOTOGRAFIA: "Fotografía", VIDEO: "Video",
  CERRADO: "Cerrado", REABIERTO: "Reabierto",
  FACTURA: "Factura", FACTURA_EXENTA: "Factura exenta", GUIA_DESPACHO: "Guía de despacho",
  ORDEN_COMPRA: "Orden de compra", BOLETA: "Boleta", RESOLUCION: "Resolución", OTRO: "Otro",
  ACTIVO: "Activo", PASIVO: "Pasivo", PATRIMONIO: "Patrimonio", INGRESO: "Ingreso", GASTO: "Gasto", ORDEN: "Orden",
  DEPRECIACION: "Depreciación", CORRECCION_MONETARIA: "Corrección monetaria", AJUSTE: "Ajuste",
  PROCESADO: "Procesado", PRODUCTO: "Producto",
};
export const etiqueta = (v: string | null | undefined) => (v ? ETIQUETAS[v] ?? v : "—");
