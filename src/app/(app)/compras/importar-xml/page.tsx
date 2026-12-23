import Link from "@/components/ui/enlace";
import { requerirPagina } from "@/lib/auth";
import { Encabezado } from "@/components/ui/encabezado";
import { Importador } from "./importador";

export const metadata = { title: "Importar XML" };
export default async function ImportarXml() {
  await requerirPagina("compras.gestionar");
  return (<><Encabezado titulo="Importar factura electrónica (XML)" descripcion="Lee el DTE, crea el proveedor si no existe y registra el documento con su detalle para incorporarlo como bienes o productos" migas={<Link className="link" href="/compras">Compras</Link>} modulo="compras" /><Importador /></>);
}
