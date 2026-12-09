// Catálogo central de permisos (RBAC). Se sincroniza con la base de datos en el seed.
// Este archivo no depende del servidor y puede importarse desde componentes cliente.

export const PERMISOS = {
  "dashboard.ver": ["dashboard", "Ver panel de indicadores"],
  "acceso.global": ["seguridad", "Acceso a todos los centros de costo"],

  "activos.ver": ["activos", "Consultar bienes y su ficha"],
  "activos.crear": ["activos", "Registrar bienes"],
  "activos.editar": ["activos", "Editar datos de bienes"],
  "activos.adjuntos": ["activos", "Subir y eliminar archivos de bienes"],
  "etiquetas.imprimir": ["activos", "Generar e imprimir etiquetas QR/código de barras"],

  "clasificador.gestionar": ["clasificador", "Administrar clasificador de bienes"],

  "movimientos.ver": ["movimientos", "Consultar movimientos y solicitudes"],
  "movimientos.solicitar": ["movimientos", "Solicitar traslados y cambios de responsable"],
  "movimientos.aprobar": ["movimientos", "Aprobar o rechazar traslados"],
  "bajas.solicitar": ["movimientos", "Solicitar bajas de bienes"],
  "bajas.aprobar": ["movimientos", "Aprobar bajas y registrar destino final"],

  "contabilidad.ver": ["contabilidad", "Consultar depreciaciones y asientos"],
  "contabilidad.procesar": ["contabilidad", "Ejecutar depreciación y corrección monetaria"],
  "contabilidad.factores": ["contabilidad", "Administrar factores de corrección monetaria (SII)"],

  "inventario.ver": ["inventario", "Consultar campañas de inventario"],
  "inventario.gestionar": ["inventario", "Crear, iniciar y cerrar campañas"],
  "inventario.capturar": ["inventario", "Registrar lecturas de inventario físico"],

  "bodegas.ver": ["bodegas", "Consultar bodegas, stock y kardex"],
  "bodegas.operar": ["bodegas", "Registrar entradas, salidas y traspasos"],
  "bodegas.gestionar": ["bodegas", "Administrar bodegas, familias y productos"],

  "compras.ver": ["compras", "Consultar proveedores y documentos"],
  "compras.gestionar": ["compras", "Registrar proveedores, documentos e importar XML"],

  "prestamos.ver": ["prestamos", "Consultar préstamos"],
  "prestamos.solicitar": ["prestamos", "Solicitar préstamos de equipos"],
  "prestamos.gestionar": ["prestamos", "Aprobar, entregar y recibir préstamos"],

  "mantenciones.ver": ["mantenciones", "Consultar mantenciones y garantías"],
  "mantenciones.gestionar": ["mantenciones", "Registrar mantenciones y garantías"],

  "solicitudes.ver": ["solicitudes", "Consultar solicitudes de productos"],
  "solicitudes.crear": ["solicitudes", "Crear y anular solicitudes de productos"],
  "solicitudes.atender": ["solicitudes", "Aprobar, rechazar y despachar solicitudes"],
  "consultas.usar": ["solicitudes", "Enviar y responder consultas"],
  "consultas.gestionar": ["solicitudes", "Atender consultas como Encargado de Inventario"],

  "reportes.ver": ["reportes", "Generar informes y exportaciones"],

  "admin.usuarios": ["administracion", "Administrar usuarios"],
  "admin.roles": ["administracion", "Administrar roles y permisos"],
  "admin.maestros": ["administracion", "Administrar centros de costo, ubicaciones, responsables y cuentas"],
  "admin.parametros": ["administracion", "Administrar parámetros del sistema"],
  "admin.auditoria": ["administracion", "Consultar auditoría"],
  "admin.cierre": ["administracion", "Ejecutar cierre mensual"],
  "admin.cierre_reabrir": ["administracion", "Reabrir períodos cerrados (procedimiento autorizado)"],
  "admin.tutoriales": ["administracion", "Administrar videos tutoriales"],
} as const;

export type Permiso = keyof typeof PERMISOS;
export const TODOS_LOS_PERMISOS = Object.keys(PERMISOS) as Permiso[];

/** Roles base creados por el seed (pueden modificarse luego desde Administración). */
export const ROLES_BASE: { codigo: string; nombre: string; descripcion: string; permisos: Permiso[] }[] = [
  {
    codigo: "ADMIN",
    nombre: "Administrador del sistema",
    descripcion: "Acceso total, incluida la seguridad y la reapertura de períodos.",
    permisos: TODOS_LOS_PERMISOS,
  },
  {
    codigo: "ENCARGADO_INVENTARIO",
    nombre: "Encargado de Inventario",
    descripcion: "Gestión patrimonial completa, inventarios, préstamos y bodegas.",
    permisos: TODOS_LOS_PERMISOS.filter(
      (p) => !["admin.usuarios", "admin.roles", "admin.cierre_reabrir", "admin.parametros"].includes(p),
    ),
  },
  {
    codigo: "CONTABILIDAD",
    nombre: "Contabilidad",
    descripcion: "Depreciación, corrección monetaria, asientos, cierre e informes.",
    permisos: [
      "dashboard.ver", "acceso.global", "activos.ver", "movimientos.ver", "contabilidad.ver",
      "contabilidad.procesar", "contabilidad.factores", "compras.ver", "bodegas.ver",
      "reportes.ver", "admin.cierre", "inventario.ver", "mantenciones.ver", "prestamos.ver",
      "consultas.usar",
    ],
  },
  {
    codigo: "BODEGUERO",
    nombre: "Encargado de Bodega",
    descripcion: "Operación de bodegas y atención de solicitudes de productos.",
    permisos: [
      "dashboard.ver", "bodegas.ver", "bodegas.operar", "bodegas.gestionar", "compras.ver",
      "solicitudes.ver", "solicitudes.atender", "consultas.usar", "reportes.ver",
    ],
  },
  {
    codigo: "JEFE_CENTRO",
    nombre: "Jefatura de Centro de Costo",
    descripcion: "Consulta bienes de su centro, solicita traslados, préstamos y productos.",
    permisos: [
      "dashboard.ver", "activos.ver", "movimientos.ver", "movimientos.solicitar", "bajas.solicitar",
      "prestamos.ver", "prestamos.solicitar", "solicitudes.ver", "solicitudes.crear",
      "consultas.usar", "inventario.ver", "inventario.capturar", "mantenciones.ver", "reportes.ver",
    ],
  },
  {
    codigo: "CONSULTA",
    nombre: "Sólo consulta",
    descripcion: "Lectura de información de sus centros de costo.",
    permisos: [
      "dashboard.ver", "activos.ver", "movimientos.ver", "prestamos.ver", "solicitudes.ver",
      "consultas.usar", "reportes.ver",
    ],
  },
];
