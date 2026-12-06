#!/bin/sh
set -eu
psql --username "$POSTGRES_USER" --dbname postgres --set=ON_ERROR_STOP=1 \
  --set=business_app_password="$BUSINESS_APP_PASSWORD" \
  --set=business_migrator_password="$BUSINESS_MIGRATOR_PASSWORD" \
  --set=evolution_db_password="$EVOLUTION_DB_PASSWORD" <<'SQL'
CREATE ROLE business_owner NOLOGIN;
CREATE ROLE business_migrator LOGIN PASSWORD :'business_migrator_password';
GRANT business_owner TO business_migrator;
CREATE ROLE business_app LOGIN PASSWORD :'business_app_password';
CREATE ROLE evolution_app LOGIN PASSWORD :'evolution_db_password';
CREATE DATABASE gestor_business OWNER business_owner;
CREATE DATABASE evolution OWNER evolution_app;
GRANT CONNECT ON DATABASE gestor_business TO business_app;
REVOKE CONNECT ON DATABASE gestor_business FROM PUBLIC;
SQL
psql --username "$POSTGRES_USER" --dbname gestor_business --set=ON_ERROR_STOP=1 <<'SQL'
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO business_app;
GRANT USAGE, CREATE ON SCHEMA public TO business_migrator;
SQL
