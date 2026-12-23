import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, writeFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import type { R2Bucket } from "@cloudflare/workers-types";
import { AppError } from "./errors";
import { EN_WORKERS, contextoWorkers } from "./plataforma";
import { partesLocales } from "./zona";

export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || "./.storage");
// Un Worker dispone de 128 MB de memoria y el archivo se revisa completo antes de guardarlo.
const MAX_MB = EN_WORKERS ? Math.min(Number(process.env.MAX_UPLOAD_MB || 25), 25) : Number(process.env.MAX_UPLOAD_MB || 200);

/** Bucket R2 donde se guardan los adjuntos al correr en Workers. En un servidor propio se usa STORAGE_DIR. */
function bucket(): R2Bucket {
  const b = contextoWorkers().env.ARCHIVOS;
  if (!b) throw new AppError("El almacenamiento de archivos no está configurado", 503);
  return b;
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

export async function guardarArchivo(file: File): Promise<ArchivoGuardado> {
  if (!file || typeof file.arrayBuffer !== "function") throw new AppError("No se recibió un archivo");
  if (file.size === 0) throw new AppError("El archivo está vacío");
  if (file.size > MAX_MB * 1024 * 1024) throw new AppError(`El archivo supera el máximo permitido (${MAX_MB} MB)`);
  const nombre = path.basename(file.name).replace(/[^\w.\-áéíóúñÁÉÍÓÚÑ ]/g, "_").slice(0, 200) || "archivo";
  const ext = nombre.split(".").pop()?.toLowerCase() ?? "";
  const tipo = PERMITIDOS[ext];
  if (!tipo) throw new AppError(`Tipo de archivo no permitido (.${ext}). Permitidos: ${EXTENSIONES_ACEPTADAS}`);
  const buf = Buffer.from(await file.arrayBuffer());
  if (tipo.firma && !tipo.firma(buf)) throw new AppError("El contenido del archivo no corresponde a su extensión");
  const ahora = partesLocales();
  const rel = `${ahora.anio}/${String(ahora.mes).padStart(2, "0")}/${randomUUID()}.${ext}`;
  if (EN_WORKERS) await bucket().put(rel, buf, { httpMetadata: { contentType: tipo.mime } });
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

function rutaAbsoluta(rel: string): string {
  const abs = path.resolve(STORAGE_DIR, rel);
  if (!abs.startsWith(STORAGE_DIR + path.sep)) throw new AppError("Ruta de archivo inválida", 400);
  return abs;
}

/** Tamaño en bytes, o null si el archivo físico no existe. */
export async function tamanoArchivo(rel: string): Promise<number | null> {
  if (EN_WORKERS) return (await bucket().head(rel))?.size ?? null;
  return stat(rutaAbsoluta(rel)).then((s) => s.size, () => null);
}

/** Lee un archivo completo o el tramo [inicio, fin] (ambos incluidos). */
export async function leerArchivo(rel: string, inicio: number, fin: number): Promise<ReadableStream> {
  if (!EN_WORKERS) return Readable.toWeb(createReadStream(rutaAbsoluta(rel), { start: inicio, end: fin })) as ReadableStream;
  const o = await bucket().get(rel, { range: { offset: inicio, length: fin - inicio + 1 } });
  if (!o) throw new AppError("El archivo físico no está disponible", 404);
  return o.body as unknown as ReadableStream;
}

export async function eliminarArchivoFisico(rel: string) {
  if (EN_WORKERS) await bucket().delete(rel).catch(() => {});
  else await unlink(rutaAbsoluta(rel)).catch(() => {});
}
