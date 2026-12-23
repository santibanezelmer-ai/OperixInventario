// Auditoría de datos de OPERIX Inventario. SÓLO LECTURA: abre una transacción READ ONLY y la descarta al final.
//
//   node scripts/auditar-db.mjs                                  audita la base de DATABASE_URL (o de .env)
//   node scripts/auditar-db.mjs --env .env.neon --salida n.json  audita otra base, definida en otro archivo
//   node scripts/auditar-db.mjs --comparar antes.json despues.json
//
// El resultado contiene cantidades, huellas y códigos de control. No incluye nombres, correos, RUT ni claves.
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const opcion = (n) => { const i = args.indexOf(n); return i < 0 ? undefined : args[i + 1]; };
// Tablas que no se migran: las sesiones se invalidan y el historial de Prisma ya existe en el destino.
const NO_MIGRAR = ["_prisma_migrations", "sesiones", "limites_ingreso"];

const GRUPOS = {
  "Usuarios, roles y permisos": ["usuarios", "roles", "permisos", "roles_permisos", "usuarios_centros_costo", "sesiones"],
  "Establecimientos y maestros": ["centros_costo", "ubicaciones", "responsables", "proveedores", "cuentas_contables", "clasificaciones"],
  "Bodegas y productos": ["bodegas", "familias_producto", "productos", "productos_codigos_barra", "stock_bodega", "movimientos_bodega", "movimientos_bodega_detalle", "kardex", "solicitudes_producto", "solicitudes_producto_detalle"],
  "Bienes y movimientos": ["activos", "movimientos_activo", "solicitudes_movimiento", "solicitudes_movimiento_detalle", "prestamos", "garantias", "mantenciones"],
  "Documentos y archivos": ["documentos_adquisicion", "documentos_lineas", "archivos", "tutoriales"],
  "Inventario físico": ["campanas_inventario", "campanas_centros", "campanas_detalle", "lecturas_inventario"],
  "Contabilidad": ["factores_correccion", "procesos_contables", "procesos_detalle", "asientos_contables", "asientos_lineas", "cierres_mensuales", "cierres_eventos"],
  "Sistema": ["auditoria", "notificaciones", "consultas", "consultas_mensajes", "parametros_sistema", "correlativos"],
};

// Referencias que el modelo guarda como número, sin clave foránea: PostgreSQL no las valida.
const REF_LOGICAS = Object.entries({
  usuarios: ["documentos_adquisicion.creado_por_id", "activos.creado_por_id", "archivos.subido_por_id", "solicitudes_movimiento.solicitante_id",
    "solicitudes_movimiento.resolutor_id", "movimientos_activo.usuario_id", "procesos_contables.ejecutado_por_id", "procesos_contables.anulado_por_id",
    "asientos_contables.creado_por_id", "cierres_eventos.usuario_id", "campanas_inventario.creada_por_id", "campanas_inventario.cerrada_por_id",
    "campanas_detalle.leido_por_id", "lecturas_inventario.usuario_id", "movimientos_bodega.usuario_id", "solicitudes_producto.solicitante_id",
    "solicitudes_producto.atendida_por_id", "consultas.creada_por_id", "consultas_mensajes.autor_id", "prestamos.solicitado_por_id",
    "prestamos.aprobado_por_id", "prestamos.entregado_por_id", "prestamos.recibido_por_id", "mantenciones.registrado_por_id"],
  ubicaciones: ["campanas_detalle.ubicacion_esperada_id", "campanas_detalle.ubicacion_encontrada_id"],
  centros_costo: ["campanas_detalle.centro_encontrado_id"],
}).flatMap(([a, l]) => l.map((x) => [...x.split("."), a]));

// Cada consulta cuenta filas con problemas: 0 = correcto.
const CONTROLES = {
  "Usuarios activos con rol ADMIN (debe ser al menos 1)": [`SELECT count(*) n FROM usuarios u JOIN roles r ON r.id=u.rol_id WHERE u.activo AND r.codigo='ADMIN'`, "minimo1"],
  "Correos de usuario repetidos sin distinguir mayúsculas": [`SELECT count(*) n FROM (SELECT 1 FROM usuarios GROUP BY lower(email) HAVING count(*)>1) q`],
  "Usuarios sin hash Argon2": [`SELECT count(*) n FROM usuarios WHERE password_hash NOT LIKE '$argon2%'`],
  "Stock distinto del último saldo del kardex": [`SELECT count(*) n FROM (SELECT DISTINCT ON (bodega_id,producto_id) * FROM kardex ORDER BY bodega_id,producto_id,id DESC) k FULL JOIN stock_bodega s USING (bodega_id,producto_id) WHERE coalesce(k.saldo_cantidad,0)<>coalesce(s.cantidad,0)`],
  "Kardex: entradas menos salidas distinto del stock": [`SELECT count(*) n FROM (SELECT bodega_id,producto_id,sum(entrada-salida) t FROM kardex GROUP BY 1,2) k FULL JOIN stock_bodega s USING (bodega_id,producto_id) WHERE coalesce(k.t,0)<>coalesce(s.cantidad,0)`],
  "Asientos contables descuadrados": [`SELECT count(*) n FROM (SELECT a.id FROM asientos_contables a LEFT JOIN asientos_lineas l ON l.asiento_id=a.id GROUP BY a.id HAVING coalesce(sum(l.debe),0)<>coalesce(sum(l.haber),0) OR coalesce(sum(l.debe),0)<>a.total) q`],
  "Bienes sin movimiento de ALTA": [`SELECT count(*) n FROM activos a WHERE NOT EXISTS (SELECT 1 FROM movimientos_activo m WHERE m.activo_id=a.id AND m.tipo='ALTA')`],
  "Bienes cuya clasificación no es de nivel 4": [`SELECT count(*) n FROM activos a JOIN clasificaciones c ON c.id=a.clasificacion_id WHERE c.nivel<>4`],
  "Bienes ubicados en un centro distinto al suyo": [`SELECT count(*) n FROM activos a JOIN ubicaciones u ON u.id=a.ubicacion_id WHERE u.centro_costo_id<>a.centro_costo_id`],
  "Correlativos por debajo del último folio usado": [`SELECT count(*) n FROM (
      SELECT 'SOL_MOV' clave,numero f FROM solicitudes_movimiento UNION ALL SELECT 'sol_producto',numero FROM solicitudes_producto
      UNION ALL SELECT 'consulta',numero FROM consultas UNION ALL SELECT 'mantencion',numero FROM mantenciones
      UNION ALL SELECT 'prestamo',numero FROM prestamos UNION ALL SELECT 'CAMPANA',codigo FROM campanas_inventario
      UNION ALL SELECT 'BOD_'||split_part(numero,'-',1),numero FROM movimientos_bodega UNION ALL SELECT 'ASIENTO',numero::text FROM asientos_contables
    ) x LEFT JOIN correlativos c USING (clave) WHERE substring(f from '[0-9]+$')::numeric>coalesce(c.valor,0)`],
};
const TOTALES = {
  "Valor de adquisición de bienes": `SELECT coalesce(sum(valor_adquisicion),0)::text v FROM activos`,
  "Valor actualizado de bienes": `SELECT coalesce(sum(valor_actualizado),0)::text v FROM activos`,
  "Depreciación acumulada": `SELECT coalesce(sum(depreciacion_acumulada),0)::text v FROM activos`,
  "Unidades en bodega": `SELECT coalesce(sum(cantidad),0)::text v FROM stock_bodega`,
  "Valor de existencias": `SELECT coalesce(round(sum(cantidad*costo_promedio),2),0)::text v FROM stock_bodega`,
  "Total de documentos de adquisición": `SELECT coalesce(sum(monto_total),0)::text v FROM documentos_adquisicion`,
  "Total debe": `SELECT coalesce(sum(debe),0)::text v FROM asientos_lineas`,
  "Total haber": `SELECT coalesce(sum(haber),0)::text v FROM asientos_lineas`,
};
const id = (s) => `"${s.replaceAll('"', '""')}"`;
const fila = (a, b) => console.log(`  ${String(a).padEnd(58)} ${String(b).padStart(14)}`);

if (args.includes("--comparar")) comparar(...args.slice(args.indexOf("--comparar") + 1));
else await auditar();

async function auditar() {
  const archivoEnv = opcion("--env");
  if (archivoEnv) { delete process.env.DATABASE_URL; process.loadEnvFile(archivoEnv); }
  else if (!process.env.DATABASE_URL && existsSync(".env")) process.loadEnvFile(".env");
  if (!process.env.DATABASE_URL) throw new Error("Falta DATABASE_URL");
  const { default: pg } = await import("pg");
  const url = new URL(process.env.DATABASE_URL);
  const esquema = url.searchParams.get("schema") || "public";
  url.searchParams.delete("schema");
  const db = new pg.Client({ connectionString: url.toString(), connectionTimeoutMillis: 20000 });
  await db.connect();
  const q = async (sql, p) => (await db.query(sql, p)).rows;
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await q("SELECT set_config('TimeZone','UTC',true), set_config('DateStyle','ISO, YMD',true), set_config('bytea_output','hex',true), set_config('search_path',$1,true)", [id(esquema)]);
    const [servidor] = await q("SELECT current_setting('server_version') version, current_database() base, current_setting('server_encoding') codificacion, pg_database_size(current_database())::text bytes");
    const bases = await q("SELECT datname base, pg_size_pretty(pg_database_size(datname)) tamano FROM pg_database WHERE NOT datistemplate AND has_database_privilege(datname,'CONNECT') ORDER BY 1");
    const columnas = await q(`SELECT c.relname tabla, a.attname columna, format_type(a.atttypid,a.atttypmod) tipo, a.attnotnull obligatoria, pg_get_expr(d.adbin,d.adrelid) defecto,
        CASE WHEN pg_get_expr(d.adbin,d.adrelid) LIKE 'nextval(%' THEN pg_get_serial_sequence(format('%I.%I',$1::text,c.relname),a.attname) END secuencia
      FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
      WHERE n.nspname=$1 AND c.relkind='r' AND a.attnum>0 AND NOT a.attisdropped ORDER BY c.relname, a.attname`, [esquema]);
    if (!columnas.length) throw new Error(`El esquema "${esquema}" de la base "${servidor.base}" no tiene tablas`);
    const fks = await q(`SELECT c.conname nombre, h.relname hija, p.relname padre, c.confdeltype::text al_borrar, c.convalidated validada,
        (SELECT array_agg(a.attname::text ORDER BY k.o) FROM unnest(c.conkey) WITH ORDINALITY k(n,o) JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=k.n) cols,
        (SELECT array_agg(a.attname::text ORDER BY k.o) FROM unnest(c.confkey) WITH ORDINALITY k(n,o) JOIN pg_attribute a ON a.attrelid=c.confrelid AND a.attnum=k.n) pcols
      FROM pg_constraint c JOIN pg_class h ON h.oid=c.conrelid JOIN pg_class p ON p.oid=c.confrelid WHERE c.contype='f' AND c.connamespace=$1::regnamespace ORDER BY 1`, [id(esquema)]);
    const estructura = {};
    for (const c of columnas) (estructura[c.tabla] ??= []).push(`${c.columna} ${c.tipo}${c.obligatoria ? " NOT NULL" : ""}${c.defecto ? ` DEFAULT ${c.defecto}` : ""}`);
    const enums = Object.fromEntries((await q("SELECT t.typname t, array_agg(e.enumlabel::text ORDER BY e.enumsortorder) v FROM pg_enum e JOIN pg_type t ON t.oid=e.enumtypid WHERE t.typnamespace=$1::regnamespace GROUP BY 1 ORDER BY 1", [id(esquema)])).map((r) => [r.t, r.v]));
    const migraciones = estructura._prisma_migrations ? await q("SELECT migration_name nombre, checksum, finished_at IS NOT NULL AND rolled_back_at IS NULL aplicada FROM _prisma_migrations ORDER BY 1") : [];

    const tablas = {};
    for (const t of Object.keys(estructura)) {
      const cols = columnas.filter((c) => c.tabla === t);
      // Huella independiente del orden físico de filas y de la versión de PostgreSQL.
      const [r] = await q(`SELECT count(*)::int filas, md5(coalesce(string_agg(h,'' ORDER BY h COLLATE "C"),'')) huella FROM (SELECT md5(ROW(${cols.map((c) => id(c.columna)).join(",")})::text) h FROM ${id(t)}) x`);
      tablas[t] = r;
      const s = cols.find((c) => c.secuencia);
      if (s) {
        const [m] = await q(`SELECT coalesce(max(${id(s.columna)}),0)::text max, (SELECT CASE WHEN is_called THEN last_value ELSE last_value-1 END::text FROM ${s.secuencia}) seq FROM ${id(t)}`);
        Object.assign(tablas[t], { idMaximo: Number(m.max), secuencia: Number(m.seq) });
      }
    }
    const huerfanos = async (h, cols, p, pcols) => (await q(`SELECT count(*)::int usos, count(*) FILTER (WHERE NOT EXISTS (SELECT 1 FROM ${id(p)} p WHERE ${cols.map((c, i) => `p.${id(pcols[i])}=h.${id(c)}`).join(" AND ")}))::int huerfanos FROM ${id(h)} h WHERE ${cols.map((c) => `h.${id(c)} IS NOT NULL`).join(" AND ")}`))[0];
    const relaciones = [];
    for (const f of fks) relaciones.push({ ...f, ...(await huerfanos(f.hija, f.cols, f.padre, f.pcols)) });
    const existeCol = (t, c) => columnas.some((x) => x.tabla === t && x.columna === c);
    const logicas = [];
    for (const [h, c, p] of REF_LOGICAS) if (existeCol(h, c) && estructura[p]) logicas.push({ hija: h, columna: c, padre: p, ...(await huerfanos(h, [c], p, ["id"])) });
    // Si a la base le falta una tabla, el control se informa como no ejecutado en vez de abortar la auditoría.
    const probar = async (sql) => { await db.query("SAVEPOINT s"); try { return (await q(sql))[0]; } catch (e) { await db.query("ROLLBACK TO s"); return { error: e.message }; } };
    const controles = {};
    for (const [n, [sql, regla]] of Object.entries(CONTROLES)) { const r = await probar(sql); controles[n] = r.error ? { error: r.error, ok: false } : { valor: Number(r.n), ok: regla === "minimo1" ? r.n >= 1 : Number(r.n) === 0 }; }
    const totales = {};
    for (const [n, sql] of Object.entries(TOTALES)) { const r = await probar(sql); totales[n] = r.error ? null : Number(r.v).toFixed(3); }
    const archivos = estructura.archivos ? await revisarArchivos(await q("SELECT id, ruta_relativa ruta, tamano, sha256 FROM archivos ORDER BY id")) : null;

    const informe = { formato: 1, fecha: new Date().toISOString(), servidor: { ...servidor, local: ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) }, bases, migraciones, tablas, orden: ordenCarga(Object.keys(estructura), fks), relaciones, logicas, controles, totales, archivos, estructura, enums };
    imprimir(informe);
    const salida = opcion("--salida") || `auditoria-${servidor.base}-${informe.fecha.slice(0, 19).replaceAll(":", "")}.json`;
    writeFileSync(salida, JSON.stringify(informe, null, 1), { flag: "wx" });
    console.log(`\nResultado guardado en ${salida}`);
  } finally {
    await db.query("ROLLBACK").catch(() => {});
    await db.end();
  }
}

async function revisarArchivos(filas) {
  const dir = path.resolve(process.env.STORAGE_DIR || "./.storage");
  const r = { registrados: filas.length, bytes: 0, correctos: 0, faltantes: [], alterados: [] };
  for (const f of filas) {
    const abs = path.resolve(dir, f.ruta);
    r.bytes += f.tamano;
    if (!abs.startsWith(dir + path.sep) || !existsSync(abs) || !statSync(abs).isFile()) { r.faltantes.push(f.id); continue; }
    const h = createHash("sha256");
    for await (const c of createReadStream(abs)) h.update(c);
    if (h.digest("hex") === f.sha256) r.correctos++; else r.alterados.push(f.id);
  }
  return r;
}

function ordenCarga(tablas, fks) {
  const niveles = []; const listas = new Set(); let resto = tablas.filter((t) => !NO_MIGRAR.includes(t));
  while (resto.length) {
    const n = resto.filter((t) => fks.every((f) => f.hija !== t || f.padre === t || listas.has(f.padre)));
    if (!n.length) return { niveles, ciclo: resto };
    n.forEach((t) => listas.add(t)); niveles.push(n); resto = resto.filter((t) => !listas.has(t));
  }
  return { niveles, ciclo: [] };
}

function imprimir(i) {
  console.log(`Base "${i.servidor.base}" · PostgreSQL ${i.servidor.version} · ${i.servidor.local ? "local" : "remota"} · ${(i.servidor.bytes / 1048576).toFixed(1)} MB`);
  console.log(`Bases en este servidor: ${i.bases.map((b) => `${b.base} (${b.tamano})`).join(", ")}`);
  console.log(`Migraciones: ${i.migraciones.map((m) => m.nombre + (m.aplicada ? "" : " [INCOMPLETA]")).join(", ") || "sin registro de Prisma"}`);
  const vistas = new Set(["_prisma_migrations"]);
  const grupos = { ...GRUPOS, "Otras tablas (fuera del modelo)": Object.keys(i.tablas).filter((t) => !vistas.has(t) && !Object.values(GRUPOS).flat().includes(t)) };
  for (const [g, l] of Object.entries(grupos)) { if (!l.length) continue; console.log(`\n${g}`); for (const t of l) fila(t, i.tablas[t] ? i.tablas[t].filas : "NO EXISTE"); }
  const conDatos = Object.entries(i.tablas).filter(([t, v]) => t !== "_prisma_migrations" && v.filas);
  console.log(`\nTablas con registros: ${conDatos.length} · Filas: ${conDatos.reduce((s, [, v]) => s + v.filas, 0)}`);
  console.log("\nControles"); for (const [n, c] of Object.entries(i.controles)) fila(n, c.error ? "NO EJECUTADO" : `${c.valor} ${c.ok ? "ok" : "REVISAR"}`);
  const malas = i.relaciones.filter((r) => r.huerfanos || !r.validada), logMalas = i.logicas.filter((r) => r.huerfanos);
  fila(`Claves foráneas (${i.relaciones.length}) con huérfanos o sin validar`, `${malas.length} ${malas.length ? "REVISAR" : "ok"}`);
  fila(`Referencias sin clave foránea (${i.logicas.length}) con huérfanos`, `${logMalas.length} ${logMalas.length ? "REVISAR" : "ok"}`);
  for (const r of [...malas, ...logMalas]) console.log(`    ${r.hija}.${r.columna ?? r.cols} → ${r.padre}: ${r.huerfanos} huérfanos`);
  const seq = Object.entries(i.tablas).filter(([, t]) => t.secuencia !== undefined && t.secuencia < t.idMaximo);
  fila("Secuencias por debajo del id máximo", `${seq.length} ${seq.length ? "REVISAR" : "ok"}`);
  if (i.archivos) fila(`Archivos adjuntos (${i.archivos.registrados}) faltantes / alterados`, `${i.archivos.faltantes.length} / ${i.archivos.alterados.length}`);
  if (i.orden.ciclo.length) console.log(`  Dependencias circulares: ${i.orden.ciclo.join(", ")}`);
  console.log("\nTotales"); for (const [n, v] of Object.entries(i.totales)) fila(n, v ?? "NO EJECUTADO");
}

function comparar(a, b) {
  if (!a || !b) throw new Error("Uso: --comparar antes.json despues.json");
  const [x, y] = [a, b].map((f) => JSON.parse(readFileSync(f, "utf8")));
  const err = []; const igual = (p, q) => JSON.stringify(p) === JSON.stringify(q);
  const claves = (p, q) => [...new Set([...Object.keys(p), ...Object.keys(q)])].sort();
  for (const t of claves(x.estructura, y.estructura)) {
    if (!x.estructura[t] || !y.estructura[t]) err.push(`Estructura: la tabla ${t} sólo existe en ${x.estructura[t] ? a : b}`);
    else if (t !== "_prisma_migrations" && !igual(x.estructura[t], y.estructura[t])) err.push(`Estructura: ${t} difiere en ${[...x.estructura[t].filter((c) => !y.estructura[t].includes(c)), ...y.estructura[t].filter((c) => !x.estructura[t].includes(c))].join(" | ")}`);
  }
  for (const t of claves(x.enums, y.enums)) if (!igual(x.enums[t], y.enums[t])) err.push(`Estructura: el tipo ${t} difiere`);
  const mig = (i) => i.migraciones.map((m) => [m.nombre, m.checksum, m.aplicada]);
  if (!igual(mig(x), mig(y))) err.push("Migraciones: el historial de Prisma no coincide");
  const fk = (i) => i.relaciones.map((r) => [r.nombre, r.hija, r.cols, r.padre, r.pcols, r.al_borrar]);
  if (!igual(fk(x), fk(y))) err.push("Estructura: las claves foráneas difieren");
  if (!args.includes("--solo-estructura")) {
    for (const t of claves(x.tablas, y.tablas)) {
      if (NO_MIGRAR.includes(t) || !x.tablas[t] || !y.tablas[t]) continue;
      if (x.tablas[t].filas !== y.tablas[t].filas) err.push(`Cantidad: ${t} tiene ${x.tablas[t].filas} y ${y.tablas[t].filas} filas`);
      else if (x.tablas[t].huella !== y.tablas[t].huella) err.push(`Contenido: ${t} tiene las mismas filas pero distintos valores`);
    }
    for (const n of claves(x.totales, y.totales)) if (x.totales[n] !== y.totales[n]) err.push(`Total: ${n}: ${x.totales[n]} y ${y.totales[n]}`);
    for (const [n, c] of Object.entries(y.controles)) if (!c.ok) err.push(`Control en destino: ${n}: ${c.valor ?? c.error}`);
    for (const r of y.relaciones) if (r.huerfanos) err.push(`Huérfanos en destino: ${r.nombre}: ${r.huerfanos}`);
    for (const [t, v] of Object.entries(y.tablas)) if (v.secuencia !== undefined && v.secuencia < v.idMaximo) err.push(`Secuencia en destino: ${t} está en ${v.secuencia} y el id máximo es ${v.idMaximo}`);
  }
  console.log(err.length ? `${err.length} diferencias:\n- ${err.join("\n- ")}` : "SIN DIFERENCIAS");
  process.exitCode = err.length ? 1 : 0;
}
