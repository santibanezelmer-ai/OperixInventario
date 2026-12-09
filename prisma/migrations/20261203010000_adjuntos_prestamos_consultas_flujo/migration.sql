-- 3.3.6 Registro audiovisual en préstamos y 3.3.7 consultas dentro de los flujos de traslados y bajas.
-- Migración aditiva: sólo agrega columnas opcionales, índices y llaves foráneas.
ALTER TABLE "archivos" ADD COLUMN "prestamo_id" INTEGER;
ALTER TABLE "archivos" ADD CONSTRAINT "archivos_prestamo_id_fkey" FOREIGN KEY ("prestamo_id") REFERENCES "prestamos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "archivos_prestamo_id_idx" ON "archivos"("prestamo_id");

ALTER TABLE "consultas" ADD COLUMN "solicitud_mov_id" INTEGER;
ALTER TABLE "consultas" ADD CONSTRAINT "consultas_solicitud_mov_id_fkey" FOREIGN KEY ("solicitud_mov_id") REFERENCES "solicitudes_movimiento"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "consultas_solicitud_mov_id_idx" ON "consultas"("solicitud_mov_id");
