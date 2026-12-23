-- Usuario de base de datos con privilegios mínimos para la aplicación (operix_app).
-- Lo ejecuta el dueño de la base, después de "prisma migrate deploy" y cada vez que una migración agregue tablas.
-- Se puede repetir. No modifica datos. Las migraciones y el seed siguen usando el usuario dueño.
--
-- No fija contraseña a propósito: el usuario no puede ingresar hasta que se asigne una, en una sesión aparte
-- y sin dejarla en archivos:  ALTER ROLE operix_app PASSWORD '...';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'operix_app') THEN
    CREATE ROLE operix_app LOGIN NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'operix_app' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication)) THEN
    RAISE EXCEPTION 'operix_app tiene atributos de administración: revíselo antes de continuar';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member WHERE r.rolname = 'operix_app') THEN
    RAISE EXCEPTION 'operix_app pertenece a otro rol: revíselo antes de continuar';
  END IF;
  EXECUTE format('REVOKE CREATE, TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO operix_app', current_database());
END $$;

REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO operix_app;

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM operix_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO operix_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO operix_app;

-- Historiales: sólo se consultan y se agregan registros.
REVOKE UPDATE, DELETE ON auditoria, movimientos_activo, kardex, cierres_eventos, asientos_lineas, procesos_detalle FROM operix_app;
-- El control de migraciones no es asunto de la aplicación.
REVOKE ALL ON _prisma_migrations FROM operix_app;
