import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requerirPagina } from "@/lib/auth";

/** Destino de los códigos QR impresos: abre directamente la ficha del bien. */
export default async function QR({ params }: { params: Promise<{ codigo: string }> }) {
  await requerirPagina("activos.ver");
  const codigo = decodeURIComponent((await params).codigo).toUpperCase();
  const a = await prisma.activo.findUnique({ where: { codigo }, select: { id: true } });
  if (!a) notFound();
  redirect(`/activos/${a.id}`);
}
