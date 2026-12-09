import QRCode from "qrcode";
import bwipjs from "bwip-js/node";

const base = () => (process.env.APP_URL || "").replace(/\/$/, "");
/** URL codificada en el QR: abre la ficha del bien al escanearla con la cámara. */
export const urlQR = (codigo: string) => `${base()}/q/${encodeURIComponent(codigo)}`;

export async function qrSvg(texto: string): Promise<string> {
  return QRCode.toString(texto, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
}

export function barrasSvg(texto: string, alto = 9): string {
  try {
    return bwipjs.toSVG({ bcid: "code128", text: texto, height: alto, includetext: false });
  } catch {
    return "";
  }
}
