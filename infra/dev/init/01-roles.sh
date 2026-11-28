#!/bin/sh
# Roda uma vez, na criação do volume. Cria os bancos fixos e as identidades separadas:
#   panduno_center   dono do banco do Center
#   panduno_identity dono do banco de identidade do produto
#   panduno_prov     provisionamento: cria bancos e roles de loja; não é superusuário
# Os bancos de cada loja nascem depois, pelo worker.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE panduno_center LOGIN PASSWORD '${CENTER_DB_PASSWORD}';
CREATE ROLE panduno_identity LOGIN PASSWORD '${IDENTITY_DB_PASSWORD}';
CREATE ROLE panduno_prov LOGIN CREATEDB CREATEROLE PASSWORD '${PROV_DB_PASSWORD}';
CREATE DATABASE panduno OWNER panduno_center;
CREATE DATABASE panduno_identity OWNER panduno_identity;
REVOKE CONNECT ON DATABASE panduno FROM PUBLIC;
REVOKE CONNECT ON DATABASE panduno_identity FROM PUBLIC;
-- O banco de manutenção também: senão qualquer role de loja entraria por ele. Só o provisionamento precisa.
REVOKE CONNECT ON DATABASE postgres FROM PUBLIC;
REVOKE CONNECT ON DATABASE template1 FROM PUBLIC;
GRANT CONNECT ON DATABASE postgres TO panduno_prov;
SQL
