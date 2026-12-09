import type { Permiso } from "@/lib/permisos";

export interface ItemNav { href: string; texto: string; icono: string; permisos: Permiso[] }
export interface SeccionNav { titulo: string; items: ItemNav[] }

export const NAVEGACION: SeccionNav[] = [
  { titulo: "General", items: [
    { href: "/", texto: "Panel de control", icono: "LayoutDashboard", permisos: ["dashboard.ver"] },
    { href: "/escanear", texto: "Escanear QR / código", icono: "ScanLine", permisos: ["activos.ver", "bodegas.ver"] },
  ] },
  { titulo: "Patrimonio", items: [
    { href: "/activos", texto: "Bienes / Activos", icono: "Package", permisos: ["activos.ver"] },
    { href: "/carga-inicial", texto: "Carga inicial Excel", icono: "FileSpreadsheet", permisos: ["activos.crear", "bodegas.gestionar"] },
    { href: "/clasificador", texto: "Clasificador", icono: "FolderTree", permisos: ["clasificador.gestionar", "activos.ver"] },
    { href: "/etiquetas", texto: "Etiquetas QR", icono: "QrCode", permisos: ["etiquetas.imprimir"] },
    { href: "/movimientos", texto: "Movimientos", icono: "ArrowLeftRight", permisos: ["movimientos.ver"] },
    { href: "/bajas", texto: "Bajas y destino final", icono: "Archive", permisos: ["movimientos.ver", "bajas.solicitar", "bajas.aprobar"] },
    { href: "/inventario", texto: "Inventario físico", icono: "ClipboardCheck", permisos: ["inventario.ver", "inventario.capturar"] },
    { href: "/prestamos", texto: "Préstamos", icono: "Handshake", permisos: ["prestamos.ver"] },
    { href: "/mantenciones", texto: "Mantenciones y garantías", icono: "Wrench", permisos: ["mantenciones.ver"] },
  ] },
  { titulo: "Contabilidad", items: [
    { href: "/contabilidad", texto: "Depreciación y CM", icono: "Calculator", permisos: ["contabilidad.ver"] },
    { href: "/contabilidad/asientos", texto: "Asientos contables", icono: "BookOpen", permisos: ["contabilidad.ver"] },
    { href: "/contabilidad/factores", texto: "Factores SII", icono: "Percent", permisos: ["contabilidad.ver"] },
  ] },
  { titulo: "Abastecimiento", items: [
    { href: "/bodegas", texto: "Bodegas y stock", icono: "Warehouse", permisos: ["bodegas.ver"] },
    { href: "/bodegas/productos", texto: "Productos fungibles", icono: "Boxes", permisos: ["bodegas.ver"] },
    { href: "/bodegas/movimientos", texto: "Movimientos de bodega", icono: "Truck", permisos: ["bodegas.ver"] },
    { href: "/compras", texto: "Compras y documentos", icono: "Receipt", permisos: ["compras.ver"] },
    { href: "/compras/proveedores", texto: "Proveedores", icono: "Building2", permisos: ["compras.ver"] },
  ] },
  { titulo: "Atención", items: [
    { href: "/solicitudes", texto: "Solicitudes de productos", icono: "ShoppingCart", permisos: ["solicitudes.ver"] },
    { href: "/consultas", texto: "Consultas y mensajes", icono: "MessagesSquare", permisos: ["consultas.usar"] },
  ] },
  { titulo: "Informes", items: [
    { href: "/reportes", texto: "Informes y exportaciones", icono: "FileSpreadsheet", permisos: ["reportes.ver"] },
  ] },
  { titulo: "Administración", items: [
    { href: "/admin/usuarios", texto: "Usuarios", icono: "Users", permisos: ["admin.usuarios"] },
    { href: "/admin/roles", texto: "Roles y permisos", icono: "ShieldCheck", permisos: ["admin.roles"] },
    { href: "/admin/maestros", texto: "Datos maestros", icono: "Database", permisos: ["admin.maestros"] },
    { href: "/admin/cierre", texto: "Cierre mensual", icono: "Lock", permisos: ["admin.cierre"] },
    { href: "/admin/auditoria", texto: "Auditoría", icono: "History", permisos: ["admin.auditoria"] },
    { href: "/admin/parametros", texto: "Parámetros", icono: "Settings", permisos: ["admin.parametros"] },
    { href: "/admin/tutoriales", texto: "Tutoriales", icono: "Video", permisos: ["admin.tutoriales"] },
    { href: "/admin/respaldos", texto: "Respaldos", icono: "HardDrive", permisos: ["admin.parametros"] },
  ] },
];
