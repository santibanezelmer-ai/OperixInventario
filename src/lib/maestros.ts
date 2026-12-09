import { z } from "zod";
import { prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { normalizarRut } from "./rut";
import { zTexto, zTextoOpt, zId, zIdOpt, zBool, zActivo } from "./api";
import type { Permiso } from "./permisos";
import { etiqueta } from "./format";

export type FuenteOpciones = "centros" | "cuentas" | "familias" | "tiposCuenta";
export interface CampoDef {
  name: string; label: string; type: "text" | "email" | "number" | "select" | "checkbox" | "textarea";
  required?: boolean; opciones?: FuenteOpciones; ayuda?: string; max?: number;
}
export interface ColumnaDef { campo: string; label: string; tipo?: "bool" | "enum" }

interface MaestroDef {
  titulo: string; singular: string; permisoVer: Permiso[]; permisoEditar: Permiso;
  modelo: (db: Tx | typeof prisma) => { findMany: (a: object) => Promise<Record<string, unknown>[]>; count: (a: object) => Promise<number>; create: (a: object) => Promise<{ id: number }>; update: (a: object) => Promise<{ id: number }>; delete: (a: object) => Promise<unknown>; findUnique: (a: object) => Promise<Record<string, unknown> | null> };
  schema: z.ZodObject<z.ZodRawShape>;
  campos: CampoDef[]; columnas: ColumnaDef[]; busqueda: string[];
  include?: object; orderBy: object;
  preparar?: (d: Record<string, unknown>) => Record<string, unknown> | Promise<Record<string, unknown>>;
  /** Campo de centro de costo para restringir por acceso del usuario. */
  campoCentro?: string;
}

const rut = z.string().trim().transform((v, ctx) => {
  const r = normalizarRut(v);
  if (!r) { ctx.addIssue({ code: "custom", message: "RUT inválido" }); return z.NEVER; }
  return r;
});
const email = z.preprocess((v) => (v === "" || v === undefined ? null : v), z.string().trim().email("Correo inválido").max(150).nullable());
const codigo = z.string().trim().min(1, "Campo obligatorio").max(30).transform((s) => s.toUpperCase());

export const MAESTROS: Record<string, MaestroDef> = {
  centros: {
    titulo: "Centros de costo", singular: "centro de costo", permisoVer: ["admin.maestros"], permisoEditar: "admin.maestros",
    modelo: (db) => db.centroCosto as never,
    schema: z.object({ codigo, nombre: zTexto(150), descripcion: zTextoOpt(300), activo: zActivo }),
    campos: [
      { name: "codigo", label: "Código", type: "text", required: true, max: 30 },
      { name: "nombre", label: "Nombre", type: "text", required: true, max: 150 },
      { name: "descripcion", label: "Descripción", type: "textarea", max: 300 },
      { name: "activo", label: "Activo", type: "checkbox" },
    ],
    columnas: [{ campo: "codigo", label: "Código" }, { campo: "nombre", label: "Nombre" }, { campo: "descripcion", label: "Descripción" }, { campo: "activo", label: "Activo", tipo: "bool" }],
    busqueda: ["codigo", "nombre"], orderBy: { codigo: "asc" }, campoCentro: "id",
  },
  ubicaciones: {
    titulo: "Ubicaciones", singular: "ubicación", permisoVer: ["admin.maestros"], permisoEditar: "admin.maestros",
    modelo: (db) => db.ubicacion as never,
    schema: z.object({ codigo, nombre: zTexto(150), descripcion: zTextoOpt(300), centroCostoId: zId, activo: zActivo }),
    campos: [
      { name: "centroCostoId", label: "Centro de costo", type: "select", opciones: "centros", required: true },
      { name: "codigo", label: "Código", type: "text", required: true, max: 30 },
      { name: "nombre", label: "Nombre (sala, oficina, recinto)", type: "text", required: true, max: 150 },
      { name: "descripcion", label: "Descripción", type: "textarea", max: 300 },
      { name: "activo", label: "Activa", type: "checkbox" },
    ],
    columnas: [{ campo: "centroCosto.nombre", label: "Centro de costo" }, { campo: "codigo", label: "Código" }, { campo: "nombre", label: "Nombre" }, { campo: "activo", label: "Activa", tipo: "bool" }],
    busqueda: ["codigo", "nombre"], include: { centroCosto: true }, orderBy: [{ centroCostoId: "asc" }, { codigo: "asc" }], campoCentro: "centroCostoId",
  },
  responsables: {
    titulo: "Responsables", singular: "responsable", permisoVer: ["admin.maestros"], permisoEditar: "admin.maestros",
    modelo: (db) => db.responsable as never,
    schema: z.object({ rut, nombre: zTexto(150), cargo: zTextoOpt(120), email, telefono: zTextoOpt(30), centroCostoId: zId, activo: zActivo }),
    campos: [
      { name: "rut", label: "RUT", type: "text", required: true, max: 12 },
      { name: "nombre", label: "Nombre completo", type: "text", required: true, max: 150 },
      { name: "cargo", label: "Cargo", type: "text", max: 120 },
      { name: "centroCostoId", label: "Centro de costo", type: "select", opciones: "centros", required: true },
      { name: "email", label: "Correo", type: "email", max: 150 },
      { name: "telefono", label: "Teléfono", type: "text", max: 30 },
      { name: "activo", label: "Activo", type: "checkbox" },
    ],
    columnas: [{ campo: "rut", label: "RUT" }, { campo: "nombre", label: "Nombre" }, { campo: "cargo", label: "Cargo" }, { campo: "centroCosto.nombre", label: "Centro de costo" }, { campo: "activo", label: "Activo", tipo: "bool" }],
    busqueda: ["rut", "nombre", "cargo"], include: { centroCosto: true }, orderBy: { nombre: "asc" }, campoCentro: "centroCostoId",
  },
  cuentas: {
    titulo: "Plan de cuentas", singular: "cuenta contable", permisoVer: ["admin.maestros", "contabilidad.ver"], permisoEditar: "admin.maestros",
    modelo: (db) => db.cuentaContable as never,
    schema: z.object({ codigo, nombre: zTexto(200), tipo: z.enum(["ACTIVO", "PASIVO", "PATRIMONIO", "INGRESO", "GASTO", "ORDEN"]), activa: zActivo }),
    campos: [
      { name: "codigo", label: "Código", type: "text", required: true, max: 30, ayuda: "Según el plan de cuentas oficial vigente de la institución" },
      { name: "nombre", label: "Nombre", type: "text", required: true, max: 200 },
      { name: "tipo", label: "Tipo", type: "select", opciones: "tiposCuenta", required: true },
      { name: "activa", label: "Activa", type: "checkbox" },
    ],
    columnas: [{ campo: "codigo", label: "Código" }, { campo: "nombre", label: "Nombre" }, { campo: "tipo", label: "Tipo", tipo: "enum" }, { campo: "activa", label: "Activa", tipo: "bool" }],
    busqueda: ["codigo", "nombre"], orderBy: { codigo: "asc" },
  },
  proveedores: {
    titulo: "Proveedores", singular: "proveedor", permisoVer: ["compras.ver"], permisoEditar: "compras.gestionar",
    modelo: (db) => db.proveedor as never,
    schema: z.object({ rut, razonSocial: zTexto(200), giro: zTextoOpt(200), direccion: zTextoOpt(250), comuna: zTextoOpt(80), email, telefono: zTextoOpt(30), activo: zActivo }),
    campos: [
      { name: "rut", label: "RUT", type: "text", required: true, max: 12 },
      { name: "razonSocial", label: "Razón social", type: "text", required: true, max: 200 },
      { name: "giro", label: "Giro", type: "text", max: 200 },
      { name: "direccion", label: "Dirección", type: "text", max: 250 },
      { name: "comuna", label: "Comuna", type: "text", max: 80 },
      { name: "email", label: "Correo", type: "email", max: 150 },
      { name: "telefono", label: "Teléfono", type: "text", max: 30 },
      { name: "activo", label: "Activo", type: "checkbox" },
    ],
    columnas: [{ campo: "rut", label: "RUT" }, { campo: "razonSocial", label: "Razón social" }, { campo: "giro", label: "Giro" }, { campo: "comuna", label: "Comuna" }, { campo: "activo", label: "Activo", tipo: "bool" }],
    busqueda: ["rut", "razonSocial", "giro"], orderBy: { razonSocial: "asc" },
  },
  bodegas: {
    titulo: "Bodegas", singular: "bodega", permisoVer: ["bodegas.ver"], permisoEditar: "bodegas.gestionar",
    modelo: (db) => db.bodega as never,
    schema: z.object({ codigo, nombre: zTexto(150), direccion: zTextoOpt(250), centroCostoId: zId, activa: zActivo }),
    campos: [
      { name: "codigo", label: "Código", type: "text", required: true, max: 20 },
      { name: "nombre", label: "Nombre", type: "text", required: true, max: 150 },
      { name: "centroCostoId", label: "Centro de costo", type: "select", opciones: "centros", required: true },
      { name: "direccion", label: "Dirección / ubicación", type: "text", max: 250 },
      { name: "activa", label: "Activa", type: "checkbox" },
    ],
    columnas: [{ campo: "codigo", label: "Código" }, { campo: "nombre", label: "Nombre" }, { campo: "centroCosto.nombre", label: "Centro de costo" }, { campo: "direccion", label: "Dirección" }, { campo: "activa", label: "Activa", tipo: "bool" }],
    busqueda: ["codigo", "nombre"], include: { centroCosto: true }, orderBy: { codigo: "asc" }, campoCentro: "centroCostoId",
  },
  familias: {
    titulo: "Familias de productos", singular: "familia", permisoVer: ["bodegas.ver"], permisoEditar: "bodegas.gestionar",
    modelo: (db) => db.familiaProducto as never,
    schema: z.object({ codigo, nombre: zTexto(150), padreId: zIdOpt, cuentaId: zIdOpt, activa: zActivo }),
    campos: [
      { name: "codigo", label: "Código", type: "text", required: true, max: 20 },
      { name: "nombre", label: "Nombre", type: "text", required: true, max: 150 },
      { name: "padreId", label: "Familia superior", type: "select", opciones: "familias" },
      { name: "cuentaId", label: "Cuenta contable (gasto/existencias)", type: "select", opciones: "cuentas" },
      { name: "activa", label: "Activa", type: "checkbox" },
    ],
    columnas: [{ campo: "codigo", label: "Código" }, { campo: "nombre", label: "Nombre" }, { campo: "padre.nombre", label: "Familia superior" }, { campo: "cuenta.codigo", label: "Cuenta" }, { campo: "activa", label: "Activa", tipo: "bool" }],
    busqueda: ["codigo", "nombre"], include: { padre: true, cuenta: true }, orderBy: { codigo: "asc" },
    preparar: (d) => d,
  },
};

export function obtenerMaestro(nombre: string): MaestroDef {
  const m = MAESTROS[nombre];
  if (!m) throw new AppError("Catálogo no encontrado", 404);
  return m;
}

/** Lee una ruta "a.b" de un objeto y la formatea para la tabla. */
export function celda(fila: Record<string, unknown>, col: ColumnaDef): string {
  const v = col.campo.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], fila);
  if (col.tipo === "bool") return v ? "Sí" : "No";
  if (col.tipo === "enum") return etiqueta(v as string);
  return v === null || v === undefined || v === "" ? "—" : String(v);
}

export async function opciones(fuente: FuenteOpciones, centros: number[] | null) {
  switch (fuente) {
    case "centros":
      return (await prisma.centroCosto.findMany({ where: { activo: true, ...(centros ? { id: { in: centros } } : {}) }, orderBy: { codigo: "asc" } })).map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }));
    case "cuentas":
      return (await prisma.cuentaContable.findMany({ where: { activa: true }, orderBy: { codigo: "asc" } })).map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }));
    case "familias":
      return (await prisma.familiaProducto.findMany({ where: { activa: true }, orderBy: { codigo: "asc" } })).map((c) => ({ value: c.id, label: `${c.codigo} — ${c.nombre}` }));
    case "tiposCuenta":
      return ["ACTIVO", "PASIVO", "PATRIMONIO", "INGRESO", "GASTO", "ORDEN"].map((t) => ({ value: t, label: etiqueta(t) }));
  }
}
