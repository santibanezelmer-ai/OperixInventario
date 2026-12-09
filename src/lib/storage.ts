import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { AppError } from "./errors";

export const STORAGE_DIR = path.resolve(process.env.STORAGE_DIR || "./.storage");
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 200);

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
  const ahora = new Date();
  const rel = path.join(String(ahora.getFullYear()), String(ahora.getMonth() + 1).padStart(2, "0"), `${randomUUID()}.${ext}`);
  const abs = path.join(STORAGE_DIR, rel);
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, buf, { mode: 0o640 });
  return {
    nombreOriginal: nombre,
    rutaRelativa: rel,
    mime: tipo.mime,
    tamano: buf.length,
    sha256: createHash("sha256").update(buf).digest("hex"),
    categoria: tipo.cat,
  };
}

export function rutaAbsoluta(rel: string): string {
  const abs = path.resolve(STORAGE_DIR, rel);
  if (!abs.startsWith(STORAGE_DIR + path.sep)) throw new AppError("Ruta de archivo inválida", 400);
  return abs;
}

export async function existeArchivo(rel: string) {
  try { return (await stat(rutaAbsoluta(rel))).isFile(); } catch { return false; }
}

export async function eliminarArchivoFisico(rel: string) {
  await unlink(rutaAbsoluta(rel)).catch(() => {});
}
