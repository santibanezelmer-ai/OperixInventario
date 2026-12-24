import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { AppError } from "./errors";
import { prisma } from "./db";
import { EN_WORKERS, contextoWorkers } from "./plataforma";
import { partesLocales } from "./zona";

export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || "./.storage");
// Un Worker dispone de 128 MB de memoria y el archivo se revisa completo antes de guardarlo.
const MAX_MB = EN_WORKERS ? Math.min(Number(process.env.MAX_UPLOAD_MB || 10), 10) : Number(process.env.MAX_UPLOAD_MB || 200);

/** Objeto que guarda el archivo al correr en Workers (clase Adjunto de cloudflare/worker.ts). En un servidor propio se usa STORAGE_DIR. */
function adjunto(rel: string) {
  const n = contextoWorkers().env.ADJUNTOS;
  if (!n) throw new AppError("El almacenamiento de archivos no está configurado", 503);
  return n.getByName(rel, { locationHint: "sam" });
}

/** Tipos permitidos: extensión → [mime, categoría, firma opcional]. */
const PERMITIDOS: Record<string, { mime: string; cat: "DOCUMENTO" | "FOTOGRAFIA" | "VIDEO"; firma?: (b: Buffer) => boolean }> = {
  pdf: { mime: "application/pdf", cat: "DOCUMENTO", firma: (b) => b.subarray(0, 4).toString() === "%PDF" },
  jpg: { mime: "image/jpeg", cat: "FOTOGRAFIA", firma: (b) => b[0] === 0xff && b[1] === 0xd8 },
  jpeg: { mime: "image/jpeg", cat: "FOTOGRAFIA", firma: (b) => b[0] === 0xff && b[1] === 0xd8 },
  png: { mime: "image/png", cat: "FOTOGRAFIA", firma: (b) => b.subarray(1, 4).toString() === "PNG" },
  webp: { mime: "image/webp", cat: "FOTOGRAFIA", firma: (b) => b.subarray(8, 12).toString() === "WEBP" },
  heic: { mime: "image/heic", cat: "FOTOGRAFIA" },
  mp4: { mime: "video/mp4", cat: "VIDEO", firma: (b) => b.subarray(4, 8).toString() === "ftyp" },
  m4v: { mime: "video/mp4", cat: "VIDEO", firma: (b) => b.subarray(4, 8).toString() === "ftyp" },
  mov: { mime: "video/quicktime", cat: "VIDEO", firma: (b) => b.subarray(4, 8).toString() === "ftyp" || b.subarray(4, 8).toString() === "moov" },
  webm: { mime: "video/webm", cat: "VIDEO", firma: (b) => b.readUInt32BE(0) === 0x1a45dfa3 },
  xml: { mime: "application/xml", cat: "DOCUMENTO" },
  docx: { mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", cat: "DOCUMENTO", firma: (b) => b[0] === 0x50 && b[1] === 0x4b },
  xlsx: { mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", cat: "DOCUMENTO", firma: (b) => b[0] === 0x50 && b[1] === 0x4b },
  doc: { mime: "application/msword", cat: "DOCUMENTO" },
  xls: { mime: "application/vnd.ms-excel", cat: "DOCUMENTO" },
  txt: { mime: "text/plain", cat: "DOCUMENTO" },
};

export const EXTENSIONES_ACEPTADAS = Object.keys(PERMITIDOS).map((e) => `.${e}`).join(",");

export interface ArchivoGuardado {
  nombreOriginal: string;
  rutaRelativa: string;
  mime: string;
  tamano: number;
  sha256: string;
  categoria: "DOCUMENTO" | "FOTOGRAFIA" | "VIDEO";
}

/** Rechaza la subida antes de agotar el espacio contratado (ALMACEN_MAX_MB; sin valor, no hay tope). */
async function verificarEspacio(nuevo: number) {
  const tope = Number(process.env.ALMACEN_MAX_MB || 0) * 1024 * 1024;
  if (!tope) return;
  const usado = (await prisma.archivo.aggregate({ _sum: { tamano: true } }))._sum.tamano ?? 0;
  if (usado + nuevo > tope) throw new AppError("No queda espacio para archivos. Elimine adjuntos que ya no necesite o use un enlace.", 507);
}

export async function guardarArchivo(file: File): Promise<ArchivoGuardado> {
  if (!file || typeof file.arrayBuffer !== "function") throw new AppError("No se recibió un archivo");
  if (file.size === 0) throw new AppError("El archivo está vacío");
  if (file.size > MAX_MB * 1024 * 1024) throw new AppError(`El archivo supera el máximo permitido (${MAX_MB} MB)`);
  const nombre = path.basename(file.name).replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ ]/g, "_").slice(0, 200) || "archivo";
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";
  const tipo = PERMITIDOS[ext];
  if (!tipo) throw new AppError(`Tipo de archivo no permitido (.${ext}). Permitidos: ${EXTENSIONES_ACEPTADAS}`);
  await verificarEspacio(file.size);
  const buf = Buffer.from(await file.arrayBuffer());
  if (tipo.firma && !tipo.firma(buf)) throw new AppError("El contenido del archivo no corresponde a su extensión");
  const ahora = partesLocales();
  const rel = `${ahora.anio}/${String(ahora.mes).padStart(2, "0")}/${randomUUID()}.${ext}`;
  if (EN_WORKERS) {
    const r = await adjunto(rel).fetch("https://adjunto/", { method: "PUT", body: buf, headers: { "x-tamano": String(buf.length) } });
    if (r.status !== 201) throw new AppError("No se pudo guardar el archivo", 503);
  }
  else {
    const abs = path.join(STORAGE_DIR, rel);
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, buf, { mode: 0o640 });
  }
  return {
    nombreOriginal: nombre,
    rutaRelativa: rel,
    mime: tipo.mime,
    tamano: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
    categoria: tipo.cat,
  };
}

/** Repone un archivo perdido durante una restauración. Nunca reemplaza uno existente: en ese caso devuelve false. */
export async function reponerArchivo(rel: string, buf: Buffer): Promise<boolean> {
  if (EN_WORKERS) {
    const r = await adjunto(rel).fetch("https://adjunto/", { method: "PUT", body: buf, headers: { "x-tamano": String(buf.length) } });
    if (r.status === 409) return false;
    if (r.status !== 201) throw new AppError("No se pudo guardar el archivo", 503);
    return true;
  }
  const abs = rutaAbsoluta(rel);
  await mkdir(path.dirname(abs), { recursive: true });
  return writeFile(abs, buf, { mode: 0o640, flag: "wx" }).then(() => true, (e: NodeJS.ErrnoException) => { if (e.code === "EEXIST") return false; throw e; });
}

function rutaAbsoluta(rel: string): string {
  const abs = path.resolve(STORAGE_DIR, rel);
  if (!abs.startsWith(STORAGE_DIR + path.sep)) throw new AppError("Ruta de archivo inválida", 400);
  return abs;
}

/** Tamaño en bytes, o null si el archivo físico no existe. */
export async function tamanoArchivo(rel: string): Promise<number | null> {
  if (EN_WORKERS) {
    const r = await adjunto(rel).fetch("https://adjunto/", { method: "HEAD" });
    return r.ok ? Number(r.headers.get("x-tamano")) : null;
  }
  return stat(rutaAbsoluta(rel)).then((s) => s.size, () => null);
}

/** Lee un archivo completo o el tramo [inicio, fin] (ambos incluidos). */
export async function leerArchivo(rel: string, inicio: number, fin: number): Promise<ReadableStream> {
  if (!EN_WORKERS) return Readable.toWeb(createReadStream(rutaAbsoluta(rel), { start: inicio, end: fin })) as ReadableStream;
  const r = await adjunto(rel).fetch(`https://adjunto/?inicio=${inicio}&fin=${fin}`);
  if (!r.ok || !r.body) throw new AppError("El archivo físico no está disponible", 404);
  return r.body as unknown as ReadableStream;
}

export async function eliminarArchivoFisico(rel: string) {
  if (EN_WORKERS) await adjunto(rel).fetch("https://adjunto/", { method: "DELETE" }).catch(() => {});
  else await unlink(rutaAbsoluta(rel)).catch(() => {});
}
