import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Lector } from "./lector";

export const metadata = { title: "Escanear" };
export default async function Escanear() {
  await requerirPagina("activos.ver", "bodegas.ver");
  return (<><Encabezado titulo="Escanear QR o código de barras" descripcion="Use la cámara del celular, tablet o computador para identificar bienes y productos" modulo="etiquetas" /><Lector /></>);
}
