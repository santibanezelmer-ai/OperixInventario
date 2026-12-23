/**
 * Carga inicial de inventarios desde Excel (alcance 3.1 del requerimiento).
 *  - "bienes": bienes de activo fijo y controlables, con su clasificación, valores, ubicación, responsable y documento.
 *  - "existencias": productos fungibles y su stock inicial valorizado por bodega.
 * Flujo: se valida el archivo completo (sin escribir) y sólo si no hay errores se confirma en una única transacción.
 */
import ExcelJS from "exceljs";
import { Prisma, prisma, type Tx } from "./db";
import { AppError } from "./errors";
import { crearActivos, type DatosActivo } from "./activos";
import { insertarLote, porLotes } from "./lotes";
import { recorrerHoja, type Valor } from "./xlsx-lector";
import { registrarMovimientoBodega } from "./bodega";
import { normalizarRut } from "./rut";
import { parseFecha, hoyDate } from "./periodos";
import { auditar, auditarLote } from "./audit";
import { verificarCentro, type UsuarioSesion } from "./auth";

export type TipoCarga = "bienes" | "existencias";
export const MAX_FILAS = 5000;
const MAX_BYTES = 10 * 1024 * 1024;

interface ColDef { clave: string; titulo: string; requerido?: boolean; ayuda: string; ancho?: number }

export const COLUMNAS: Record<TipoCarga, ColDef[]> = {
  bienes: [
    { clave: "codigo", titulo: "codigo", ayuda: "Código del bien (etiqueta existente). Vacío = se genera correlativo", ancho: 16 },
    { clave: "descripcion", titulo: "descripcion", requerido: true, ayuda: "Descripción del bien (máx. 300)", ancho: 36 },
    { clave: "clasificacion", titulo: "clasificacion_codigo", requerido: true, ayuda: "Código de la clasificación de nivel 4 (hoja Clasificaciones)", ancho: 18 },
    { clave: "marca", titulo: "marca", ayuda: "Opcional" },
    { clave: "modelo", titulo: "modelo", ayuda: "Opcional" },
    { clave: "serie", titulo: "serie", ayuda: "Opcional" },
    { clave: "fecha", titulo: "fecha_adquisicion", requerido: true, ayuda: "Fecha (celda de fecha, AAAA-MM-DD o DD-MM-AAAA)", ancho: 16 },
    { clave: "valor", titulo: "valor_adquisicion", requerido: true, ayuda: "Valor de adquisición o valor actualizado de apertura (≥ 0)", ancho: 16 },
    { clave: "residual", titulo: "valor_residual", ayuda: "Opcional, por defecto 0" },
    { clave: "depAcum", titulo: "depreciacion_acumulada", ayuda: "Depreciación acumulada a la fecha de carga (saldo de apertura), por defecto 0", ancho: 20 },
    { clave: "vida", titulo: "vida_util_meses", ayuda: "Vacío = vida útil de la clasificación" },
    { clave: "depreciable", titulo: "depreciable", ayuda: "SI / NO. NO = bien controlable no depreciable. Vacío = según clasificación" },
    { clave: "centro", titulo: "centro_costo_codigo", requerido: true, ayuda: "Código del centro de costo", ancho: 18 },
    { clave: "ubicacion", titulo: "ubicacion_codigo", ayuda: "Código de ubicación del centro (opcional)", ancho: 16 },
    { clave: "responsable", titulo: "responsable_rut", ayuda: "RUT del responsable registrado (opcional)", ancho: 16 },
    { clave: "proveedorRut", titulo: "proveedor_rut", ayuda: "RUT del proveedor (opcional)", ancho: 16 },
    { clave: "proveedorNombre", titulo: "proveedor_razon_social", ayuda: "Si el proveedor no existe, se crea con esta razón social", ancho: 24 },
    { clave: "docTipo", titulo: "documento_tipo", ayuda: "FACTURA, FACTURA_EXENTA, GUIA_DESPACHO, ORDEN_COMPRA, BOLETA, RESOLUCION, DONACION u OTRO", ancho: 16 },
    { clave: "docNumero", titulo: "documento_numero", ayuda: "N° del documento de adquisición (requiere tipo)", ancho: 16 },
    { clave: "docFecha", titulo: "documento_fecha", ayuda: "Fecha del documento. Vacío = fecha de adquisición", ancho: 16 },
    { clave: "estado", titulo: "estado_conservacion", ayuda: "BUENO, REGULAR o MALO (por defecto BUENO)" },
    { clave: "prestable", titulo: "prestable", ayuda: "SI / NO (por defecto NO)" },
    { clave: "observaciones", titulo: "observaciones", ayuda: "Opcional (máx. 1000)", ancho: 30 },
  ],
  existencias: [
    { clave: "bodega", titulo: "bodega_codigo", requerido: true, ayuda: "Código de la bodega", ancho: 16 },
    { clave: "producto", titulo: "producto_codigo", requerido: true, ayuda: "Código del producto. Si no existe se crea", ancho: 18 },
    { clave: "nombre", titulo: "producto_nombre", ayuda: "Obligatorio si el producto es nuevo", ancho: 32 },
    { clave: "familia", titulo: "familia_codigo", ayuda: "Obligatorio si el producto es nuevo", ancho: 16 },
    { clave: "unidad", titulo: "unidad", ayuda: "Unidad de medida (por defecto UN)" },
    { clave: "minimo", titulo: "stock_minimo", ayuda: "Stock mínimo del producto (opcional)" },
    { clave: "cantidad", titulo: "cantidad", requerido: true, ayuda: "Stock inicial (> 0)" },
    { clave: "costo", titulo: "costo_unitario", requerido: true, ayuda: "Costo unitario de apertura (≥ 0)", ancho: 16 },
    { clave: "barra1", titulo: "codigo_barra_1", ayuda: "Código de barras de proveedor (opcional)", ancho: 18 },
    { clave: "barra2", titulo: "codigo_barra_2", ayuda: "Opcional", ancho: 18 },
    { clave: "barra3", titulo: "codigo_barra_3", ayuda: "Opcional", ancho: 18 },
  ],
};

export interface ErrorFila { fila: number; mensaje: string }
export interface ResultadoValidacion { filas: number; errores: ErrorFila[]; resumen: Record<string, number | string> }

// ---------------------------------------------------------------------------
// Lectura del libro
// ---------------------------------------------------------------------------

/** Lee la primera hoja: encabezados en la fila 1 (nombres de la plantilla, sin distinguir mayúsculas). */
export async function leerLibro(buf: Buffer, tipo: TipoCarga): Promise<{ fila: number; d: Record<string, Valor> }[]> {
  if (buf.length > MAX_BYTES) throw new AppError("El archivo supera 10 MB");
  if (buf.length < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b) throw new AppError("El archivo no es un libro Excel .xlsx válido");
  const cols = COLUMNAS[tipo];
  const indice = new Map<string, number>();
  const filas: { fila: number; d: Record<string, Valor> }[] = [];
  const validarEncabezados = () => {
    const faltan = cols.filter((c) => c.requerido && !indice.has(c.titulo));
    if (faltan.length) throw new AppError(`Faltan columnas obligatorias: ${faltan.map((c) => c.titulo).join(", ")}. Use la plantilla.`);
  };
  let encabezados = false;
  try {
    recorrerHoja(buf, (fila, valores) => {
      if (fila === 1) for (const [n, v] of valores) indice.set(String(v).trim().toLowerCase(), n);
      if (!encabezados) { validarEncabezados(); encabezados = true; }
      if (fila === 1) return;
      const d: Record<string, Valor> = {};
      let vacia = true;
      for (const c of cols) {
        const v = valores.get(indice.get(c.titulo) ?? 0) ?? null;
        d[c.clave] = v;
        if (v != null) vacia = false;
      }
      if (vacia) return;
      filas.push({ fila, d });
      if (filas.length > MAX_FILAS) throw new AppError(`El archivo supera el máximo de ${MAX_FILAS} filas por carga`);
    });
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("No se pudo leer el archivo Excel (.xlsx)");
  }
  if (!encabezados) validarEncabezados();
  if (!filas.length) throw new AppError("El archivo no contiene filas con datos");
  return filas;
}

// ---------------------------------------------------------------------------
// Conversión de valores
// ---------------------------------------------------------------------------

const txt = (v: Valor, max: number): string | null => {
  if (v == null) return null;
  const s = (v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).trim();
  if (!s) return null;
  if (s.length > max) throw new Error(`texto excede ${max} caracteres`);
  return s;
};
const cod = (v: Valor) => (v == null ? null : String(v).trim().toUpperCase() || null);

function num(v: Valor, campo: string, { min = 0, entero = false } = {}): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/\$|\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  if (!Number.isFinite(n)) throw new Error(`${campo} no es un número válido`);
  if (n < min) throw new Error(`${campo} debe ser mayor o igual a ${min}`);
  if (entero && !Number.isInteger(n)) throw new Error(`${campo} debe ser un número entero`);
  return n;
}

function fecha(v: Valor, campo: string): Date | null {
  if (v == null) return null;
  if (v instanceof Date) return new Date(Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate()));
  if (typeof v === "number") {
    // Número de serie de Excel (días desde 1899-12-30).
    const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000);
    if (d.getUTCFullYear() < 1950 || d.getUTCFullYear() > 2200) throw new Error(`${campo} fuera de rango`);
    return d;
  }
  const s = String(v).trim();
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  const iso = dmy ? `${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}` : s;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) throw new Error(`${campo} inválida (use AAAA-MM-DD o DD-MM-AAAA)`);
  const d = parseFecha(iso);
  if (d.toISOString().slice(0, 10) !== iso) throw new Error(`${campo} inválida`);
  return d;
}

function siNo(v: Valor, campo: string): boolean | null {
  if (v == null) return null;
  if (typeof v === "boolean") return v;
  const s = String(v).trim().toUpperCase();
  if (["SI", "SÍ", "S", "1", "TRUE", "X"].includes(s)) return true;
  if (["NO", "N", "0", "FALSE"].includes(s)) return false;
  throw new Error(`${campo} debe ser SI o NO`);
}

// ---------------------------------------------------------------------------
// Bienes
// ---------------------------------------------------------------------------

const TIPOS_DOC = ["FACTURA", "FACTURA_EXENTA", "GUIA_DESPACHO", "ORDEN_COMPRA", "BOLETA", "RESOLUCION", "DONACION", "OTRO"] as const;

interface BienPreparado {
  fila: number; codigo: string | null; descripcion: string; clasificacionId: number; marca: string | null; modelo: string | null; serie: string | null;
  fechaAdquisicion: Date; valor: number; residual: number; depAcum: number; vida: number | null; depreciable: boolean | null;
  centroCostoId: number; ubicacionId: number | null; responsableId: number | null;
  proveedor: { id: number | null; rut: string; razonSocial: string | null } | null;
  documento: { tipo: (typeof TIPOS_DOC)[number]; numero: string; fecha: Date } | null;
  estado: "BUENO" | "REGULAR" | "MALO"; prestable: boolean; observaciones: string | null;
}

async function prepararBienes(db: Tx | typeof prisma, filas: { fila: number; d: Record<string, Valor> }[], u: UsuarioSesion) {
  const [clasifs, centros, ubics, resps, provs, cierres] = await Promise.all([
    db.clasificacion.findMany({ select: { id: true, codigo: true, activa: true, vidaUtilMeses: true, nivel: true } }),
    db.centroCosto.findMany({ select: { id: true, codigo: true, activo: true } }),
    db.ubicacion.findMany({ select: { id: true, codigo: true, centroCostoId: true, activo: true } }),
    db.responsable.findMany({ select: { id: true, rut: true, activo: true } }),
    db.proveedor.findMany({ select: { id: true, rut: true } }),
    db.cierreMensual.findMany({ where: { estado: "CERRADO" }, select: { anio: true, mes: true } }),
  ]);
  const mClasif = new Map(clasifs.map((c) => [c.codigo.toUpperCase(), c]));
  const mCentro = new Map(centros.map((c) => [c.codigo.toUpperCase(), c]));
  const mUbic = new Map(ubics.map((c) => [`${c.centroCostoId}|${c.codigo.toUpperCase()}`, c]));
  const mResp = new Map(resps.map((r) => [r.rut, r]));
  const mProv = new Map(provs.map((p) => [p.rut, p.id]));
  const cerrados = new Set(cierres.map((c) => c.anio * 100 + c.mes));

  const errores: ErrorFila[] = [];
  const ok: BienPreparado[] = [];
  const codigosArchivo = new Map<string, number>();
  for (const { fila, d } of filas) {
    const err = (m: string) => errores.push({ fila, mensaje: m });
    // Un valor mal escrito se informa y se sigue validando el resto de la fila.
    const q = <A extends unknown[], R>(f: (...a: A) => R, ...a: A): R | null => {
      try { return f(...a); } catch (e) { err((e as Error).message); return null; }
    };
    try {
      const codigo = cod(d.codigo);
      if (codigo) {
        if (codigo.length > 40 || !/^[A-Z0-9._\-/]+$/.test(codigo)) err("codigo: use sólo letras, números y . _ - / (máx. 40)");
        if (codigosArchivo.has(codigo)) err(`codigo ${codigo} repetido (también en fila ${codigosArchivo.get(codigo)})`);
        codigosArchivo.set(codigo, fila);
      }
      const descripcion = q(txt, d.descripcion, 300);
      if (!descripcion) err("descripcion es obligatoria");
      const cl = d.clasificacion != null ? mClasif.get(cod(d.clasificacion)!) : undefined;
      if (!cl) err(d.clasificacion == null ? "clasificacion_codigo es obligatoria" : `clasificación ${d.clasificacion} no existe`);
      else if (!cl.activa) err(`clasificación ${cl.codigo} está inactiva`);
      else if (cl.nivel !== 4) err(`clasificación ${cl.codigo} no es de nivel 4 (tipo de bien)`);
      const fAdq = q(fecha, d.fecha, "fecha_adquisicion");
      if (!fAdq) { if (d.fecha == null) err("fecha_adquisicion es obligatoria"); }
      else if (cerrados.has(fAdq.getUTCFullYear() * 100 + fAdq.getUTCMonth() + 1)) err("fecha_adquisicion corresponde a un período cerrado");
      else if (fAdq > hoyDate()) err("fecha_adquisicion no puede ser futura");
      const valor = q(num, d.valor, "valor_adquisicion");
      if (valor == null && d.valor == null) err("valor_adquisicion es obligatorio");
      const residual = q(num, d.residual, "valor_residual") ?? 0;
      const depAcum = q(num, d.depAcum, "depreciacion_acumulada") ?? 0;
      if (valor != null && residual > valor) err("valor_residual supera el valor de adquisición");
      if (valor != null && depAcum > valor - residual) err("depreciacion_acumulada excede el monto depreciable");
      const vida = q(num, d.vida, "vida_util_meses", { min: 1, entero: true });
      if (vida != null && vida > 1200) err("vida_util_meses máximo 1200");
      if (vida == null && cl && !cl.vidaUtilMeses) err("indique vida_util_meses (la clasificación no la define)");
      const depreciable = q(siNo, d.depreciable, "depreciable");
      const ce = d.centro != null ? mCentro.get(cod(d.centro)!) : undefined;
      if (!ce) err(d.centro == null ? "centro_costo_codigo es obligatorio" : `centro de costo ${d.centro} no existe`);
      else if (!ce.activo) err(`centro de costo ${ce.codigo} está inactivo`);
      else {
        try { verificarCentro(u, ce.id); } catch { err(`sin acceso al centro de costo ${ce.codigo}`); }
      }
      let ubicacionId: number | null = null;
      if (d.ubicacion != null && ce) {
        const ub = mUbic.get(`${ce.id}|${cod(d.ubicacion)}`);
        if (!ub) err(`ubicación ${d.ubicacion} no existe en el centro ${ce.codigo}`);
        else if (!ub.activo) err(`ubicación ${d.ubicacion} está inactiva`);
        else ubicacionId = ub.id;
      }
      let responsableId: number | null = null;
      if (d.responsable != null) {
        const rut = normalizarRut(String(d.responsable));
        const r = rut ? mResp.get(rut) : undefined;
        if (!rut) err(`responsable_rut ${d.responsable} inválido`);
        else if (!r) err(`responsable ${rut} no está registrado`);
        else if (!r.activo) err(`responsable ${rut} está inactivo`);
        else responsableId = r.id;
      }
      let proveedor: BienPreparado["proveedor"] = null;
      if (d.proveedorRut != null) {
        const rut = normalizarRut(String(d.proveedorRut));
        if (!rut) err(`proveedor_rut ${d.proveedorRut} inválido`);
        else {
          const id = mProv.get(rut) ?? null;
          const razonSocial = q(txt, d.proveedorNombre, 200);
          if (!id && !razonSocial) err(`proveedor ${rut} no existe: indique proveedor_razon_social para crearlo`);
          proveedor = { id, rut, razonSocial };
        }
      }
      let documento: BienPreparado["documento"] = null;
      if (d.docNumero != null || d.docTipo != null) {
        const tipo = cod(d.docTipo) as (typeof TIPOS_DOC)[number] | null;
        const numero = q(txt, d.docNumero, 40);
        if (!tipo || !TIPOS_DOC.includes(tipo)) err(`documento_tipo inválido (${TIPOS_DOC.join(", ")})`);
        else if (!numero) err("documento_numero es obligatorio si indica documento_tipo");
        else documento = { tipo, numero, fecha: q(fecha, d.docFecha, "documento_fecha") ?? fAdq ?? hoyDate() };
      }
      const estado = (cod(d.estado) ?? "BUENO") as BienPreparado["estado"];
      if (!["BUENO", "REGULAR", "MALO"].includes(estado)) err("estado_conservacion debe ser BUENO, REGULAR o MALO");
      const prestable = q(siNo, d.prestable, "prestable") ?? false;
      const observaciones = q(txt, d.observaciones, 1000);
      const marca = q(txt, d.marca, 80), modelo = q(txt, d.modelo, 80), serie = q(txt, d.serie, 80);
      if (errores.some((e) => e.fila === fila)) continue;
      ok.push({
        fila, codigo, descripcion: descripcion!, clasificacionId: cl!.id, marca, modelo, serie, fechaAdquisicion: fAdq!, valor: valor!, residual, depAcum,
        vida, depreciable, centroCostoId: ce!.id, ubicacionId, responsableId, proveedor, documento, estado, prestable, observaciones,
      });
    } catch (e) {
      err((e as Error).message);
    }
  }
  // Códigos ya registrados en el sistema.
  const conCodigo = ok.filter((b) => b.codigo).map((b) => b.codigo!);
  if (conCodigo.length) {
    const existentes = await db.activo.findMany({ where: { codigo: { in: conCodigo } }, select: { codigo: true } });
    const set = new Set(existentes.map((e) => e.codigo));
    for (const b of ok) if (b.codigo && set.has(b.codigo)) errores.push({ fila: b.fila, mensaje: `el código ${b.codigo} ya existe en el sistema` });
  }
  errores.sort((a, b) => a.fila - b.fila);
  return { ok, errores };
}

// ---------------------------------------------------------------------------
// Existencias
// ---------------------------------------------------------------------------

interface ExistenciaPreparada {
  fila: number; bodegaId: number; productoId: number | null; codigo: string; nombre: string | null; familiaId: number | null;
  unidad: string; minimo: number | null; cantidad: number; costo: number; barras: string[];
}

async function prepararExistencias(db: Tx | typeof prisma, filas: { fila: number; d: Record<string, Valor> }[], u: UsuarioSesion, fechaCarga: Date) {
  const [bodegas, productos, familias, barras, cierre] = await Promise.all([
    db.bodega.findMany({ select: { id: true, codigo: true, activa: true, centroCostoId: true } }),
    db.producto.findMany({ select: { id: true, codigo: true, activo: true } }),
    db.familiaProducto.findMany({ select: { id: true, codigo: true, activa: true } }),
    db.productoCodigoBarra.findMany({ select: { codigo: true, producto: { select: { codigo: true } } } }),
    db.cierreMensual.findUnique({ where: { anio_mes: { anio: fechaCarga.getUTCFullYear(), mes: fechaCarga.getUTCMonth() + 1 } } }),
  ]);
  const errores: ErrorFila[] = [];
  if (cierre?.estado === "CERRADO") errores.push({ fila: 0, mensaje: "La fecha de carga corresponde a un período cerrado" });
  const mBod = new Map(bodegas.map((b) => [b.codigo.toUpperCase(), b]));
  const mProd = new Map(productos.map((p) => [p.codigo.toUpperCase(), p]));
  const mFam = new Map(familias.map((f) => [f.codigo.toUpperCase(), f]));
  const mBarra = new Map(barras.map((b) => [b.codigo, b.producto.codigo]));
  const ok: ExistenciaPreparada[] = [];
  const claves = new Map<string, number>();
  const barrasArchivo = new Map<string, string>();
  for (const { fila, d } of filas) {
    const err = (m: string) => errores.push({ fila, mensaje: m });
    // Un valor mal escrito se informa y se sigue validando el resto de la fila.
    const q = <A extends unknown[], R>(f: (...a: A) => R, ...a: A): R | null => {
      try { return f(...a); } catch (e) { err((e as Error).message); return null; }
    };
    try {
      const b = d.bodega != null ? mBod.get(cod(d.bodega)!) : undefined;
      if (!b) err(d.bodega == null ? "bodega_codigo es obligatorio" : `bodega ${d.bodega} no existe`);
      else if (!b.activa) err(`bodega ${b.codigo} está inactiva`);
      else { try { verificarCentro(u, b.centroCostoId); } catch { err(`sin acceso a la bodega ${b.codigo}`); } }
      const codigo = cod(d.producto);
      if (!codigo) err("producto_codigo es obligatorio");
      else if (codigo.length > 40) err("producto_codigo máximo 40 caracteres");
      const p = codigo ? mProd.get(codigo) : undefined;
      const nombre = q(txt, d.nombre, 200);
      let familiaId: number | null = null;
      if (!p && codigo) {
        if (!nombre) err(`producto ${codigo} no existe: indique producto_nombre`);
        const f = d.familia != null ? mFam.get(cod(d.familia)!) : undefined;
        if (!f) err(d.familia == null ? `producto ${codigo} no existe: indique familia_codigo` : `familia ${d.familia} no existe`);
        else if (!f.activa) err(`familia ${f.codigo} está inactiva`);
        else familiaId = f.id;
      } else if (p && !p.activo) err(`producto ${p.codigo} está inactivo`);
      if (b && codigo) {
        const k = `${b.id}|${codigo}`;
        if (claves.has(k)) err(`producto ${codigo} repetido en la bodega ${b.codigo} (fila ${claves.get(k)})`);
        claves.set(k, fila);
      }
      const unidad = (q(txt, d.unidad, 20) ?? "UN").toUpperCase();
      const minimo = q(num, d.minimo, "stock_minimo");
      const cantidad = q(num, d.cantidad, "cantidad");
      if (cantidad == null ? d.cantidad == null : cantidad <= 0) err("cantidad debe ser mayor a 0");
      const costo = q(num, d.costo, "costo_unitario");
      if (costo == null && d.costo == null) err("costo_unitario es obligatorio");
      const bs = [d.barra1, d.barra2, d.barra3].map((x) => q(txt, x, 60)).filter((x): x is string => !!x);
      if (new Set(bs).size !== bs.length) err("códigos de barra repetidos en la fila");
      for (const c of bs) {
        const dueño = mBarra.get(c);
        if (dueño && dueño !== codigo) err(`código de barra ${c} ya asignado al producto ${dueño}`);
        const enArchivo = barrasArchivo.get(c);
        if (enArchivo && enArchivo !== codigo) err(`código de barra ${c} usado también por ${enArchivo} en el archivo`);
        barrasArchivo.set(c, codigo ?? "");
      }
      if (errores.some((e) => e.fila === fila)) continue;
      ok.push({ fila, bodegaId: b!.id, productoId: p?.id ?? null, codigo: codigo!, nombre, familiaId, unidad, minimo, cantidad: cantidad!, costo: costo!, barras: bs });
    } catch (e) {
      err((e as Error).message);
    }
  }
  errores.sort((a, b) => a.fila - b.fila);
  return { ok, errores };
}

// ---------------------------------------------------------------------------
// API pública
// ---------------------------------------------------------------------------

export async function validarCarga(tipo: TipoCarga, buf: Buffer, u: UsuarioSesion, fechaCarga: Date): Promise<ResultadoValidacion> {
  const filas = await leerLibro(buf, tipo);
  if (tipo === "bienes") {
    const { ok, errores } = await prepararBienes(prisma, filas, u);
    return { filas: filas.length, errores, resumen: { bienes: ok.length, valorTotal: Math.round(ok.reduce((s, b) => s + b.valor, 0)), centros: new Set(ok.map((b) => b.centroCostoId)).size } };
  }
  const { ok, errores } = await prepararExistencias(prisma, filas, u, fechaCarga);
  return { filas: filas.length, errores, resumen: { lineas: ok.length, productosNuevos: new Set(ok.filter((e) => !e.productoId).map((e) => e.codigo)).size, bodegas: new Set(ok.map((e) => e.bodegaId)).size, valorTotal: Math.round(ok.reduce((s, e) => s + e.cantidad * e.costo, 0)) } };
}

export async function confirmarCarga(tipo: TipoCarga, buf: Buffer, nombreArchivo: string, u: UsuarioSesion, fechaCarga: Date) {
  const filas = await leerLibro(buf, tipo);
  return prisma.$transaction(async (tx) => {
    if (tipo === "bienes") {
      const { ok, errores } = await prepararBienes(tx, filas, u);
      if (errores.length) throw new AppError(`El archivo tiene ${errores.length} error(es). Corríjalos y vuelva a validar.`, 422, errores);
      // Proveedores y documentos que aún no existen, por tramos.
      const provNuevos = new Map<string, string>();
      for (const { proveedor: p } of ok) if (p && !p.id && !provNuevos.has(p.rut)) provNuevos.set(p.rut, p.razonSocial!);
      const provCreados = new Map<string, number>();
      await porLotes([...provNuevos], async (l) => {
        const ps = await insertarLote<{ id: number; rut: string }>(tx, "proveedores", l.map(([rut, razonSocial]) => ({ rut, razonSocial })));
        for (const p of ps) provCreados.set(p.rut, p.id);
        await auditarLote(tx, u, ps.map((p) => ({ accion: "CREAR", entidad: "Proveedor", entidadId: p.id, descripcion: `Proveedor ${p.rut} creado en carga inicial` })));
      });
      const proveedorDe = (b: BienPreparado) => b.proveedor && (b.proveedor.id ?? provCreados.get(b.proveedor.rut)!);
      const claveDoc = (d: { tipo: string; numero: string; proveedorId: number | null }) => `${d.tipo}|${d.numero}|${d.proveedorId ?? ""}`;
      const docsArchivo = new Map<string, { tipo: string; numero: string; fecha: Date; proveedorId: number | null }>();
      for (const b of ok) if (b.documento) {
        const d = { ...b.documento, proveedorId: proveedorDe(b) };
        if (!docsArchivo.has(claveDoc(d))) docsArchivo.set(claveDoc(d), d);
      }
      const docs = new Map<string, number>();
      await porLotes([...docsArchivo], async (l) => {
        const existentes = await tx.documentoAdquisicion.findMany({ where: { numero: { in: l.map(([, d]) => d.numero) } }, select: { id: true, tipo: true, numero: true, proveedorId: true }, orderBy: { id: "desc" } });
        for (const d of existentes) docs.set(claveDoc(d), d.id);
        const creados = await insertarLote<{ id: number; tipo: string; numero: string; proveedorId: number | null }>(tx, "documentos_adquisicion", l.filter(([k]) => !docs.has(k))
          .map(([, d]) => ({ ...d, observacion: "Registrado en carga inicial de inventario (Excel)", creadoPorId: u.id })));
        for (const d of creados) docs.set(claveDoc(d), d.id);
      });
      const altas: (DatosActivo & { origen: string })[] = [];
      for (const b of ok) {
        const proveedorId = proveedorDe(b);
        const documentoId = b.documento && docs.get(claveDoc({ ...b.documento, proveedorId }))!;
        altas.push({
          codigo: b.codigo, descripcion: b.descripcion, marca: b.marca, modelo: b.modelo, serie: b.serie, clasificacionId: b.clasificacionId,
          proveedorId, documentoId, fechaAdquisicion: b.fechaAdquisicion, valorAdquisicion: b.valor, valorResidual: b.residual,
          depreciacionAcumulada: b.depAcum, vidaUtilMeses: b.vida, depreciable: b.depreciable ?? undefined, centroCostoId: b.centroCostoId,
          ubicacionId: b.ubicacionId, responsableId: b.responsableId, estadoConservacion: b.estado, prestable: b.prestable, observaciones: b.observaciones,
          origen: `carga inicial Excel (${nombreArchivo}, fila ${b.fila})`,
        });
      }
      await crearActivos(tx, altas, u);
      const n = altas.length;
      await auditar(tx, u, "IMPORTAR", "CargaInicial", null, `Carga inicial de ${n} bienes desde «${nombreArchivo}»`, undefined, { archivo: nombreArchivo, bienes: n });
      return { creados: n, mensaje: `${n} bien(es) incorporado(s) desde Excel` };
    }

    const { ok, errores } = await prepararExistencias(tx, filas, u, fechaCarga);
    if (errores.length) throw new AppError(`El archivo tiene ${errores.length} error(es). Corríjalos y vuelva a validar.`, 422, errores);
    // Un producto puede repetirse en varias bodegas: vale el último stock mínimo indicado.
    const minimos = new Map<string, number>();
    for (const e of ok) if (e.minimo != null) minimos.set(e.codigo, e.minimo);
    const idPorCodigo = new Map<string, number>();
    const nuevos = new Map<string, ExistenciaPreparada>();
    for (const e of ok) { if (e.productoId) idPorCodigo.set(e.codigo, e.productoId); else if (!nuevos.has(e.codigo)) nuevos.set(e.codigo, e); }
    const creados = nuevos.size;
    await porLotes([...nuevos.values()], async (l) => {
      const ps = await insertarLote<{ id: number; codigo: string }>(tx, "productos", l.map((e) => ({ codigo: e.codigo, nombre: e.nombre, familiaId: e.familiaId, unidad: e.unidad, stockMinimo: minimos.get(e.codigo) ?? 0 })));
      for (const p of ps) idPorCodigo.set(p.codigo, p.id);
      await auditarLote(tx, u, ps.map((p) => ({ accion: "CREAR", entidad: "Producto", entidadId: p.id, descripcion: `Producto ${p.codigo} creado en carga inicial` })));
    });
    await porLotes([...minimos].filter(([c]) => !nuevos.has(c)), (l) => tx.$executeRaw`
      UPDATE productos p SET stock_minimo = v.minimo FROM unnest(${l.map(([c]) => idPorCodigo.get(c)!)}::int[], ${l.map(([, m]) => String(m))}::numeric[]) AS v(id, minimo) WHERE p.id = v.id`);
    await porLotes(ok.flatMap((e) => e.barras.map((codigo) => ({ codigo, productoId: idPorCodigo.get(e.codigo)! }))), (l) => insertarLote(tx, "productos_codigos_barra", l, "ON CONFLICT DO NOTHING"));
    // Hasta tres códigos por producto (3.3.10).
    const exceso = await tx.productoCodigoBarra.groupBy({ by: ["productoId"], _count: true, where: { productoId: { in: [...idPorCodigo.values()] } } });
    const mal = exceso.find((x) => x._count > 3);
    if (mal) throw new AppError(`El producto ${[...idPorCodigo].find(([, v]) => v === mal.productoId)?.[0]} quedaría con más de 3 códigos de barra`);
    const porBodega = new Map<number, ExistenciaPreparada[]>();
    for (const e of ok) { const l = porBodega.get(e.bodegaId); if (l) l.push(e); else porBodega.set(e.bodegaId, [e]); }
    const movs: string[] = [];
    for (const [bodegaId, items] of porBodega) {
      const m = await registrarMovimientoBodega(tx, {
        tipo: "ENTRADA", bodegaId, fecha: fechaCarga, observacion: `Carga inicial de existencias desde Excel (${nombreArchivo})`.slice(0, 500),
        items: items.map((e) => ({ productoId: idPorCodigo.get(e.codigo)!, cantidad: e.cantidad, costoUnitario: e.costo })),
      }, u);
      movs.push(m.numero);
    }
    await auditar(tx, u, "IMPORTAR", "CargaInicial", null, `Carga inicial de existencias desde «${nombreArchivo}»: ${ok.length} líneas, ${creados} productos nuevos`, undefined, { archivo: nombreArchivo, movimientos: movs });
    return { creados, movimientos: movs, mensaje: `Existencias cargadas: ${ok.length} línea(s), ${creados} producto(s) nuevo(s), entradas ${movs.join(", ")}` };
  }, { timeout: 300_000, maxWait: 10_000 });
}

/** Plantilla .xlsx con instrucciones y listas de referencia vigentes. */
export async function plantilla(tipo: TipoCarga): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "OPERIX Inventario";
  const cols = COLUMNAS[tipo];
  const ws = wb.addWorksheet(tipo === "bienes" ? "Bienes" : "Existencias");
  ws.columns = cols.map((c) => ({ header: c.titulo, key: c.clave, width: c.ancho ?? 14 }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).eachCell((c, n) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: cols[n - 1].requerido ? "FF1E3A8A" : "FF64748B" } }; c.note = cols[n - 1].ayuda; });
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const ins = wb.addWorksheet("Instrucciones");
  ins.columns = [{ header: "Columna", width: 26 }, { header: "Obligatoria", width: 12 }, { header: "Descripción", width: 90 }];
  ins.getRow(1).font = { bold: true };
  for (const c of cols) ins.addRow([c.titulo, c.requerido ? "Sí" : "No", c.ayuda]);
  ins.addRow([]);
  ins.addRow(["Complete la primera hoja desde la fila 2. No cambie los encabezados. Máximo " + MAX_FILAS + " filas por archivo."]);
  ins.addRow(["El sistema valida todo el archivo antes de grabar; si hay errores no se registra ninguna fila."]);
  const ref = async (nombre: string, cab: string[], filas: (string | number | null)[][]) => {
    const h = wb.addWorksheet(nombre);
    h.addRow(cab).font = { bold: true };
    filas.forEach((f) => h.addRow(f));
    h.columns.forEach((c) => { c.width = 28; });
  };
  if (tipo === "bienes") {
    const [cl, ce, ub, re] = await Promise.all([
      prisma.clasificacion.findMany({ where: { activa: true, nivel: 4 }, orderBy: { codigo: "asc" }, select: { codigo: true, nombre: true, vidaUtilMeses: true, depreciable: true } }),
      prisma.centroCosto.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, select: { codigo: true, nombre: true } }),
      prisma.ubicacion.findMany({ where: { activo: true }, orderBy: { codigo: "asc" }, select: { codigo: true, nombre: true, centroCosto: { select: { codigo: true } } } }),
      prisma.responsable.findMany({ where: { activo: true }, orderBy: { nombre: "asc" }, select: { rut: true, nombre: true } }),
    ]);
    await ref("Clasificaciones", ["codigo", "nombre", "vida_util_meses", "depreciable"], cl.map((c) => [c.codigo, c.nombre, c.vidaUtilMeses, c.depreciable ? "SI" : "NO"]));
    await ref("Centros", ["codigo", "nombre"], ce.map((c) => [c.codigo, c.nombre]));
    await ref("Ubicaciones", ["centro_costo_codigo", "codigo", "nombre"], ub.map((c) => [c.centroCosto.codigo, c.codigo, c.nombre]));
    await ref("Responsables", ["rut", "nombre"], re.map((c) => [c.rut, c.nombre]));
  } else {
    const [bo, fa] = await Promise.all([
      prisma.bodega.findMany({ where: { activa: true }, orderBy: { codigo: "asc" }, select: { codigo: true, nombre: true } }),
      prisma.familiaProducto.findMany({ where: { activa: true }, orderBy: { codigo: "asc" }, select: { codigo: true, nombre: true } }),
    ]);
    await ref("Bodegas", ["codigo", "nombre"], bo.map((c) => [c.codigo, c.nombre]));
    await ref("Familias", ["codigo", "nombre"], fa.map((c) => [c.codigo, c.nombre]));
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}
