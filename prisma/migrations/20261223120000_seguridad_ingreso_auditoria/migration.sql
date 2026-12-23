-- Límite de intentos de ingreso. Sólo agrega una tabla y refuerza controles; no modifica ni borra datos.
CREATE TABLE "limites_ingreso" (
    "clave" VARCHAR(160) NOT NULL,
    "cuenta" INTEGER NOT NULL,
    "maximo" INTEGER NOT NULL,
    "vence" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "limites_ingreso_pkey" PRIMARY KEY ("clave")
);
CREATE INDEX "limites_ingreso_vence_idx" ON "limites_ingreso"("vence");

-- Los disparadores por fila no cubren TRUNCATE: se agrega uno por sentencia.
CREATE TRIGGER trg_auditoria_sin_truncate BEFORE TRUNCATE ON "auditoria"
  FOR EACH STATEMENT EXECUTE FUNCTION operix_auditoria_inmutable();
CREATE TRIGGER trg_movimientos_activo_sin_truncate BEFORE TRUNCATE ON "movimientos_activo"
  FOR EACH STATEMENT EXECUTE FUNCTION operix_auditoria_inmutable();

-- ALWAYS: siguen activos aunque la sesión cambie session_replication_role.
ALTER TABLE "auditoria" ENABLE ALWAYS TRIGGER trg_auditoria_inmutable;
ALTER TABLE "auditoria" ENABLE ALWAYS TRIGGER trg_auditoria_sin_truncate;
ALTER TABLE "movimientos_activo" ENABLE ALWAYS TRIGGER trg_movimientos_activo_inmutable;
ALTER TABLE "movimientos_activo" ENABLE ALWAYS TRIGGER trg_movimientos_activo_sin_truncate;

ALTER FUNCTION operix_auditoria_inmutable() SET search_path = pg_catalog;
REVOKE ALL ON FUNCTION operix_auditoria_inmutable() FROM PUBLIC;
