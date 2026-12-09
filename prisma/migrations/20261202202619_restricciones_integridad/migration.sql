-- Restricciones de integridad adicionales (CHECK) no expresables en Prisma.
ALTER TABLE "clasificaciones" ADD CONSTRAINT "chk_clasif_nivel" CHECK ("nivel" BETWEEN 1 AND 4);
ALTER TABLE "clasificaciones" ADD CONSTRAINT "chk_clasif_padre" CHECK (("nivel" = 1 AND "padre_id" IS NULL) OR ("nivel" > 1 AND "padre_id" IS NOT NULL));
ALTER TABLE "clasificaciones" ADD CONSTRAINT "chk_clasif_vida" CHECK ("vida_util_meses" IS NULL OR "vida_util_meses" > 0);

ALTER TABLE "activos" ADD CONSTRAINT "chk_activo_valores" CHECK ("valor_adquisicion" >= 0 AND "valor_actualizado" >= 0 AND "valor_residual" >= 0 AND "depreciacion_acumulada" >= 0);
ALTER TABLE "activos" ADD CONSTRAINT "chk_activo_vida" CHECK ("vida_util_meses" > 0);
ALTER TABLE "activos" ADD CONSTRAINT "chk_activo_dep_tope" CHECK ("depreciacion_acumulada" <= "valor_actualizado");
ALTER TABLE "activos" ADD CONSTRAINT "chk_activo_baja" CHECK ("situacion" <> 'DADO_DE_BAJA' OR "fecha_baja" IS NOT NULL);

ALTER TABLE "factores_correccion" ADD CONSTRAINT "chk_factor_mes" CHECK ("mes_origen" BETWEEN 0 AND 12);
ALTER TABLE "factores_correccion" ADD CONSTRAINT "chk_factor_anio" CHECK ("anio" BETWEEN 1990 AND 2200);
ALTER TABLE "procesos_contables" ADD CONSTRAINT "chk_proceso_mes" CHECK ("mes" BETWEEN 1 AND 12);
ALTER TABLE "asientos_contables" ADD CONSTRAINT "chk_asiento_mes" CHECK ("mes" BETWEEN 1 AND 12);
ALTER TABLE "asientos_lineas" ADD CONSTRAINT "chk_linea_monto" CHECK ("debe" >= 0 AND "haber" >= 0 AND ("debe" > 0 OR "haber" > 0) AND NOT ("debe" > 0 AND "haber" > 0));
ALTER TABLE "cierres_mensuales" ADD CONSTRAINT "chk_cierre_mes" CHECK ("mes" BETWEEN 1 AND 12);

ALTER TABLE "stock_bodega" ADD CONSTRAINT "chk_stock_no_negativo" CHECK ("cantidad" >= 0);
ALTER TABLE "movimientos_bodega_detalle" ADD CONSTRAINT "chk_mov_det_cantidad" CHECK ("cantidad" > 0 AND "costo_unitario" >= 0);
ALTER TABLE "productos" ADD CONSTRAINT "chk_producto_stock_min" CHECK ("stock_minimo" >= 0);
ALTER TABLE "solicitudes_producto_detalle" ADD CONSTRAINT "chk_sol_det_cantidad" CHECK ("cantidad_solicitada" > 0 AND "cantidad_entregada" >= 0);
ALTER TABLE "documentos_lineas" ADD CONSTRAINT "chk_doc_linea" CHECK ("cantidad" > 0);

ALTER TABLE "prestamos" ADD CONSTRAINT "chk_prestamo_fechas" CHECK ("fecha_devolucion_prevista" >= "fecha_retiro");
ALTER TABLE "garantias" ADD CONSTRAINT "chk_garantia_fechas" CHECK ("fecha_vencimiento" >= "fecha_inicio");
ALTER TABLE "mantenciones" ADD CONSTRAINT "chk_mantencion_costo" CHECK ("costo" >= 0);

-- La auditoría es de sólo inserción: se impide modificar o borrar registros.
CREATE OR REPLACE FUNCTION operix_auditoria_inmutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'La tabla de auditoría es de sólo inserción';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER trg_auditoria_inmutable BEFORE UPDATE OR DELETE ON "auditoria"
  FOR EACH ROW EXECUTE FUNCTION operix_auditoria_inmutable();

-- Historial patrimonial inmutable.
CREATE TRIGGER trg_movimientos_activo_inmutable BEFORE UPDATE OR DELETE ON "movimientos_activo"
  FOR EACH ROW EXECUTE FUNCTION operix_auditoria_inmutable();

-- Búsqueda de texto en bienes.
CREATE INDEX "idx_activos_busqueda" ON "activos" USING gin (to_tsvector('spanish', coalesce("codigo",'') || ' ' || coalesce("descripcion",'') || ' ' || coalesce("marca",'') || ' ' || coalesce("modelo",'') || ' ' || coalesce("serie",'')));
