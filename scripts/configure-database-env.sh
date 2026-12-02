#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

if [[ ! -f .env ]]; then
  printf 'Arquivo .env nao encontrado nesta instalacao da Comanda.\n' >&2
  exit 1
fi

IFS= read -r -s -p 'Senha do PostgreSQL para comanda_app: ' COMANDA_DB_PASSWORD < /dev/tty
printf '\n'
export COMANDA_DB_PASSWORD
trap 'unset COMANDA_DB_PASSWORD' EXIT

node scripts/configure-database-env.mjs
