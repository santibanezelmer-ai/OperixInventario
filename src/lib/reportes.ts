import { prisma, Prisma, type Tx } from "./db";
import { EN_WORKERS } from "./plataforma";
import { AppError } from "./errors";
import { tiene, type UsuarioSesion } from "./auth";
import { whereActivos, type FiltrosActivo } from "./filtros-activos";
import { arbolClasificaciones } from "./catalogos";
import { etiqueta, periodoTexto, toNum, fmtFecha } from "./format";
import type { Columna, Reporte } from "./exportar";
import type { Permiso } from "./permisos";

type Sp = Record<string, string | undefined>;
/** Máximo de filas por informe: se arma en memoria antes de enviarlo. */
const MAX = Number(process.env.INFORME_MAX_FILAS) || (EN_WORKERS ? 20_000 : 50_000);
const TRAMO = 2000;

/**
 * Lee por tramos, dentro de una misma foto de la base, y conserva sólo lo que devuelve `mapear`
 * (undefined = nada, para informes que acumulan). El orden de la consulta debe terminar en una columna única.
 */
async function leer<T, R>(consulta: (db: Tx, p: { skip: number; take: number }) => Promise<T[]>, mapear: (x: T) => R | undefined): Promise<R[]> {
  return prisma.$transaction(async (db) => {
    const r: R[] = [];
    for (let skip = 0; ; skip += TRAMO) {
      const filas = await consulta(db, { skip, take: TRAMO });
      for (const f of filas) { const x = mapear(f); if (x !== undefined) r.push(x); }
      if (r.length > MAX) throw new AppError(`El informe supera las ${MAX.toLocaleString("es-CL")} filas. Acótelo con los filtros (fechas, centro de costo u otros) y genere varios.`, 422);
      if (filas.length < TRAMO) return r;
    }
  }, { isolationLevel: "RepeatableRead", timeout: 120_000, maxWait: 20_000 });
}
const libro = (a: { valorActualizado: unknown; depreciacionAcumulada: unknown }) => toNum(a.valorActualizado as number) - toNum(a.depreciacionAcumulada as number);
const rango = (sp: Sp, campo: string) => (sp.desde || sp.hasta ? { [campo]: { ...(sp.desde ? { gte: new Date(sp.desde) } : {}), ...(sp.hasta ? { lt: new Date(new Date(sp.hasta).getTime() + 86400000) } : {}) } } : {});
const textoRango = (sp: Sp) => (sp.desde || sp.hasta ? `Período: ${sp.desde ? fmtFecha(new Date(sp.desde)) : "inicio"} a ${sp.hasta ? fmtFecha(new Date(sp.hasta)) : "hoy"}` : "Todo el período");
const centrosUsuario = (u: UsuarioSesion) => (u.centros ? { in: u.centros } : undefined);

const COLS_ACTIVO: Columna[] = [
  { clave: "codigo", titulo: "Código", ancho: 16 }, { clave: "descripcion", titulo: "Descripción", ancho: 40 }, { clave: "marca", titulo: "Marca", ancho: 14 }, { clave: "modelo", titulo: "Modelo", ancho: 14 },
  { clave: "serie", titulo: "Serie", ancho: 16 }, { clave: "clasificacion", titulo: "Clasificación" }, { clave: "cuenta", titulo: "Cuenta contable" }, { clave: "centro", titulo: "Centro de costo" },
  { clave: "ubicacion", titulo: "Ubicación" }, { clave: "responsable", titulo: "Responsable" }, { clave: "fechaAdquisicion", titulo: "F. adquisición", tipo: "fecha" },
  { clave: "valorAdquisicion", titulo: "Valor adquisición", tipo: "monto" }, { clave: "valorActualizado", titulo: "Valor actualizado", tipo: "monto" },
  { clave: "depreciacionAcumulada", titulo: "Dep. acumulada", tipo: "monto" }, { clave: "valorLibro", titulo: "Valor libro", tipo: "monto" },
  { clave: "estado", titulo: "Estado", ancho: 10 }, { clave: "situacion", titulo: "Situación", ancho: 14 },
];

const INCLUIR_ACTIVO = { clasificacion: true, centroCosto: true, ubicacion: true, responsable: true } satisfies Prisma.ActivoInclude;
async function activosBase<R>(sp: Sp, u: UsuarioSesion, mapear: (a: Prisma.ActivoGetPayload<{ include: typeof INCLUIR_ACTIVO }>) => R | undefined) {
  const where = await whereActivos({ situacion: "ACTIVOS", ...sp } as FiltrosActivo, u);
  return leer((db, tramo) => db.activo.findMany({ where, orderBy: { codigo: "asc" }, ...tramo, include: INCLUIR_ACTIVO }), mapear);
}

/** Cuenta de activo efectiva (la de la clasificación o la de su ancestro más cercano). */
async function cuentaDeClasificacion() {
  const a = await arbolClasificaciones();
  const cuentas = new Map((await prisma.cuentaContable.findMany()).map((c) => [c.id, `${c.codigo} ${c.nombre}`]));
  return (id: number): string => {
    let c = a.porId.get(id);
    while (c) { if (c.cuentaActivoId) return cuentas.get(c.cuentaActivoId) ?? ""; c = c.padreId ? a.porId.get(c.padreId) : undefined; }
    return "Sin cuenta";
  };
}

type Def = { titulo: string; permisos: Permiso[]; descripcion: string; filtros: string[]; generar: (sp: Sp, u: UsuarioSesion) => Promise<Reporte> };

function resumen(titulo: string, agrupar: "centro" | "cuenta" | "responsable" | "clasificacion" | "ubicacion"): Def {
  return {
    titulo, permisos: ["activos.ver"], descripcion: "Cantidad de bienes y valores agregados", filtros: ["centro", "situacion"],
    generar: async (sp, u) => {
      const cuentaDe = agrupar === "cuenta" ? await cuentaDeClasificacion() : null;
      const arbol = agrupar === "clasificacion" ? await arbolClasificaciones() : null;
      const g = new Map<string, { grupo: string; cantidad: number; valorAdquisicion: number; valorActualizado: number; depreciacionAcumulada: number; valorLibro: number }>();
      await activosBase(sp, u, (a) => {
        const k = agrupar === "centro" ? `${a.centroCosto.codigo} ${a.centroCosto.nombre}`
          : agrupar === "cuenta" ? cuentaDe!(a.clasificacionId)
          : agrupar === "responsable" ? (a.responsable ? `${a.responsable.nombre} (${a.responsable.rut})` : "Sin responsable")
          : agrupar === "ubicacion" ? (a.ubicacion ? `${a.centroCosto.nombre} › ${a.ubicacion.nombre}` : `${a.centroCosto.nombre} › sin ubicación`)
          : `${a.clasificacion.codigo} ${arbol!.ruta(a.clasificacionId)}`;
        const x = g.get(k) ?? { grupo: k, cantidad: 0, valorAdquisicion: 0, valorActualizado: 0, depreciacionAcumulada: 0, valorLibro: 0 };
        x.cantidad++; x.valorAdquisicion += toNum(a.valorAdquisicion); x.valorActualizado += toNum(a.valorActualizado); x.depreciacionAcumulada += toNum(a.depreciacionAcumulada); x.valorLibro += libro(a);
        g.set(k, x);
      });
      return {
        titulo, subtitulo: sp.situacion === "DADO_DE_BAJA" ? "Bienes dados de baja" : "Bienes vigentes (excluye bajas)",
        columnas: [{ clave: "grupo", titulo: titulo.replace("Resumen por ", "").replace(/^./, (c) => c.toUpperCase()), ancho: 50 }, { clave: "cantidad", titulo: "Cantidad", tipo: "numero" }, { clave: "valorAdquisicion", titulo: "Valor adquisición", tipo: "monto" }, { clave: "valorActualizado", titulo: "Valor actualizado", tipo: "monto" }, { clave: "depreciacionAcumulada", titulo: "Dep. acumulada", tipo: "monto" }, { clave: "valorLibro", titulo: "Valor libro", tipo: "monto" }],
        filas: [...g.values()].sort((a, b) => a.grupo.localeCompare(b.grupo)), totales: ["cantidad", "valorAdquisicion", "valorActualizado", "depreciacionAcumulada", "valorLibro"],
      };
    },
  };
}

export const REPORTES: Record<string, Def> = {
  activos: {
    titulo: "Nómina de bienes", permisos: ["activos.ver"], descripcion: "Detalle de bienes con valores contables y asignación", filtros: ["centro", "situacion", "responsable", "desde", "hasta"],
    generar: async (sp, u) => {
      const cuentaDe = await cuentaDeClasificacion();
      const filas = await activosBase(sp, u, (a) => ({
        codigo: a.codigo, descripcion: a.descripcion, marca: a.marca, modelo: a.modelo, serie: a.serie, clasificacion: `${a.clasificacion.codigo} ${a.clasificacion.nombre}`, cuenta: cuentaDe(a.clasificacionId),
        centro: a.centroCosto.nombre, ubicacion: a.ubicacion?.nombre, responsable: a.responsable?.nombre, fechaAdquisicion: a.fechaAdquisicion,
        valorAdquisicion: toNum(a.valorAdquisicion), valorActualizado: toNum(a.valorActualizado), depreciacionAcumulada: toNum(a.depreciacionAcumulada), valorLibro: libro(a),
        estado: etiqueta(a.estadoConservacion), situacion: etiqueta(a.situacion),
      }));
      return { titulo: "Nómina de bienes", subtitulo: sp.q ? `Búsqueda: ${sp.q}` : undefined, columnas: COLS_ACTIVO, filas, totales: ["valorAdquisicion", "valorActualizado", "depreciacionAcumulada", "valorLibro"], horizontal: true };
    },
  },
  "resumen-centro": resumen("Resumen por centro de costo", "centro"),
  "resumen-cuenta": resumen("Resumen por cuenta contable", "cuenta"),
  "resumen-responsable": resumen("Resumen por responsable", "responsable"),
  "resumen-clasificacion": resumen("Resumen por clasificación", "clasificacion"),
  "resumen-ubicacion": resumen("Resumen por ubicación", "ubicacion"),
  movimientos: {
    titulo: "Historial de movimientos de bienes", permisos: ["movimientos.ver"], descripcion: "Altas, traslados, cambios de responsable, préstamos, mantenciones y bajas", filtros: ["tipo", "desde", "hasta"],
    generar: async (sp, u) => {
      const us = new Map((await prisma.usuario.findMany({ select: { id: true, nombre: true } })).map((x) => [x.id, x.nombre]));
      const filas = await leer((db, tramo) => db.movimientoActivo.findMany({
        where: { ...(sp.tipo ? { tipo: sp.tipo as "ALTA" } : {}), ...rango(sp, "fecha"), ...(u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {}) },
        orderBy: [{ fecha: "desc" }, { id: "desc" }], ...tramo,
        include: { activo: { select: { codigo: true, descripcion: true } }, centroOrigen: true, centroDestino: true, responsableOrigen: true, responsableDestino: true, ubicacionDestino: true },
      }), (m) => ({ fecha: m.fecha, codigo: m.activo.codigo, descripcion: m.activo.descripcion, tipo: etiqueta(m.tipo), origen: m.centroOrigen?.nombre, destino: [m.centroDestino?.nombre, m.ubicacionDestino?.nombre].filter(Boolean).join(" › "), respOrigen: m.responsableOrigen?.nombre, respDestino: m.responsableDestino?.nombre, usuario: m.usuarioId ? us.get(m.usuarioId) : "", detalle: m.detalle }));
      return {
        titulo: "Historial de movimientos de bienes", subtitulo: [sp.tipo ? `Tipo: ${etiqueta(sp.tipo)}` : null, textoRango(sp)].filter(Boolean).join(" · "), horizontal: true,
        columnas: [{ clave: "fecha", titulo: "Fecha", tipo: "fechaHora" }, { clave: "codigo", titulo: "Código" }, { clave: "descripcion", titulo: "Bien", ancho: 36 }, { clave: "tipo", titulo: "Tipo" }, { clave: "origen", titulo: "Centro origen" }, { clave: "destino", titulo: "Centro destino" }, { clave: "respOrigen", titulo: "Resp. anterior" }, { clave: "respDestino", titulo: "Resp. nuevo" }, { clave: "usuario", titulo: "Usuario" }, { clave: "detalle", titulo: "Detalle", ancho: 50 }],
        filas: filas,
      };
    },
  },
  bajas: {
    titulo: "Bienes dados de baja", permisos: ["movimientos.ver", "bajas.aprobar"], descripcion: "Bajas con resolución y destino final (donación, remate, reciclaje, destrucción)", filtros: ["desde", "hasta", "destino"],
    generar: async (sp, u) => {
      const filas = await leer((db, tramo) => db.activo.findMany({
        where: { situacion: "DADO_DE_BAJA", ...(u.centros ? { centroCostoId: { in: u.centros } } : {}), ...rango(sp, "fechaBaja"), ...(sp.destino ? { destinoFinal: sp.destino as "DONACION" } : {}) },
        orderBy: [{ fechaBaja: "desc" }, { id: "desc" }], ...tramo, include: { centroCosto: true, movimientos: { where: { tipo: "BAJA" }, take: 1, include: { solicitud: { select: { numero: true, resolucionNumero: true } } } } },
      }), (a) => ({ codigo: a.codigo, descripcion: a.descripcion, centro: a.centroCosto.nombre, fechaBaja: a.fechaBaja, solicitud: a.movimientos[0]?.solicitud?.numero, resolucion: a.movimientos[0]?.solicitud?.resolucionNumero, valorActualizado: toNum(a.valorActualizado), depreciacionAcumulada: toNum(a.depreciacionAcumulada), valorLibro: libro(a), destino: etiqueta(a.destinoFinal), fechaDestino: a.destinoFinalFecha, detalleDestino: a.destinoFinalDetalle }));
      return {
        titulo: "Bienes dados de baja", subtitulo: textoRango(sp), horizontal: true,
        columnas: [{ clave: "codigo", titulo: "Código" }, { clave: "descripcion", titulo: "Descripción", ancho: 36 }, { clave: "centro", titulo: "Centro" }, { clave: "fechaBaja", titulo: "Fecha baja", tipo: "fecha" }, { clave: "solicitud", titulo: "Solicitud" }, { clave: "resolucion", titulo: "Resolución" }, { clave: "valorActualizado", titulo: "Valor actualizado", tipo: "monto" }, { clave: "depreciacionAcumulada", titulo: "Dep. acumulada", tipo: "monto" }, { clave: "valorLibro", titulo: "Valor libro", tipo: "monto" }, { clave: "destino", titulo: "Destino final" }, { clave: "fechaDestino", titulo: "F. ejecución", tipo: "fecha" }, { clave: "detalleDestino", titulo: "Detalle destino", ancho: 36 }],
        filas: filas,
        totales: ["valorActualizado", "depreciacionAcumulada", "valorLibro"],
      };
    },
  },
  depreciacion: {
    titulo: "Depreciación y corrección monetaria", permisos: ["contabilidad.ver"], descripcion: "Detalle por bien de un proceso contable (o del último procesado)", filtros: ["proceso"],
    generar: async (sp, u) => {
      const p = sp.proceso ? await prisma.procesoContable.findUnique({ where: { id: Number(sp.proceso) } }) : await prisma.procesoContable.findFirst({ where: { estado: "PROCESADO" }, orderBy: [{ anio: "desc" }, { mes: "desc" }, { id: "desc" }] });
      if (!p) throw new AppError("No hay procesos contables registrados", 404);
      const det = await leer((db, tramo) => db.procesoDetalle.findMany({ where: { procesoId: p.id, ...(u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {}) }, include: { activo: { include: { centroCosto: true, clasificacion: true } } }, orderBy: { activo: { codigo: "asc" } }, ...tramo }), (d) => ({ codigo: d.activo.codigo, descripcion: d.activo.descripcion, centro: d.activo.centroCosto.nombre, clasificacion: d.activo.clasificacion.nombre, valorBase: toNum(d.valorBase), porcentaje: toNum(d.porcentaje), monto: toNum(d.monto), ajusteDep: toNum(d.ajusteDepAcum), valorActNuevo: toNum(d.valorActNuevo), depAcumNueva: toNum(d.depAcumNueva), valorLibro: toNum(d.valorActNuevo) - toNum(d.depAcumNueva) }));
      const cm = p.tipo === "CORRECCION_MONETARIA";
      return {
        titulo: `${etiqueta(p.tipo)} — ${periodoTexto(p.anio, p.mes)}`, subtitulo: `Proceso N° ${p.id} · ${etiqueta(p.estado)}`, horizontal: true,
        columnas: [{ clave: "codigo", titulo: "Código" }, { clave: "descripcion", titulo: "Descripción", ancho: 36 }, { clave: "centro", titulo: "Centro" }, { clave: "clasificacion", titulo: "Clasificación" }, { clave: "valorBase", titulo: "Valor base", tipo: "monto" }, ...(cm ? [{ clave: "porcentaje", titulo: "% factor", tipo: "numero" as const }] : []), { clave: "monto", titulo: cm ? "Corrección" : "Depreciación del período", tipo: "monto" }, ...(cm ? [{ clave: "ajusteDep", titulo: "CM dep. acumulada", tipo: "monto" as const }] : []), { clave: "valorActNuevo", titulo: "Valor actualizado", tipo: "monto" }, { clave: "depAcumNueva", titulo: "Dep. acumulada", tipo: "monto" }, { clave: "valorLibro", titulo: "Valor libro", tipo: "monto" }],
        filas: det,
        totales: ["valorBase", "monto", "ajusteDep", "valorActNuevo", "depAcumNueva", "valorLibro"],
      };
    },
  },
  asientos: {
    titulo: "Libro de asientos contables", permisos: ["contabilidad.ver"], descripcion: "Asientos de alta, depreciación, corrección monetaria y bajas, por línea", filtros: ["anio", "mes", "tipo", "proceso"],
    generar: async (sp) => {
      const where: Prisma.AsientoContableWhereInput = { ...(sp.anio ? { anio: Number(sp.anio) } : {}), ...(sp.mes ? { mes: Number(sp.mes) } : {}), ...(sp.tipo ? { tipo: sp.tipo as "BAJA" } : {}), ...(sp.proceso ? { procesoId: Number(sp.proceso) } : {}) };
      const lineas = await leer((db, tramo) => db.asientoLinea.findMany({ where: { asiento: where }, include: { asiento: true, cuenta: true, centroCosto: true }, orderBy: [{ asiento: { numero: "asc" } }, { id: "asc" }], ...tramo }), (l) => ({ numero: l.asiento.numero, fecha: l.asiento.fecha, tipo: etiqueta(l.asiento.tipo), glosa: l.glosa ?? l.asiento.glosa, cuentaCodigo: l.cuenta.codigo, cuentaNombre: l.cuenta.nombre, centro: l.centroCosto?.nombre, debe: toNum(l.debe), haber: toNum(l.haber), estado: l.asiento.anulado ? "Anulado" : "Vigente" }));
      return {
        titulo: "Libro de asientos contables", subtitulo: [sp.anio && sp.mes ? periodoTexto(Number(sp.anio), Number(sp.mes)) : sp.anio ? `Año ${sp.anio}` : "Todos los períodos", sp.tipo ? etiqueta(sp.tipo) : null].filter(Boolean).join(" · "), horizontal: true,
        columnas: [{ clave: "numero", titulo: "N° asiento", tipo: "numero" }, { clave: "fecha", titulo: "Fecha", tipo: "fecha" }, { clave: "tipo", titulo: "Tipo" }, { clave: "glosa", titulo: "Glosa", ancho: 40 }, { clave: "cuentaCodigo", titulo: "Cuenta" }, { clave: "cuentaNombre", titulo: "Nombre cuenta", ancho: 30 }, { clave: "centro", titulo: "Centro de costo" }, { clave: "debe", titulo: "Debe", tipo: "monto" }, { clave: "haber", titulo: "Haber", tipo: "monto" }, { clave: "estado", titulo: "Estado" }],
        filas: lineas,
        totales: ["debe", "haber"],
      };
    },
  },
  inventario: {
    titulo: "Informe de inventario físico", permisos: ["inventario.ver"], descripcion: "Encontrados, faltantes, diferencias de ubicación y no registrados de una campaña", filtros: ["campana"],
    generar: async (sp, u) => {
      const c = sp.campana ? await prisma.campanaInventario.findUnique({ where: { id: Number(sp.campana) } }) : await prisma.campanaInventario.findFirst({ orderBy: { id: "desc" } });
      if (!c) throw new AppError("No hay campañas de inventario", 404);
      const cc = centrosUsuario(u);
      const [ubics, cens] = await Promise.all([prisma.ubicacion.findMany({ select: { id: true, nombre: true } }), prisma.centroCosto.findMany({ select: { id: true, nombre: true } })]);
      const ubic = new Map(ubics.map((x) => [x.id, x.nombre])), cen = new Map(cens.map((x) => [x.id, x.nombre]));
      const det = await leer((db, tramo) => db.campanaDetalle.findMany({ where: { campanaId: c.id, ...(cc ? { centroEsperadoId: cc } : {}) }, include: { activo: { select: { codigo: true, descripcion: true, serie: true } }, centroEsperado: true }, orderBy: { activo: { codigo: "asc" } }, ...tramo }), (d) => {
          const difCentro = d.encontrado && d.centroEncontradoId && d.centroEncontradoId !== d.centroEsperadoId;
          const difUbic = d.encontrado && !difCentro && d.ubicacionEsperadaId && d.ubicacionEncontradaId && d.ubicacionEncontradaId !== d.ubicacionEsperadaId;
          return { codigo: d.activo.codigo, descripcion: d.activo.descripcion, serie: d.activo.serie, esperado: [d.centroEsperado.nombre, d.ubicacionEsperadaId ? ubic.get(d.ubicacionEsperadaId) : null].filter(Boolean).join(" › "), resultado: d.encontrado ? "Encontrado" : "Faltante", encontradoEn: d.encontrado ? [d.centroEncontradoId ? cen.get(d.centroEncontradoId) : null, d.ubicacionEncontradaId ? ubic.get(d.ubicacionEncontradaId) : null].filter(Boolean).join(" › ") : "", diferencia: difCentro ? "Otro centro" : difUbic ? "Otra ubicación" : "", estadoFisico: etiqueta(d.estadoFisico ?? null), fecha: d.fechaLectura, observacion: d.observacion };
        });
      const noReg = await prisma.lecturaInventario.findMany({ where: { campanaId: c.id, tipo: { in: ["NO_REGISTRADO", "FUERA_DE_ALCANCE"] }, ...(cc ? { centroCostoId: cc } : {}) }, include: { centroCosto: true, ubicacion: true }, orderBy: { createdAt: "asc" } });
      const enc = det.filter((d) => d.resultado === "Encontrado").length;
      return {
        titulo: `Inventario físico ${c.codigo} — ${c.nombre}`, subtitulo: `${etiqueta(c.estado)} · ${det.length} bienes esperados · ${enc} encontrados · ${det.length - enc} faltantes · ${noReg.length} lecturas no registradas/fuera de alcance`, horizontal: true,
        columnas: [{ clave: "codigo", titulo: "Código" }, { clave: "descripcion", titulo: "Descripción", ancho: 36 }, { clave: "serie", titulo: "Serie" }, { clave: "esperado", titulo: "Ubicación esperada", ancho: 30 }, { clave: "resultado", titulo: "Resultado" }, { clave: "encontradoEn", titulo: "Encontrado en", ancho: 30 }, { clave: "diferencia", titulo: "Diferencia" }, { clave: "estadoFisico", titulo: "Estado físico" }, { clave: "fecha", titulo: "Lectura", tipo: "fechaHora" }, { clave: "observacion", titulo: "Observación", ancho: 30 }],
        filas: det,
        anexos: [{ titulo: "No registrados y fuera de alcance", columnas: [{ clave: "codigo", titulo: "Código leído" }, { clave: "tipo", titulo: "Tipo" }, { clave: "lugar", titulo: "Lugar", ancho: 30 }, { clave: "descripcion", titulo: "Descripción", ancho: 40 }, { clave: "fecha", titulo: "Fecha", tipo: "fechaHora" }], filas: noReg.map((l) => ({ codigo: l.codigoLeido, tipo: etiqueta(l.tipo), lugar: [l.centroCosto?.nombre, l.ubicacion?.nombre].filter(Boolean).join(" › "), descripcion: l.descripcion, fecha: l.createdAt })) }],
      };
    },
  },
  stock: {
    titulo: "Stock valorizado por bodega", permisos: ["bodegas.ver"], descripcion: "Existencias, costo promedio, valorización y stock crítico", filtros: ["centro", "bodega", "critico"],
    generar: async (sp, u) => {
      const filas = await leer((db, tramo) => db.stockBodega.findMany({
        where: {
          ...(sp.bodega ? { bodegaId: Number(sp.bodega) } : {}),
          bodega: { ...(u.centros ? { centroCostoId: { in: u.centros } } : {}), ...(sp.centro ? { centroCostoId: Number(sp.centro) } : {}) },
          OR: [{ cantidad: { not: 0 } }, { stockMinimo: { gt: 0 } }],
        },
        include: { bodega: { include: { centroCosto: true } }, producto: { include: { familia: true } } }, orderBy: [{ bodega: { centroCosto: { codigo: "asc" } } }, { bodega: { nombre: "asc" } }, { producto: { nombre: "asc" } }, { bodegaId: "asc" }, { productoId: "asc" }], ...tramo,
      }), (s) => {
        const min = s.stockMinimo != null ? toNum(s.stockMinimo) : toNum(s.producto.stockMinimo);
        const cant = toNum(s.cantidad);
        return { centro: s.bodega.centroCosto.nombre, bodega: s.bodega.nombre, codigo: s.producto.codigo, producto: s.producto.nombre, familia: s.producto.familia.nombre, unidad: s.producto.unidad, cantidad: cant, minimo: min, critico: min > 0 && cant <= min ? "Sí" : "", costo: toNum(s.costoPromedio), valor: Math.round(cant * toNum(s.costoPromedio)) };
      });
      const datos = filas.filter((x) => !sp.critico || x.critico);
      return {
        titulo: sp.critico ? "Productos con stock crítico" : "Stock valorizado por bodega", subtitulo: `Valorización a costo promedio ponderado`,
        columnas: [{ clave: "centro", titulo: "Centro de costo" }, { clave: "bodega", titulo: "Bodega" }, { clave: "codigo", titulo: "Código" }, { clave: "producto", titulo: "Producto", ancho: 36 }, { clave: "familia", titulo: "Familia" }, { clave: "unidad", titulo: "Unidad", ancho: 8 }, { clave: "cantidad", titulo: "Stock", tipo: "numero" }, { clave: "minimo", titulo: "Stock mínimo", tipo: "numero" }, { clave: "critico", titulo: "Crítico", ancho: 8 }, { clave: "costo", titulo: "Costo prom.", tipo: "monto" }, { clave: "valor", titulo: "Valorización", tipo: "monto" }],
        filas: datos, totales: ["valor"],
      };
    },
  },
  productos: {
    titulo: "Catálogo de productos", permisos: ["bodegas.ver"], descripcion: "Productos por familia con códigos de barra y stock total", filtros: [],
    generar: async () => {
      const ps = await leer((db, tramo) => db.producto.findMany({ include: { familia: true, codigosBarra: true, stocks: true }, orderBy: [{ familia: { nombre: "asc" } }, { nombre: "asc" }, { id: "asc" }], ...tramo }), (p) => ({ familia: p.familia.nombre, codigo: p.codigo, nombre: p.nombre, unidad: p.unidad, barras: p.codigosBarra.map((c) => c.codigo).join(", "), minimo: toNum(p.stockMinimo), stock: p.stocks.reduce((s, x) => s + toNum(x.cantidad), 0), valor: Math.round(p.stocks.reduce((s, x) => s + toNum(x.cantidad) * toNum(x.costoPromedio), 0)), estado: p.activo ? "Activo" : "Inactivo" }));
      return {
        titulo: "Catálogo de productos",
        columnas: [{ clave: "familia", titulo: "Familia" }, { clave: "codigo", titulo: "Código" }, { clave: "nombre", titulo: "Producto", ancho: 36 }, { clave: "unidad", titulo: "Unidad", ancho: 8 }, { clave: "barras", titulo: "Códigos de barra", ancho: 30 }, { clave: "minimo", titulo: "Stock mínimo", tipo: "numero" }, { clave: "stock", titulo: "Stock total", tipo: "numero" }, { clave: "valor", titulo: "Valorización", tipo: "monto" }, { clave: "estado", titulo: "Estado" }],
        filas: ps,
        totales: ["valor"],
      };
    },
  },
  kardex: {
    titulo: "Kardex de producto", permisos: ["bodegas.ver"], descripcion: "Movimientos valorizados de un producto en una bodega", filtros: ["bodega", "producto", "desde", "hasta"],
    generar: async (sp, u) => {
      if (!sp.bodega || !sp.producto) throw new AppError("Seleccione bodega y producto");
      const [b, p] = await Promise.all([prisma.bodega.findUnique({ where: { id: Number(sp.bodega) } }), prisma.producto.findUnique({ where: { id: Number(sp.producto) } })]);
      if (!b || !p) throw new AppError("Bodega o producto no encontrado", 404);
      if (u.centros && !u.centros.includes(b.centroCostoId)) throw new AppError("Sin acceso a la bodega", 403);
      const k = await leer((db, tramo) => db.kardex.findMany({ where: { bodegaId: b.id, productoId: p.id, ...rango(sp, "fecha") }, include: { movimiento: { select: { numero: true, observacion: true } } }, orderBy: [{ fecha: "asc" }, { id: "asc" }], ...tramo }), (x) => ({ fecha: x.fecha, numero: x.movimiento.numero, tipo: etiqueta(x.tipo), detalle: x.movimiento.observacion, entrada: toNum(x.entrada), salida: toNum(x.salida), costo: toNum(x.costoUnitario), saldo: toNum(x.saldoCantidad), costoProm: toNum(x.saldoCostoProm), valor: toNum(x.saldoValor) }));
      return {
        titulo: `Kardex ${p.codigo} ${p.nombre}`, subtitulo: `Bodega ${b.nombre} · Unidad ${p.unidad} · ${textoRango(sp)}`, horizontal: true,
        columnas: [{ clave: "fecha", titulo: "Fecha", tipo: "fecha" }, { clave: "numero", titulo: "Documento" }, { clave: "tipo", titulo: "Tipo" }, { clave: "detalle", titulo: "Detalle", ancho: 36 }, { clave: "entrada", titulo: "Entrada", tipo: "numero" }, { clave: "salida", titulo: "Salida", tipo: "numero" }, { clave: "costo", titulo: "Costo unit.", tipo: "monto" }, { clave: "saldo", titulo: "Saldo", tipo: "numero" }, { clave: "costoProm", titulo: "Costo prom.", tipo: "monto" }, { clave: "valor", titulo: "Saldo valorizado", tipo: "monto" }],
        filas: k,
        totales: ["entrada", "salida"],
      };
    },
  },
  "movimientos-bodega": {
    titulo: "Movimientos de bodega", permisos: ["bodegas.ver"], descripcion: "Entradas, salidas, traspasos y ajustes detallados por producto", filtros: ["bodega", "tipo", "desde", "hasta"],
    generar: async (sp, u) => {
      const bod = sp.bodega ? [Number(sp.bodega)] : u.centros ? (await prisma.bodega.findMany({ where: { centroCostoId: { in: u.centros } }, select: { id: true } })).map((b) => b.id) : null;
      const det = await leer((db, tramo) => db.movimientoBodegaDetalle.findMany({
        where: { movimiento: { ...(bod ? { OR: [{ bodegaId: { in: bod } }, { bodegaDestinoId: { in: bod } }] } : {}), ...(sp.tipo ? { tipo: sp.tipo as "ENTRADA" } : {}), ...rango(sp, "fecha"), ...(sp.q ? { numero: { contains: sp.q, mode: "insensitive" as const } } : {}) } },
        include: { producto: true, movimiento: { include: { bodega: true, bodegaDestino: true, centroDestino: true, proveedor: true, documento: true } } }, orderBy: [{ movimiento: { fecha: "desc" } }, { movimientoId: "desc" }, { id: "asc" }], ...tramo,
      }), (d) => ({ fecha: d.movimiento.fecha, numero: d.movimiento.numero, tipo: etiqueta(d.movimiento.tipo), bodega: d.movimiento.bodega.nombre, destino: d.movimiento.bodegaDestino?.nombre ?? d.movimiento.centroDestino?.nombre ?? d.movimiento.proveedor?.razonSocial ?? (d.movimiento.documento ? `Doc. ${d.movimiento.documento.numero}` : ""), codigo: d.producto.codigo, producto: d.producto.nombre, cantidad: toNum(d.cantidad), costo: toNum(d.costoUnitario), total: toNum(d.total) }));
      return {
        titulo: "Movimientos de bodega", subtitulo: [sp.tipo ? etiqueta(sp.tipo) : null, textoRango(sp)].filter(Boolean).join(" · "), horizontal: true,
        columnas: [{ clave: "fecha", titulo: "Fecha", tipo: "fecha" }, { clave: "numero", titulo: "N°" }, { clave: "tipo", titulo: "Tipo" }, { clave: "bodega", titulo: "Bodega" }, { clave: "destino", titulo: "Destino / origen" }, { clave: "codigo", titulo: "Código" }, { clave: "producto", titulo: "Producto", ancho: 30 }, { clave: "cantidad", titulo: "Cantidad", tipo: "numero" }, { clave: "costo", titulo: "Costo unit.", tipo: "monto" }, { clave: "total", titulo: "Total", tipo: "monto" }],
        filas: det,
        totales: ["total"],
      };
    },
  },
  "bodega-centro": {
    titulo: "Consumo de bodega por centro de costo", permisos: ["bodegas.ver"], descripcion: "Salidas de bodega valorizadas a costo promedio, agrupadas por centro de costo de destino y producto", filtros: ["centro", "bodega", "desde", "hasta"],
    generar: async (sp, u) => {
      const g = new Map<string, { centro: string; codigo: string; producto: string; familia: string; unidad: string; cantidad: number; valor: number; salidas: number }>();
      await leer((db, tramo) => db.movimientoBodegaDetalle.findMany({
        where: { movimiento: {
          tipo: "SALIDA", ...rango(sp, "fecha"),
          ...(sp.bodega ? { bodegaId: Number(sp.bodega) } : {}),
          ...(sp.centro ? { centroCostoDestinoId: Number(sp.centro) } : {}),
          ...(u.centros ? { OR: [{ centroCostoDestinoId: { in: u.centros } }, { bodega: { centroCostoId: { in: u.centros } } }] } : {}),
        } },
        include: { producto: { include: { familia: true } }, movimiento: { select: { centroDestino: { select: { codigo: true, nombre: true } } } } }, orderBy: { id: "asc" }, ...tramo,
      }), (d) => {
        const c = d.movimiento.centroDestino;
        const centro = c ? `${c.codigo} ${c.nombre}` : "Sin centro de destino";
        const k = `${centro}|${d.productoId}`;
        const x = g.get(k) ?? { centro, codigo: d.producto.codigo, producto: d.producto.nombre, familia: d.producto.familia.nombre, unidad: d.producto.unidad, cantidad: 0, valor: 0, salidas: 0 };
        x.cantidad += toNum(d.cantidad); x.valor += toNum(d.total); x.salidas++;
        g.set(k, x);
      });
      const filas = [...g.values()].sort((a, b) => a.centro.localeCompare(b.centro) || a.producto.localeCompare(b.producto)).map((x) => ({ ...x, valor: Math.round(x.valor) }));
      return {
        titulo: "Consumo de bodega por centro de costo", subtitulo: textoRango(sp),
        columnas: [{ clave: "centro", titulo: "Centro de costo", ancho: 28 }, { clave: "codigo", titulo: "Código" }, { clave: "producto", titulo: "Producto", ancho: 32 }, { clave: "familia", titulo: "Familia" }, { clave: "unidad", titulo: "Unidad", ancho: 8 }, { clave: "salidas", titulo: "N° salidas", tipo: "numero" }, { clave: "cantidad", titulo: "Cantidad", tipo: "numero" }, { clave: "valor", titulo: "Valor", tipo: "monto" }],
        filas, totales: ["valor"],
      };
    },
  },
  prestamos: {
    titulo: "Préstamos de equipos", permisos: ["prestamos.ver"], descripcion: "Historial de préstamos con atrasos y responsables", filtros: ["estado", "desde", "hasta"],
    generar: async (sp, u) => {
      const ahora = new Date();
      const filas = await leer((db, tramo) => db.prestamo.findMany({
        where: { ...(u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {}), ...(sp.estado === "ATRASADO" ? { estado: "ENTREGADO", fechaDevolucionPrevista: { lt: ahora } } : sp.estado ? { estado: sp.estado as "ENTREGADO" } : {}), ...rango(sp, "fechaRetiro") },
        include: { activo: true, responsable: true }, orderBy: [{ fechaRetiro: "desc" }, { id: "desc" }], ...tramo,
      }), (p) => {
          const fin = p.fechaDevolucion ?? (p.estado === "ENTREGADO" ? ahora : null);
          const atraso = fin && fin > p.fechaDevolucionPrevista ? Math.floor((fin.getTime() - p.fechaDevolucionPrevista.getTime()) / 86400000) : 0;
          return { numero: p.numero, codigo: p.activo.codigo, bien: p.activo.descripcion, responsable: p.responsable.nombre, rut: p.responsable.rut, retiro: p.fechaRetiro, prevista: p.fechaDevolucionPrevista, devolucion: p.fechaDevolucion, estado: p.estado === "ENTREGADO" && p.fechaDevolucionPrevista < ahora ? "Atrasado" : etiqueta(p.estado), dias: atraso || null, motivo: p.motivo };
        });
      return {
        titulo: sp.estado === "ATRASADO" ? "Préstamos atrasados" : "Préstamos de equipos", subtitulo: textoRango(sp), horizontal: true,
        columnas: [{ clave: "numero", titulo: "N°" }, { clave: "codigo", titulo: "Código" }, { clave: "bien", titulo: "Bien", ancho: 30 }, { clave: "responsable", titulo: "Responsable" }, { clave: "rut", titulo: "RUT" }, { clave: "retiro", titulo: "Retiro", tipo: "fechaHora" }, { clave: "prevista", titulo: "Devolución prevista", tipo: "fechaHora" }, { clave: "devolucion", titulo: "Devuelto", tipo: "fechaHora" }, { clave: "estado", titulo: "Estado" }, { clave: "dias", titulo: "Días atraso", tipo: "numero" }, { clave: "motivo", titulo: "Motivo", ancho: 30 }],
        filas: filas,
      };
    },
  },
  mantenciones: {
    titulo: "Mantenciones y reparaciones", permisos: ["mantenciones.ver"], descripcion: "Mantenciones preventivas y correctivas con costos", filtros: ["estado", "desde", "hasta"],
    generar: async (sp, u) => {
      const filas = await leer((db, tramo) => db.mantencion.findMany({ where: { ...(u.centros ? { activo: { centroCostoId: { in: u.centros } } } : {}), ...(sp.estado ? { estado: sp.estado as "PROGRAMADA" } : {}), ...rango(sp, "fechaProgramada") }, include: { activo: { include: { centroCosto: true } }, proveedor: true }, orderBy: [{ fechaProgramada: "desc" }, { id: "desc" }], ...tramo }), (m) => ({ numero: m.numero, codigo: m.activo.codigo, bien: m.activo.descripcion, centro: m.activo.centroCosto.nombre, tipo: etiqueta(m.tipo), programada: m.fechaProgramada, termino: m.fechaTermino, proveedor: m.proveedor?.razonSocial, estado: etiqueta(m.estado), costo: toNum(m.costo), descripcion: m.descripcion }));
      return {
        titulo: "Mantenciones y reparaciones", subtitulo: textoRango(sp), horizontal: true,
        columnas: [{ clave: "numero", titulo: "N°" }, { clave: "codigo", titulo: "Código" }, { clave: "bien", titulo: "Bien", ancho: 30 }, { clave: "centro", titulo: "Centro" }, { clave: "tipo", titulo: "Tipo" }, { clave: "programada", titulo: "Programada", tipo: "fecha" }, { clave: "termino", titulo: "Término", tipo: "fechaHora" }, { clave: "proveedor", titulo: "Proveedor" }, { clave: "estado", titulo: "Estado" }, { clave: "costo", titulo: "Costo", tipo: "monto" }, { clave: "descripcion", titulo: "Descripción", ancho: 36 }],
        filas: filas,
        totales: ["costo"],
      };
    },
  },
  solicitudes: {
    titulo: "Solicitudes de productos", permisos: ["solicitudes.ver", "solicitudes.atender"], descripcion: "Solicitudes de fungibles por centro con cantidades solicitadas y entregadas", filtros: ["estado", "desde", "hasta"],
    generar: async (sp, u) => {
      const det = await leer((db, tramo) => db.solicitudProductoDetalle.findMany({ where: { solicitud: { ...(u.centros ? { OR: [{ centroCostoId: { in: u.centros } }, { bodega: { centroCostoId: { in: u.centros } } }] } : {}), ...(sp.estado ? { estado: sp.estado as "PENDIENTE" } : {}), ...rango(sp, "createdAt") } }, include: { producto: true, solicitud: { include: { centroCosto: true, bodega: true } } }, orderBy: [{ solicitud: { createdAt: "desc" } }, { id: "desc" }], ...tramo }), (d) => ({ numero: d.solicitud.numero, fecha: d.solicitud.createdAt, centro: d.solicitud.centroCosto.nombre, bodega: d.solicitud.bodega.nombre, codigo: d.producto.codigo, producto: d.producto.nombre, solicitada: toNum(d.cantidadSolicitada), entregada: toNum(d.cantidadEntregada), estado: etiqueta(d.solicitud.estado) }));
      return {
        titulo: "Solicitudes de productos", subtitulo: textoRango(sp), horizontal: true,
        columnas: [{ clave: "numero", titulo: "N°" }, { clave: "fecha", titulo: "Fecha", tipo: "fechaHora" }, { clave: "centro", titulo: "Centro" }, { clave: "bodega", titulo: "Bodega" }, { clave: "codigo", titulo: "Código" }, { clave: "producto", titulo: "Producto", ancho: 30 }, { clave: "solicitada", titulo: "Solicitada", tipo: "numero" }, { clave: "entregada", titulo: "Entregada", tipo: "numero" }, { clave: "estado", titulo: "Estado" }],
        filas: det,
      };
    },
  },
};

REPORTES.auditoria = {
  titulo: "Registro de auditoría", permisos: ["admin.auditoria"], descripcion: "Operaciones registradas por usuario, entidad y fecha", filtros: ["desde", "hasta"],
  generar: async (sp) => {
    const filas = await leer((db, tramo) => db.auditoria.findMany({
      where: {
        ...(sp.usuario ? { usuarioId: Number(sp.usuario) } : {}), ...(sp.entidad ? { entidad: sp.entidad } : {}), ...(sp.accion ? { accion: sp.accion } : {}),
        ...(sp.entidadId ? { entidadId: sp.entidadId } : {}), ...(sp.q ? { descripcion: { contains: sp.q, mode: "insensitive" as const } } : {}), ...rango(sp, "createdAt"),
      },
      orderBy: { id: "desc" }, ...tramo, omit: { datosAntes: true, datosDespues: true, userAgent: true }, include: { usuario: { select: { nombre: true } } },
    }), (a) => ({ fecha: a.createdAt, usuario: a.usuario?.nombre ?? "Sistema", accion: a.accion, entidad: a.entidad, id: a.entidadId, descripcion: a.descripcion, ip: a.ip }));
    return {
      titulo: "Registro de auditoría", subtitulo: textoRango(sp), horizontal: true,
      columnas: [{ clave: "fecha", titulo: "Fecha", tipo: "fechaHora" }, { clave: "usuario", titulo: "Usuario" }, { clave: "accion", titulo: "Acción" }, { clave: "entidad", titulo: "Entidad" }, { clave: "id", titulo: "ID" }, { clave: "descripcion", titulo: "Descripción", ancho: 60 }, { clave: "ip", titulo: "IP" }],
      filas: filas,
    };
  },
};

export function reportesDisponibles(u: UsuarioSesion) {
  return Object.entries(REPORTES).filter(([, d]) => d.permisos.some((p) => tiene(u, p))).map(([clave, d]) => ({ clave, titulo: d.titulo, descripcion: d.descripcion, filtros: d.filtros }));
}
