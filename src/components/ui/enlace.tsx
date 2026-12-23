import NextLink from "next/link";
import type { ComponentProps } from "react";

/**
 * Enlace interno sin precarga. Next pide por adelantado cada enlace visible; como todas las páginas se generan con
 * la sesión del usuario, esas solicitudes no ahorran tiempo y agotarían la cuota diaria del plan gratuito.
 */
export default function Link(props: ComponentProps<typeof NextLink>) {
  return <NextLink prefetch={false} {...props} />;
}
