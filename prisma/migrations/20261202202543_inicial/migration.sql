-- CreateEnum
CREATE TYPE "EstadoConservacion" AS ENUM ('BUENO', 'REGULAR', 'MALO');

-- CreateEnum
CREATE TYPE "SituacionActivo" AS ENUM ('VIGENTE', 'EN_PRESTAMO', 'EN_MANTENCION', 'BAJA_SOLICITADA', 'DADO_DE_BAJA');

-- CreateEnum
CREATE TYPE "DestinoFinal" AS ENUM ('DONACION', 'REMATE', 'RECICLAJE', 'DESTRUCCION');

-- CreateEnum
CREATE TYPE "TipoMovimientoActivo" AS ENUM ('ALTA', 'TRASLADO', 'CAMBIO_RESPONSABLE', 'CAMBIO_UBICACION', 'BAJA', 'DESTINO_FINAL', 'PRESTAMO', 'DEVOLUCION_PRESTAMO', 'INGRESO_MANTENCION', 'SALIDA_MANTENCION', 'ACTUALIZACION');

-- CreateEnum
CREATE TYPE "TipoSolicitudMovimiento" AS ENUM ('TRASLADO', 'CAMBIO_RESPONSABLE', 'BAJA');

-- CreateEnum
CREATE TYPE "EstadoSolicitud" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoCuenta" AS ENUM ('ACTIVO', 'PASIVO', 'PATRIMONIO', 'INGRESO', 'GASTO', 'ORDEN');

-- CreateEnum
CREATE TYPE "TipoDocumento" AS ENUM ('FACTURA', 'FACTURA_EXENTA', 'GUIA_DESPACHO', 'ORDEN_COMPRA', 'BOLETA', 'RESOLUCION', 'DONACION', 'OTRO');

-- CreateEnum
CREATE TYPE "DestinoLinea" AS ENUM ('ACTIVO', 'PRODUCTO');

-- CreateEnum
CREATE TYPE "TipoProceso" AS ENUM ('DEPRECIACION', 'CORRECCION_MONETARIA');

-- CreateEnum
CREATE TYPE "EstadoProceso" AS ENUM ('PROCESADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "TipoAsiento" AS ENUM ('ALTA', 'DEPRECIACION', 'CORRECCION_MONETARIA', 'BAJA', 'AJUSTE');

-- CreateEnum
CREATE TYPE "EstadoCampana" AS ENUM ('PLANIFICADA', 'EN_CURSO', 'CERRADA');

-- CreateEnum
CREATE TYPE "TipoLectura" AS ENUM ('ENCONTRADO', 'NO_REGISTRADO', 'FUERA_DE_ALCANCE', 'REPETIDO');

-- CreateEnum
CREATE TYPE "TipoMovimientoBodega" AS ENUM ('ENTRADA', 'SALIDA', 'TRASPASO', 'AJUSTE_POSITIVO', 'AJUSTE_NEGATIVO');

-- CreateEnum
CREATE TYPE "EstadoMovimientoBodega" AS ENUM ('CONFIRMADO', 'ANULADO');

-- CreateEnum
CREATE TYPE "EstadoPrestamo" AS ENUM ('SOLICITADO', 'APROBADO', 'RECHAZADO', 'ENTREGADO', 'DEVUELTO', 'ANULADO');

-- CreateEnum
CREATE TYPE "TipoMantencion" AS ENUM ('PREVENTIVA', 'CORRECTIVA');

-- CreateEnum
CREATE TYPE "EstadoMantencion" AS ENUM ('PROGRAMADA', 'EN_CURSO', 'COMPLETADA', 'ANULADA');

-- CreateEnum
CREATE TYPE "EstadoSolicitudProducto" AS ENUM ('PENDIENTE', 'APROBADA', 'RECHAZADA', 'ENTREGADA', 'ENTREGA_PARCIAL', 'ANULADA');

-- CreateEnum
CREATE TYPE "TipoConsulta" AS ENUM ('CONSULTA_INVENTARIO', 'COMUNICACION_CENTROS');

-- CreateEnum
CREATE TYPE "EstadoConsulta" AS ENUM ('ABIERTA', 'RESPONDIDA', 'CERRADA');

-- CreateEnum
CREATE TYPE "CategoriaArchivo" AS ENUM ('DOCUMENTO', 'FOTOGRAFIA', 'VIDEO');

-- CreateEnum
CREATE TYPE "EstadoCierre" AS ENUM ('CERRADO', 'REABIERTO');

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "rut" VARCHAR(12),
    "nombre" VARCHAR(150) NOT NULL,
    "email" VARCHAR(150) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "rol_id" INTEGER NOT NULL,
    "intentos_fallidos" INTEGER NOT NULL DEFAULT 0,
    "bloqueado_hasta" TIMESTAMP(3),
    "debe_cambiar_clave" BOOLEAN NOT NULL DEFAULT false,
    "ultimo_acceso" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(100) NOT NULL,
    "descripcion" VARCHAR(300),
    "sistema" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permisos" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(60) NOT NULL,
    "modulo" VARCHAR(40) NOT NULL,
    "descripcion" VARCHAR(200) NOT NULL,

    CONSTRAINT "permisos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles_permisos" (
    "rol_id" INTEGER NOT NULL,
    "permiso_id" INTEGER NOT NULL,

    CONSTRAINT "roles_permisos_pkey" PRIMARY KEY ("rol_id","permiso_id")
);

-- CreateTable
CREATE TABLE "usuarios_centros_costo" (
    "usuario_id" INTEGER NOT NULL,
    "centro_costo_id" INTEGER NOT NULL,

    CONSTRAINT "usuarios_centros_costo_pkey" PRIMARY KEY ("usuario_id","centro_costo_id")
);

-- CreateTable
CREATE TABLE "sesiones" (
    "id" VARCHAR(64) NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "expira_en" TIMESTAMP(3) NOT NULL,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" BIGSERIAL NOT NULL,
    "usuario_id" INTEGER,
    "accion" VARCHAR(40) NOT NULL,
    "entidad" VARCHAR(60) NOT NULL,
    "entidad_id" VARCHAR(60),
    "descripcion" VARCHAR(500) NOT NULL,
    "datos_antes" JSONB,
    "datos_despues" JSONB,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(300),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notificaciones" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "clave" VARCHAR(120) NOT NULL,
    "tipo" VARCHAR(40) NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "mensaje" VARCHAR(600) NOT NULL,
    "enlace" VARCHAR(300),
    "leida" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notificaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parametros_sistema" (
    "clave" VARCHAR(80) NOT NULL,
    "valor" VARCHAR(500) NOT NULL,
    "descripcion" VARCHAR(300),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "parametros_sistema_pkey" PRIMARY KEY ("clave")
);

-- CreateTable
CREATE TABLE "correlativos" (
    "clave" VARCHAR(40) NOT NULL,
    "valor" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "correlativos_pkey" PRIMARY KEY ("clave")
);

-- CreateTable
CREATE TABLE "tutoriales" (
    "id" SERIAL NOT NULL,
    "modulo" VARCHAR(40) NOT NULL,
    "titulo" VARCHAR(200) NOT NULL,
    "descripcion" VARCHAR(600),
    "url" VARCHAR(500),
    "archivo_id" INTEGER,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tutoriales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "centros_costo" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "descripcion" VARCHAR(300),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "centros_costo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ubicaciones" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "descripcion" VARCHAR(300),
    "centro_costo_id" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ubicaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "responsables" (
    "id" SERIAL NOT NULL,
    "rut" VARCHAR(12) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "cargo" VARCHAR(120),
    "email" VARCHAR(150),
    "telefono" VARCHAR(30),
    "centro_costo_id" INTEGER NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "responsables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cuentas_contables" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "tipo" "TipoCuenta" NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cuentas_contables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clasificaciones" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(30) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "nivel" SMALLINT NOT NULL,
    "padre_id" INTEGER,
    "cuenta_activo_id" INTEGER,
    "cuenta_dep_acum_id" INTEGER,
    "cuenta_gasto_dep_id" INTEGER,
    "vida_util_meses" INTEGER,
    "depreciable" BOOLEAN NOT NULL DEFAULT true,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clasificaciones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "proveedores" (
    "id" SERIAL NOT NULL,
    "rut" VARCHAR(12) NOT NULL,
    "razon_social" VARCHAR(200) NOT NULL,
    "giro" VARCHAR(200),
    "direccion" VARCHAR(250),
    "comuna" VARCHAR(80),
    "email" VARCHAR(150),
    "telefono" VARCHAR(30),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos_adquisicion" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoDocumento" NOT NULL,
    "numero" VARCHAR(40) NOT NULL,
    "fecha" DATE NOT NULL,
    "proveedor_id" INTEGER,
    "orden_compra" VARCHAR(60),
    "monto_neto" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "monto_exento" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "iva" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "monto_total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "observacion" VARCHAR(500),
    "origen_xml" BOOLEAN NOT NULL DEFAULT false,
    "creado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "documentos_adquisicion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "documentos_lineas" (
    "id" SERIAL NOT NULL,
    "documento_id" INTEGER NOT NULL,
    "numero_linea" INTEGER NOT NULL,
    "codigo_item" VARCHAR(60),
    "descripcion" VARCHAR(500) NOT NULL,
    "cantidad" DECIMAL(14,3) NOT NULL,
    "unidad" VARCHAR(20),
    "precio_unitario" DECIMAL(18,4) NOT NULL,
    "monto_total" DECIMAL(18,2) NOT NULL,
    "destino" "DestinoLinea",
    "procesada" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "documentos_lineas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "activos" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(40) NOT NULL,
    "descripcion" VARCHAR(300) NOT NULL,
    "marca" VARCHAR(80),
    "modelo" VARCHAR(80),
    "serie" VARCHAR(80),
    "clasificacion_id" INTEGER NOT NULL,
    "proveedor_id" INTEGER,
    "documento_id" INTEGER,
    "documento_linea_id" INTEGER,
    "fecha_adquisicion" DATE NOT NULL,
    "valor_adquisicion" DECIMAL(18,2) NOT NULL,
    "valor_actualizado" DECIMAL(18,2) NOT NULL,
    "valor_residual" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "depreciacion_acumulada" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "vida_util_meses" INTEGER NOT NULL,
    "depreciable" BOOLEAN NOT NULL DEFAULT true,
    "centro_costo_id" INTEGER NOT NULL,
    "ubicacion_id" INTEGER,
    "responsable_id" INTEGER,
    "estado_conservacion" "EstadoConservacion" NOT NULL DEFAULT 'BUENO',
    "situacion" "SituacionActivo" NOT NULL DEFAULT 'VIGENTE',
    "prestable" BOOLEAN NOT NULL DEFAULT false,
    "observaciones" VARCHAR(1000),
    "fecha_baja" DATE,
    "destino_final" "DestinoFinal",
    "destino_final_fecha" DATE,
    "destino_final_detalle" VARCHAR(500),
    "creado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "activos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "archivos" (
    "id" SERIAL NOT NULL,
    "nombre_original" VARCHAR(255) NOT NULL,
    "ruta_relativa" VARCHAR(300) NOT NULL,
    "mime" VARCHAR(120) NOT NULL,
    "tamano" INTEGER NOT NULL,
    "sha256" VARCHAR(64) NOT NULL,
    "categoria" "CategoriaArchivo" NOT NULL,
    "descripcion" VARCHAR(300),
    "activo_id" INTEGER,
    "documento_id" INTEGER,
    "mantencion_id" INTEGER,
    "garantia_id" INTEGER,
    "solicitud_mov_id" INTEGER,
    "subido_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "archivos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitudes_movimiento" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "tipo" "TipoSolicitudMovimiento" NOT NULL,
    "estado" "EstadoSolicitud" NOT NULL DEFAULT 'PENDIENTE',
    "centro_destino_id" INTEGER,
    "ubicacion_destino_id" INTEGER,
    "responsable_destino_id" INTEGER,
    "destino_final" "DestinoFinal",
    "motivo" VARCHAR(1000) NOT NULL,
    "resolucion_numero" VARCHAR(60),
    "solicitante_id" INTEGER NOT NULL,
    "resolutor_id" INTEGER,
    "fecha_resolucion" TIMESTAMP(3),
    "observacion_resolucion" VARCHAR(1000),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitudes_movimiento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitudes_movimiento_detalle" (
    "solicitud_id" INTEGER NOT NULL,
    "activo_id" INTEGER NOT NULL,

    CONSTRAINT "solicitudes_movimiento_detalle_pkey" PRIMARY KEY ("solicitud_id","activo_id")
);

-- CreateTable
CREATE TABLE "movimientos_activo" (
    "id" SERIAL NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "tipo" "TipoMovimientoActivo" NOT NULL,
    "fecha" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "centro_origen_id" INTEGER,
    "centro_destino_id" INTEGER,
    "ubicacion_origen_id" INTEGER,
    "ubicacion_destino_id" INTEGER,
    "responsable_origen_id" INTEGER,
    "responsable_destino_id" INTEGER,
    "solicitud_id" INTEGER,
    "usuario_id" INTEGER,
    "detalle" VARCHAR(1000),

    CONSTRAINT "movimientos_activo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "factores_correccion" (
    "id" SERIAL NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes_origen" SMALLINT NOT NULL,
    "porcentaje" DECIMAL(10,4) NOT NULL,
    "fuente" VARCHAR(300),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "factores_correccion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procesos_contables" (
    "id" SERIAL NOT NULL,
    "tipo" "TipoProceso" NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "estado" "EstadoProceso" NOT NULL DEFAULT 'PROCESADO',
    "total_monto" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "total_activos" INTEGER NOT NULL DEFAULT 0,
    "ejecutado_por_id" INTEGER,
    "anulado_por_id" INTEGER,
    "fecha_anulacion" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "procesos_contables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procesos_detalle" (
    "id" SERIAL NOT NULL,
    "proceso_id" INTEGER NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "valor_base" DECIMAL(18,2) NOT NULL,
    "porcentaje" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "monto" DECIMAL(18,2) NOT NULL,
    "ajuste_dep_acum" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "dep_acum_anterior" DECIMAL(18,2) NOT NULL,
    "dep_acum_nueva" DECIMAL(18,2) NOT NULL,
    "valor_act_anterior" DECIMAL(18,2) NOT NULL,
    "valor_act_nuevo" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "procesos_detalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asientos_contables" (
    "id" SERIAL NOT NULL,
    "numero" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "tipo" "TipoAsiento" NOT NULL,
    "glosa" VARCHAR(500) NOT NULL,
    "proceso_id" INTEGER,
    "activo_id" INTEGER,
    "total" DECIMAL(18,2) NOT NULL,
    "anulado" BOOLEAN NOT NULL DEFAULT false,
    "creado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "asientos_contables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "asientos_lineas" (
    "id" SERIAL NOT NULL,
    "asiento_id" INTEGER NOT NULL,
    "cuenta_id" INTEGER NOT NULL,
    "centro_costo_id" INTEGER,
    "debe" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "haber" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "glosa" VARCHAR(300),

    CONSTRAINT "asientos_lineas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cierres_mensuales" (
    "id" SERIAL NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "estado" "EstadoCierre" NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "cierres_mensuales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cierres_eventos" (
    "id" SERIAL NOT NULL,
    "cierre_id" INTEGER NOT NULL,
    "accion" VARCHAR(20) NOT NULL,
    "usuario_id" INTEGER,
    "motivo" VARCHAR(1000),
    "resolucion" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cierres_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campanas_inventario" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "descripcion" VARCHAR(1000),
    "fecha_inicio" DATE NOT NULL,
    "fecha_fin" DATE,
    "estado" "EstadoCampana" NOT NULL DEFAULT 'PLANIFICADA',
    "creada_por_id" INTEGER,
    "cerrada_por_id" INTEGER,
    "fecha_cierre" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campanas_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campanas_centros" (
    "campana_id" INTEGER NOT NULL,
    "centro_costo_id" INTEGER NOT NULL,

    CONSTRAINT "campanas_centros_pkey" PRIMARY KEY ("campana_id","centro_costo_id")
);

-- CreateTable
CREATE TABLE "campanas_detalle" (
    "id" SERIAL NOT NULL,
    "campana_id" INTEGER NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "centro_esperado_id" INTEGER NOT NULL,
    "ubicacion_esperada_id" INTEGER,
    "encontrado" BOOLEAN NOT NULL DEFAULT false,
    "fecha_lectura" TIMESTAMP(3),
    "leido_por_id" INTEGER,
    "centro_encontrado_id" INTEGER,
    "ubicacion_encontrada_id" INTEGER,
    "estado_fisico" "EstadoConservacion",
    "observacion" VARCHAR(500),

    CONSTRAINT "campanas_detalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lecturas_inventario" (
    "id" SERIAL NOT NULL,
    "campana_id" INTEGER NOT NULL,
    "codigo_leido" VARCHAR(200) NOT NULL,
    "tipo" "TipoLectura" NOT NULL,
    "activo_id" INTEGER,
    "centro_costo_id" INTEGER,
    "ubicacion_id" INTEGER,
    "descripcion" VARCHAR(500),
    "usuario_id" INTEGER,
    "dispositivo" VARCHAR(200),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "lecturas_inventario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bodegas" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "direccion" VARCHAR(250),
    "centro_costo_id" INTEGER NOT NULL,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bodegas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "familias_producto" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(20) NOT NULL,
    "nombre" VARCHAR(150) NOT NULL,
    "padre_id" INTEGER,
    "cuenta_id" INTEGER,
    "activa" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "familias_producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(40) NOT NULL,
    "nombre" VARCHAR(200) NOT NULL,
    "descripcion" VARCHAR(500),
    "familia_id" INTEGER NOT NULL,
    "unidad" VARCHAR(20) NOT NULL DEFAULT 'UN',
    "stock_minimo" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "productos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "productos_codigos_barra" (
    "id" SERIAL NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "codigo" VARCHAR(60) NOT NULL,
    "proveedor_id" INTEGER,

    CONSTRAINT "productos_codigos_barra_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_bodega" (
    "bodega_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "costo_promedio" DECIMAL(18,4) NOT NULL DEFAULT 0,
    "stock_minimo" DECIMAL(14,3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_bodega_pkey" PRIMARY KEY ("bodega_id","producto_id")
);

-- CreateTable
CREATE TABLE "movimientos_bodega" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "tipo" "TipoMovimientoBodega" NOT NULL,
    "estado" "EstadoMovimientoBodega" NOT NULL DEFAULT 'CONFIRMADO',
    "bodega_id" INTEGER NOT NULL,
    "bodega_destino_id" INTEGER,
    "centro_costo_destino_id" INTEGER,
    "documento_id" INTEGER,
    "proveedor_id" INTEGER,
    "solicitud_id" INTEGER,
    "fecha" DATE NOT NULL,
    "observacion" VARCHAR(500),
    "total" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "usuario_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_bodega_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimientos_bodega_detalle" (
    "id" SERIAL NOT NULL,
    "movimiento_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad" DECIMAL(14,3) NOT NULL,
    "costo_unitario" DECIMAL(18,4) NOT NULL,
    "total" DECIMAL(18,2) NOT NULL,

    CONSTRAINT "movimientos_bodega_detalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kardex" (
    "id" SERIAL NOT NULL,
    "bodega_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "movimiento_id" INTEGER NOT NULL,
    "fecha" DATE NOT NULL,
    "tipo" "TipoMovimientoBodega" NOT NULL,
    "entrada" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "salida" DECIMAL(14,3) NOT NULL DEFAULT 0,
    "costo_unitario" DECIMAL(18,4) NOT NULL,
    "saldo_cantidad" DECIMAL(14,3) NOT NULL,
    "saldo_costo_prom" DECIMAL(18,4) NOT NULL,
    "saldo_valor" DECIMAL(18,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kardex_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitudes_producto" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "centro_costo_id" INTEGER NOT NULL,
    "bodega_id" INTEGER NOT NULL,
    "estado" "EstadoSolicitudProducto" NOT NULL DEFAULT 'PENDIENTE',
    "observacion" VARCHAR(1000),
    "respuesta" VARCHAR(1000),
    "solicitante_id" INTEGER NOT NULL,
    "atendida_por_id" INTEGER,
    "fecha_respuesta" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "solicitudes_producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "solicitudes_producto_detalle" (
    "id" SERIAL NOT NULL,
    "solicitud_id" INTEGER NOT NULL,
    "producto_id" INTEGER NOT NULL,
    "cantidad_solicitada" DECIMAL(14,3) NOT NULL,
    "cantidad_entregada" DECIMAL(14,3) NOT NULL DEFAULT 0,

    CONSTRAINT "solicitudes_producto_detalle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultas" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "tipo" "TipoConsulta" NOT NULL,
    "asunto" VARCHAR(200) NOT NULL,
    "estado" "EstadoConsulta" NOT NULL DEFAULT 'ABIERTA',
    "centro_origen_id" INTEGER,
    "centro_destino_id" INTEGER,
    "activo_id" INTEGER,
    "creada_por_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "consultas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consultas_mensajes" (
    "id" SERIAL NOT NULL,
    "consulta_id" INTEGER NOT NULL,
    "autor_id" INTEGER NOT NULL,
    "mensaje" VARCHAR(4000) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "consultas_mensajes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prestamos" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "responsable_id" INTEGER NOT NULL,
    "estado" "EstadoPrestamo" NOT NULL DEFAULT 'SOLICITADO',
    "motivo" VARCHAR(1000) NOT NULL,
    "fecha_retiro" TIMESTAMP(3) NOT NULL,
    "fecha_devolucion_prevista" TIMESTAMP(3) NOT NULL,
    "fecha_entrega" TIMESTAMP(3),
    "fecha_devolucion" TIMESTAMP(3),
    "solicitado_por_id" INTEGER NOT NULL,
    "aprobado_por_id" INTEGER,
    "entregado_por_id" INTEGER,
    "recibido_por_id" INTEGER,
    "observacion_entrega" VARCHAR(500),
    "observacion_devolucion" VARCHAR(500),
    "estado_devolucion" "EstadoConservacion",
    "observacion_resolucion" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prestamos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "garantias" (
    "id" SERIAL NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "proveedor_id" INTEGER,
    "fecha_inicio" DATE NOT NULL,
    "fecha_vencimiento" DATE NOT NULL,
    "cobertura" VARCHAR(1000) NOT NULL,
    "numero_documento" VARCHAR(60),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "garantias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mantenciones" (
    "id" SERIAL NOT NULL,
    "numero" VARCHAR(20) NOT NULL,
    "activo_id" INTEGER NOT NULL,
    "tipo" "TipoMantencion" NOT NULL,
    "estado" "EstadoMantencion" NOT NULL DEFAULT 'PROGRAMADA',
    "fecha_programada" DATE NOT NULL,
    "fecha_inicio" TIMESTAMP(3),
    "fecha_termino" TIMESTAMP(3),
    "proveedor_id" INTEGER,
    "descripcion" VARCHAR(1000) NOT NULL,
    "diagnostico" VARCHAR(1000),
    "solucion" VARCHAR(1000),
    "costo" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "en_garantia" BOOLEAN NOT NULL DEFAULT false,
    "periodicidad_meses" INTEGER,
    "registrado_por_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mantenciones_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_rut_key" ON "usuarios"("rut");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE INDEX "usuarios_rol_id_idx" ON "usuarios"("rol_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_codigo_key" ON "roles"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "permisos_codigo_key" ON "permisos"("codigo");

-- CreateIndex
CREATE INDEX "sesiones_usuario_id_idx" ON "sesiones"("usuario_id");

-- CreateIndex
CREATE INDEX "sesiones_expira_en_idx" ON "sesiones"("expira_en");

-- CreateIndex
CREATE INDEX "auditoria_entidad_entidad_id_idx" ON "auditoria"("entidad", "entidad_id");

-- CreateIndex
CREATE INDEX "auditoria_usuario_id_idx" ON "auditoria"("usuario_id");

-- CreateIndex
CREATE INDEX "auditoria_created_at_idx" ON "auditoria"("created_at");

-- CreateIndex
CREATE INDEX "notificaciones_usuario_id_leida_idx" ON "notificaciones"("usuario_id", "leida");

-- CreateIndex
CREATE UNIQUE INDEX "notificaciones_usuario_id_clave_key" ON "notificaciones"("usuario_id", "clave");

-- CreateIndex
CREATE UNIQUE INDEX "tutoriales_archivo_id_key" ON "tutoriales"("archivo_id");

-- CreateIndex
CREATE INDEX "tutoriales_modulo_idx" ON "tutoriales"("modulo");

-- CreateIndex
CREATE UNIQUE INDEX "centros_costo_codigo_key" ON "centros_costo"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "ubicaciones_centro_costo_id_codigo_key" ON "ubicaciones"("centro_costo_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "responsables_rut_key" ON "responsables"("rut");

-- CreateIndex
CREATE INDEX "responsables_centro_costo_id_idx" ON "responsables"("centro_costo_id");

-- CreateIndex
CREATE UNIQUE INDEX "cuentas_contables_codigo_key" ON "cuentas_contables"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "clasificaciones_codigo_key" ON "clasificaciones"("codigo");

-- CreateIndex
CREATE INDEX "clasificaciones_padre_id_idx" ON "clasificaciones"("padre_id");

-- CreateIndex
CREATE UNIQUE INDEX "proveedores_rut_key" ON "proveedores"("rut");

-- CreateIndex
CREATE INDEX "documentos_adquisicion_fecha_idx" ON "documentos_adquisicion"("fecha");

-- CreateIndex
CREATE UNIQUE INDEX "documentos_adquisicion_tipo_numero_proveedor_id_key" ON "documentos_adquisicion"("tipo", "numero", "proveedor_id");

-- CreateIndex
CREATE UNIQUE INDEX "documentos_lineas_documento_id_numero_linea_key" ON "documentos_lineas"("documento_id", "numero_linea");

-- CreateIndex
CREATE UNIQUE INDEX "activos_codigo_key" ON "activos"("codigo");

-- CreateIndex
CREATE INDEX "activos_centro_costo_id_idx" ON "activos"("centro_costo_id");

-- CreateIndex
CREATE INDEX "activos_clasificacion_id_idx" ON "activos"("clasificacion_id");

-- CreateIndex
CREATE INDEX "activos_responsable_id_idx" ON "activos"("responsable_id");

-- CreateIndex
CREATE INDEX "activos_situacion_idx" ON "activos"("situacion");

-- CreateIndex
CREATE INDEX "activos_fecha_adquisicion_idx" ON "activos"("fecha_adquisicion");

-- CreateIndex
CREATE UNIQUE INDEX "archivos_ruta_relativa_key" ON "archivos"("ruta_relativa");

-- CreateIndex
CREATE INDEX "archivos_activo_id_idx" ON "archivos"("activo_id");

-- CreateIndex
CREATE INDEX "archivos_documento_id_idx" ON "archivos"("documento_id");

-- CreateIndex
CREATE INDEX "archivos_mantencion_id_idx" ON "archivos"("mantencion_id");

-- CreateIndex
CREATE INDEX "archivos_garantia_id_idx" ON "archivos"("garantia_id");

-- CreateIndex
CREATE UNIQUE INDEX "solicitudes_movimiento_numero_key" ON "solicitudes_movimiento"("numero");

-- CreateIndex
CREATE INDEX "solicitudes_movimiento_estado_idx" ON "solicitudes_movimiento"("estado");

-- CreateIndex
CREATE INDEX "solicitudes_movimiento_tipo_idx" ON "solicitudes_movimiento"("tipo");

-- CreateIndex
CREATE INDEX "solicitudes_movimiento_detalle_activo_id_idx" ON "solicitudes_movimiento_detalle"("activo_id");

-- CreateIndex
CREATE INDEX "movimientos_activo_activo_id_fecha_idx" ON "movimientos_activo"("activo_id", "fecha");

-- CreateIndex
CREATE INDEX "movimientos_activo_fecha_idx" ON "movimientos_activo"("fecha");

-- CreateIndex
CREATE INDEX "movimientos_activo_tipo_idx" ON "movimientos_activo"("tipo");

-- CreateIndex
CREATE UNIQUE INDEX "factores_correccion_anio_mes_origen_key" ON "factores_correccion"("anio", "mes_origen");

-- CreateIndex
CREATE INDEX "procesos_contables_tipo_anio_mes_idx" ON "procesos_contables"("tipo", "anio", "mes");

-- CreateIndex
CREATE INDEX "procesos_detalle_activo_id_idx" ON "procesos_detalle"("activo_id");

-- CreateIndex
CREATE UNIQUE INDEX "procesos_detalle_proceso_id_activo_id_key" ON "procesos_detalle"("proceso_id", "activo_id");

-- CreateIndex
CREATE UNIQUE INDEX "asientos_contables_numero_key" ON "asientos_contables"("numero");

-- CreateIndex
CREATE INDEX "asientos_contables_anio_mes_idx" ON "asientos_contables"("anio", "mes");

-- CreateIndex
CREATE INDEX "asientos_contables_tipo_idx" ON "asientos_contables"("tipo");

-- CreateIndex
CREATE INDEX "asientos_lineas_asiento_id_idx" ON "asientos_lineas"("asiento_id");

-- CreateIndex
CREATE INDEX "asientos_lineas_cuenta_id_idx" ON "asientos_lineas"("cuenta_id");

-- CreateIndex
CREATE UNIQUE INDEX "cierres_mensuales_anio_mes_key" ON "cierres_mensuales"("anio", "mes");

-- CreateIndex
CREATE INDEX "cierres_eventos_cierre_id_idx" ON "cierres_eventos"("cierre_id");

-- CreateIndex
CREATE UNIQUE INDEX "campanas_inventario_codigo_key" ON "campanas_inventario"("codigo");

-- CreateIndex
CREATE INDEX "campanas_detalle_campana_id_encontrado_idx" ON "campanas_detalle"("campana_id", "encontrado");

-- CreateIndex
CREATE UNIQUE INDEX "campanas_detalle_campana_id_activo_id_key" ON "campanas_detalle"("campana_id", "activo_id");

-- CreateIndex
CREATE INDEX "lecturas_inventario_campana_id_tipo_idx" ON "lecturas_inventario"("campana_id", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "bodegas_codigo_key" ON "bodegas"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "familias_producto_codigo_key" ON "familias_producto"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigo_key" ON "productos"("codigo");

-- CreateIndex
CREATE INDEX "productos_familia_id_idx" ON "productos"("familia_id");

-- CreateIndex
CREATE UNIQUE INDEX "productos_codigos_barra_codigo_key" ON "productos_codigos_barra"("codigo");

-- CreateIndex
CREATE INDEX "productos_codigos_barra_producto_id_idx" ON "productos_codigos_barra"("producto_id");

-- CreateIndex
CREATE UNIQUE INDEX "movimientos_bodega_numero_key" ON "movimientos_bodega"("numero");

-- CreateIndex
CREATE UNIQUE INDEX "movimientos_bodega_solicitud_id_key" ON "movimientos_bodega"("solicitud_id");

-- CreateIndex
CREATE INDEX "movimientos_bodega_bodega_id_fecha_idx" ON "movimientos_bodega"("bodega_id", "fecha");

-- CreateIndex
CREATE INDEX "movimientos_bodega_tipo_idx" ON "movimientos_bodega"("tipo");

-- CreateIndex
CREATE INDEX "movimientos_bodega_detalle_movimiento_id_idx" ON "movimientos_bodega_detalle"("movimiento_id");

-- CreateIndex
CREATE INDEX "kardex_bodega_id_producto_id_id_idx" ON "kardex"("bodega_id", "producto_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "solicitudes_producto_numero_key" ON "solicitudes_producto"("numero");

-- CreateIndex
CREATE INDEX "solicitudes_producto_estado_idx" ON "solicitudes_producto"("estado");

-- CreateIndex
CREATE INDEX "solicitudes_producto_centro_costo_id_idx" ON "solicitudes_producto"("centro_costo_id");

-- CreateIndex
CREATE UNIQUE INDEX "solicitudes_producto_detalle_solicitud_id_producto_id_key" ON "solicitudes_producto_detalle"("solicitud_id", "producto_id");

-- CreateIndex
CREATE UNIQUE INDEX "consultas_numero_key" ON "consultas"("numero");

-- CreateIndex
CREATE INDEX "consultas_estado_idx" ON "consultas"("estado");

-- CreateIndex
CREATE INDEX "consultas_mensajes_consulta_id_idx" ON "consultas_mensajes"("consulta_id");

-- CreateIndex
CREATE UNIQUE INDEX "prestamos_numero_key" ON "prestamos"("numero");

-- CreateIndex
CREATE INDEX "prestamos_activo_id_idx" ON "prestamos"("activo_id");

-- CreateIndex
CREATE INDEX "prestamos_estado_idx" ON "prestamos"("estado");

-- CreateIndex
CREATE INDEX "prestamos_fecha_retiro_idx" ON "prestamos"("fecha_retiro");

-- CreateIndex
CREATE INDEX "prestamos_fecha_devolucion_prevista_idx" ON "prestamos"("fecha_devolucion_prevista");

-- CreateIndex
CREATE INDEX "garantias_activo_id_idx" ON "garantias"("activo_id");

-- CreateIndex
CREATE INDEX "garantias_fecha_vencimiento_idx" ON "garantias"("fecha_vencimiento");

-- CreateIndex
CREATE UNIQUE INDEX "mantenciones_numero_key" ON "mantenciones"("numero");

-- CreateIndex
CREATE INDEX "mantenciones_activo_id_idx" ON "mantenciones"("activo_id");

-- CreateIndex
CREATE INDEX "mantenciones_estado_fecha_programada_idx" ON "mantenciones"("estado", "fecha_programada");

-- AddForeignKey
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_rol_id_fkey" FOREIGN KEY ("rol_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "roles_permisos" ADD CONSTRAINT "roles_permisos_permiso_id_fkey" FOREIGN KEY ("permiso_id") REFERENCES "permisos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_centros_costo" ADD CONSTRAINT "usuarios_centros_costo_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_centros_costo" ADD CONSTRAINT "usuarios_centros_costo_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notificaciones" ADD CONSTRAINT "notificaciones_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tutoriales" ADD CONSTRAINT "tutoriales_archivo_id_fkey" FOREIGN KEY ("archivo_id") REFERENCES "archivos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ubicaciones" ADD CONSTRAINT "ubicaciones_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "responsables" ADD CONSTRAINT "responsables_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clasificaciones" ADD CONSTRAINT "clasificaciones_padre_id_fkey" FOREIGN KEY ("padre_id") REFERENCES "clasificaciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clasificaciones" ADD CONSTRAINT "clasificaciones_cuenta_activo_id_fkey" FOREIGN KEY ("cuenta_activo_id") REFERENCES "cuentas_contables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clasificaciones" ADD CONSTRAINT "clasificaciones_cuenta_dep_acum_id_fkey" FOREIGN KEY ("cuenta_dep_acum_id") REFERENCES "cuentas_contables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clasificaciones" ADD CONSTRAINT "clasificaciones_cuenta_gasto_dep_id_fkey" FOREIGN KEY ("cuenta_gasto_dep_id") REFERENCES "cuentas_contables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos_adquisicion" ADD CONSTRAINT "documentos_adquisicion_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "documentos_lineas" ADD CONSTRAINT "documentos_lineas_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos_adquisicion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_clasificacion_id_fkey" FOREIGN KEY ("clasificacion_id") REFERENCES "clasificaciones"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos_adquisicion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_documento_linea_id_fkey" FOREIGN KEY ("documento_linea_id") REFERENCES "documentos_lineas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activos" ADD CONSTRAINT "activos_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "responsables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos_adquisicion"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_mantencion_id_fkey" FOREIGN KEY ("mantencion_id") REFERENCES "mantenciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_garantia_id_fkey" FOREIGN KEY ("garantia_id") REFERENCES "garantias"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_solicitud_mov_id_fkey" FOREIGN KEY ("solicitud_mov_id") REFERENCES "solicitudes_movimiento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_movimiento" ADD CONSTRAINT "solicitudes_movimiento_centro_destino_id_fkey" FOREIGN KEY ("centro_destino_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_movimiento" ADD CONSTRAINT "solicitudes_movimiento_ubicacion_destino_id_fkey" FOREIGN KEY ("ubicacion_destino_id") REFERENCES "ubicaciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_movimiento" ADD CONSTRAINT "solicitudes_movimiento_responsable_destino_id_fkey" FOREIGN KEY ("responsable_destino_id") REFERENCES "responsables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_movimiento_detalle" ADD CONSTRAINT "solicitudes_movimiento_detalle_solicitud_id_fkey" FOREIGN KEY ("solicitud_id") REFERENCES "solicitudes_movimiento"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_movimiento_detalle" ADD CONSTRAINT "solicitudes_movimiento_detalle_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_centro_origen_id_fkey" FOREIGN KEY ("centro_origen_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_centro_destino_id_fkey" FOREIGN KEY ("centro_destino_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_ubicacion_origen_id_fkey" FOREIGN KEY ("ubicacion_origen_id") REFERENCES "ubicaciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_ubicacion_destino_id_fkey" FOREIGN KEY ("ubicacion_destino_id") REFERENCES "ubicaciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_responsable_origen_id_fkey" FOREIGN KEY ("responsable_origen_id") REFERENCES "responsables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_responsable_destino_id_fkey" FOREIGN KEY ("responsable_destino_id") REFERENCES "responsables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_activo" ADD CONSTRAINT "movimientos_activo_solicitud_id_fkey" FOREIGN KEY ("solicitud_id") REFERENCES "solicitudes_movimiento"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procesos_detalle" ADD CONSTRAINT "procesos_detalle_proceso_id_fkey" FOREIGN KEY ("proceso_id") REFERENCES "procesos_contables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procesos_detalle" ADD CONSTRAINT "procesos_detalle_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_contables" ADD CONSTRAINT "asientos_contables_proceso_id_fkey" FOREIGN KEY ("proceso_id") REFERENCES "procesos_contables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_contables" ADD CONSTRAINT "asientos_contables_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_lineas" ADD CONSTRAINT "asientos_lineas_asiento_id_fkey" FOREIGN KEY ("asiento_id") REFERENCES "asientos_contables"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_lineas" ADD CONSTRAINT "asientos_lineas_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas_contables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "asientos_lineas" ADD CONSTRAINT "asientos_lineas_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cierres_eventos" ADD CONSTRAINT "cierres_eventos_cierre_id_fkey" FOREIGN KEY ("cierre_id") REFERENCES "cierres_mensuales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campanas_centros" ADD CONSTRAINT "campanas_centros_campana_id_fkey" FOREIGN KEY ("campana_id") REFERENCES "campanas_inventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campanas_centros" ADD CONSTRAINT "campanas_centros_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campanas_detalle" ADD CONSTRAINT "campanas_detalle_campana_id_fkey" FOREIGN KEY ("campana_id") REFERENCES "campanas_inventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campanas_detalle" ADD CONSTRAINT "campanas_detalle_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campanas_detalle" ADD CONSTRAINT "campanas_detalle_centro_esperado_id_fkey" FOREIGN KEY ("centro_esperado_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturas_inventario" ADD CONSTRAINT "lecturas_inventario_campana_id_fkey" FOREIGN KEY ("campana_id") REFERENCES "campanas_inventario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturas_inventario" ADD CONSTRAINT "lecturas_inventario_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturas_inventario" ADD CONSTRAINT "lecturas_inventario_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lecturas_inventario" ADD CONSTRAINT "lecturas_inventario_ubicacion_id_fkey" FOREIGN KEY ("ubicacion_id") REFERENCES "ubicaciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bodegas" ADD CONSTRAINT "bodegas_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "familias_producto" ADD CONSTRAINT "familias_producto_padre_id_fkey" FOREIGN KEY ("padre_id") REFERENCES "familias_producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "familias_producto" ADD CONSTRAINT "familias_producto_cuenta_id_fkey" FOREIGN KEY ("cuenta_id") REFERENCES "cuentas_contables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos" ADD CONSTRAINT "productos_familia_id_fkey" FOREIGN KEY ("familia_id") REFERENCES "familias_producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos_codigos_barra" ADD CONSTRAINT "productos_codigos_barra_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "productos_codigos_barra" ADD CONSTRAINT "productos_codigos_barra_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_bodega" ADD CONSTRAINT "stock_bodega_bodega_id_fkey" FOREIGN KEY ("bodega_id") REFERENCES "bodegas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_bodega" ADD CONSTRAINT "stock_bodega_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega" ADD CONSTRAINT "movimientos_bodega_bodega_id_fkey" FOREIGN KEY ("bodega_id") REFERENCES "bodegas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega" ADD CONSTRAINT "movimientos_bodega_bodega_destino_id_fkey" FOREIGN KEY ("bodega_destino_id") REFERENCES "bodegas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega" ADD CONSTRAINT "movimientos_bodega_centro_costo_destino_id_fkey" FOREIGN KEY ("centro_costo_destino_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega" ADD CONSTRAINT "movimientos_bodega_documento_id_fkey" FOREIGN KEY ("documento_id") REFERENCES "documentos_adquisicion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega" ADD CONSTRAINT "movimientos_bodega_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega" ADD CONSTRAINT "movimientos_bodega_solicitud_id_fkey" FOREIGN KEY ("solicitud_id") REFERENCES "solicitudes_producto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega_detalle" ADD CONSTRAINT "movimientos_bodega_detalle_movimiento_id_fkey" FOREIGN KEY ("movimiento_id") REFERENCES "movimientos_bodega"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_bodega_detalle" ADD CONSTRAINT "movimientos_bodega_detalle_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kardex" ADD CONSTRAINT "kardex_bodega_id_fkey" FOREIGN KEY ("bodega_id") REFERENCES "bodegas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kardex" ADD CONSTRAINT "kardex_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kardex" ADD CONSTRAINT "kardex_movimiento_id_fkey" FOREIGN KEY ("movimiento_id") REFERENCES "movimientos_bodega"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_producto" ADD CONSTRAINT "solicitudes_producto_centro_costo_id_fkey" FOREIGN KEY ("centro_costo_id") REFERENCES "centros_costo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_producto" ADD CONSTRAINT "solicitudes_producto_bodega_id_fkey" FOREIGN KEY ("bodega_id") REFERENCES "bodegas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_producto_detalle" ADD CONSTRAINT "solicitudes_producto_detalle_solicitud_id_fkey" FOREIGN KEY ("solicitud_id") REFERENCES "solicitudes_producto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes_producto_detalle" ADD CONSTRAINT "solicitudes_producto_detalle_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "productos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_centro_origen_id_fkey" FOREIGN KEY ("centro_origen_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_centro_destino_id_fkey" FOREIGN KEY ("centro_destino_id") REFERENCES "centros_costo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consultas_mensajes" ADD CONSTRAINT "consultas_mensajes_consulta_id_fkey" FOREIGN KEY ("consulta_id") REFERENCES "consultas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestamos" ADD CONSTRAINT "prestamos_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prestamos" ADD CONSTRAINT "prestamos_responsable_id_fkey" FOREIGN KEY ("responsable_id") REFERENCES "responsables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garantias" ADD CONSTRAINT "garantias_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "garantias" ADD CONSTRAINT "garantias_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mantenciones" ADD CONSTRAINT "mantenciones_activo_id_fkey" FOREIGN KEY ("activo_id") REFERENCES "activos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mantenciones" ADD CONSTRAINT "mantenciones_proveedor_id_fkey" FOREIGN KEY ("proveedor_id") REFERENCES "proveedores"("id") ON DELETE SET NULL ON UPDATE CASCADE;
