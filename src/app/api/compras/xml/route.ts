import { prisma } from "@/lib/db";
import { ruta } from "@/lib/api";
import { AppError } from "@/lib/errors";
import { requerirApi } from "@/lib/auth";
import { leerDte } from "@/lib/dte";
import { registrarDte } from "@/lib/compras";
import { guardarArchivo, eliminarArchivoFisico } from "@/lib/storage";
import { parametro } from "@/lib/parametros";

/** Carga de XML de factura electrónica: `accion=previsualizar` (no guarda) o `accion=confirmar`. */
export const POST = ruta(async (req) => {
  const u = await requerirApi("compras.gestionar");
  const fd = await req.formData();
  const archivo = fd.get("archivo");
  if (!(archivo instanceof File)) throw new AppError("Seleccione un archivo XML");
  if (archivo.size > 5 * 1024 * 1024) throw new AppError("El XML supera 5 MB");
  const xml = Buffer.from(await archivo.arrayBuffer()).toString(/encoding="ISO-8859-1"/i.test(await archivo.slice(0, 200).text()) ? "latin1" : "utf8");
  const dtes = leerDte(xml);
  const rutInst = (await parametro("institucion.rut")).trim();
  const avisos: string[] = [];
  const conEstado = await Promise.all(dtes.map(async (d) => {
    const prov = await prisma.proveedor.findUnique({ where: { rut: d.emisor.rut } });
    const dup = prov ? await prisma.documentoAdquisicion.findFirst({ where: { tipo: d.tipo, numero: d.folio, proveedorId: prov.id } }) : null;
    if (rutInst && d.receptorRut && d.receptorRut !== rutInst.replace(/\./g, "").toUpperCase()) avisos.push(`El receptor del folio ${d.folio} (${d.receptorRut}) no coincide con el RUT institucional configurado`);
    return { ...d, proveedorExiste: !!prov, duplicado: dup ? dup.id : null };
  }));

  if (fd.get("accion") !== "confirmar") return { documentos: conEstado, avisos };

  const nuevos = conEstado.filter((d) => !d.duplicado);
  if (!nuevos.length) throw new AppError("Todos los documentos del XML ya estaban registrados", 409);
  const ids = await prisma.$transaction(async (tx) => {
    const r: number[] = [];
    for (const d of nuevos) r.push((await registrarDte(tx, d, u)).id);
    return r;
  });
  // Conserva el XML original como respaldo del documento.
  const g = await guardarArchivo(new File([xml], archivo.name.endsWith(".xml") ? archivo.name : `${archivo.name}.xml`, { type: "application/xml" }));
  try {
    await prisma.archivo.create({ data: { ...g, documentoId: ids[0], descripcion: "XML DTE original", subidoPorId: u.id } });
  } catch (e) { await eliminarArchivoFisico(g.rutaRelativa); throw e; }
  return { id: ids[0], ids, mensaje: `${ids.length} documento(s) importado(s)` };
});
