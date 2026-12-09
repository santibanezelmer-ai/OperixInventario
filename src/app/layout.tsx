import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Toaster } from "@/components/ui/toaster";

export const metadata: Metadata = {
  title: { default: "OPERIX INVENTARIO", template: "%s · OPERIX INVENTARIO" },
  description: "Sistema institucional de inventario, gestión patrimonial y control de bodegas",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#172c5e" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-CL">
      <body>
        <Toaster>{children}</Toaster>
      </body>
    </html>
  );
}
