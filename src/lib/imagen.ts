/** Lado mayor de una foto guardada. Alcanza para leer un número de serie y pesa unas diez veces menos que el original. */
export const LADO_MAXIMO = 2000;
/** Bajo este peso la foto se sube tal cual. */
const PESO_MINIMO = 500 * 1024;

export function medidas(ancho: number, alto: number, lado = LADO_MAXIMO) {
  const f = Math.min(1, lado / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * f), alto: Math.round(alto * f) };
}

/** Reduce una foto en el navegador antes de subirla. Si no se puede, o no conviene, devuelve el archivo original. */
export async function reducirFoto(f: File): Promise<File> {
  if (!/\.(jpe?g|png|webp|heic)$/i.test(f.name) || f.size < PESO_MINIMO) return f;
  try {
    const img = await createImageBitmap(f, { imageOrientation: "from-image" });
    const { ancho, alto } = medidas(img.width, img.height);
    const lienzo = document.createElement("canvas");
    lienzo.width = ancho; lienzo.height = alto;
    const c = lienzo.getContext("2d")!;
    c.fillStyle = "#fff"; c.fillRect(0, 0, ancho, alto); // JPEG no tiene transparencia
    c.drawImage(img, 0, 0, ancho, alto);
    img.close();
    const blob = await new Promise<Blob | null>((r) => lienzo.toBlob(r, "image/jpeg", 0.82));
    if (!blob || blob.size >= f.size) return f;
    return new File([blob], f.name.replace(/\.[^.]+$/, ".jpg"), { type: "image/jpeg" });
  } catch {
    return f;
  }
}
