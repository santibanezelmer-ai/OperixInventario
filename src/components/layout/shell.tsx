"use client";
import Link from "@/components/ui/enlace";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  LayoutDashboard, ScanLine, Package, FolderTree, QrCode, ArrowLeftRight, Archive, ClipboardCheck, Handshake, Wrench,
  Calculator, BookOpen, Percent, Warehouse, Boxes, Truck, Receipt, Building2, ShoppingCart, MessagesSquare,
  FileSpreadsheet, Users, ShieldCheck, Database, Lock, History, Settings, Video, HardDrive, Menu, X, Search, LogOut, KeyRound, ChevronDown,
} from "lucide-react";
import type { SeccionNav } from "./navegacion";
import { Notificaciones } from "./notificaciones";
import { llamarApi } from "../ui/api-client";

const ICONOS: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard, ScanLine, Package, FolderTree, QrCode, ArrowLeftRight, Archive, ClipboardCheck, Handshake, Wrench,
  Calculator, BookOpen, Percent, Warehouse, Boxes, Truck, Receipt, Building2, ShoppingCart, MessagesSquare,
  FileSpreadsheet, Users, ShieldCheck, Database, Lock, History, Settings, Video, HardDrive,
};

export function Shell({ nav, usuario, ambiente, children }: {
  nav: SeccionNav[]; usuario: { nombre: string; email: string; rol: string }; ambiente: string; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [abierto, setAbierto] = useState(false);
  const [menuUsuario, setMenuUsuario] = useState(false);
  useEffect(() => { setAbierto(false); setMenuUsuario(false); }, [pathname]);

  const todos = nav.flatMap((s) => s.items.map((i) => i.href));
  const activo = (href: string) => {
    if (href === "/") return pathname === "/";
    if (!(pathname === href || pathname.startsWith(href + "/"))) return false;
    // Prefiere la coincidencia más específica (p. ej. /bodegas/productos sobre /bodegas)
    return !todos.some((h) => h !== href && h.startsWith(href + "/") && (pathname === h || pathname.startsWith(h + "/")));
  };

  const salir = async () => { await llamarApi("/api/auth/logout", { method: "POST" }).catch(() => {}); router.push("/login"); router.refresh(); };

  const lateral = (
    <nav className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-5">
        <div className="grid size-9 place-items-center rounded-lg bg-white/10 font-bold text-white">OX</div>
        <div className="leading-tight">
          <p className="text-sm font-bold tracking-wider text-white">OPERIX</p>
          <p className="text-[11px] font-medium tracking-[0.2em] text-marca-200">INVENTARIO</p>
        </div>
      </div>
      <div className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
        {nav.map((s) => (
          <div key={s.titulo}>
            <p className="mb-1.5 px-3 text-[11px] font-semibold tracking-wider text-marca-300/80 uppercase">{s.titulo}</p>
            <ul className="space-y-0.5">
              {s.items.map((i) => {
                const Icono = ICONOS[i.icono] ?? Package;
                const a = activo(i.href);
                return (
                  <li key={i.href}>
                    <Link href={i.href} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm transition-colors ${a ? "bg-white/12 font-medium text-white" : "text-marca-100/80 hover:bg-white/6 hover:text-white"}`} aria-current={a ? "page" : undefined}>
                      <Icono className="size-4 shrink-0" /> {i.texto}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
      {ambiente !== "production" && (
        <div className="m-3 rounded-lg bg-amber-400/15 px-3 py-2 text-xs text-amber-200">Ambiente: <b className="uppercase">{ambiente}</b></div>
      )}
    </nav>
  );

  return (
    <div className="min-h-dvh lg:pl-64">
      <aside className="no-print fixed inset-y-0 left-0 z-40 hidden w-64 bg-marca-950 lg:block">{lateral}</aside>
      {abierto && (
        <div className="no-print fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setAbierto(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-marca-950 shadow-xl">
            <button className="absolute top-4 right-3 text-white/70" onClick={() => setAbierto(false)} aria-label="Cerrar menú"><X className="size-5" /></button>
            {lateral}
          </aside>
        </div>
      )}
      <header className="no-print sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
        <button className="btn-fantasma lg:hidden" onClick={() => setAbierto(true)} aria-label="Abrir menú"><Menu className="size-5" /></button>
        <form action="/activos" className="relative hidden max-w-md flex-1 sm:block">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <input name="q" className="input pl-9" placeholder="Buscar bien por código, descripción o serie…" aria-label="Buscar bienes" />
        </form>
        <div className="flex-1 sm:hidden" />
        <Link href="/escanear" className="btn-secundario" title="Escanear código"><ScanLine className="size-4" /><span className="hidden md:inline">Escanear</span></Link>
        <Notificaciones />
        <div className="relative">
          <button className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-100" onClick={() => setMenuUsuario((x) => !x)} aria-haspopup="menu" aria-expanded={menuUsuario}>
            <span className="grid size-8 place-items-center rounded-full bg-marca-100 text-xs font-semibold text-marca-800">
              {usuario.nombre.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase()}
            </span>
            <span className="hidden text-left leading-tight md:block">
              <span className="block text-sm font-medium text-slate-800">{usuario.nombre}</span>
              <span className="block text-xs text-slate-500">{usuario.rol}</span>
            </span>
            <ChevronDown className="size-4 text-slate-400" />
          </button>
          {menuUsuario && (
            <div role="menu" className="absolute right-0 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
              <p className="truncate px-3 py-2 text-xs text-slate-500">{usuario.email}</p>
              <Link href="/cambiar-clave" className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-slate-50"><KeyRound className="size-4" /> Cambiar contraseña</Link>
              <button onClick={salir} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-red-600 hover:bg-red-50"><LogOut className="size-4" /> Cerrar sesión</button>
            </div>
          )}
        </div>
      </header>
      <main className="print-area mx-auto max-w-[1600px] px-4 py-5 sm:px-6 sm:py-6">{children}</main>
    </div>
  );
}
