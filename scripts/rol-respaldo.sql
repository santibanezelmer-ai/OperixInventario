-- Usuario de base de datos para los respaldos programados (operix_respaldo): sólo puede leer.
-- Lo ejecuta el dueño de la base (el mismo usuario de las migraciones). No modifica datos.
-- No puede ingresar hasta que se le asigne una contraseña, en una sesión aparte:  ALTER ROLE operix_respaldo PASSWORD '...';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'operix_respaldo') THEN
    CREATE ROLE operix_respaldo LOGIN NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'operix_respaldo' AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolbypassrls OR rolreplication)) THEN
    RAISE EXCEPTION 'operix_respaldo tiene atributos de administración: revíselo antes de continuar';
  END IF;
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO operix_respaldo', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO operix_respaldo;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO operix_respaldo;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO operix_respaldo;
-- Las tablas que agreguen futuras migraciones también quedan incluidas.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO operix_respaldo;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON SEQUENCES TO operix_respaldo;
ALTER ROLE operix_respaldo SET default_transaction_read_only = on;
