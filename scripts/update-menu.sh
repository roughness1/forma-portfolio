#!/usr/bin/env bash
set -euo pipefail
case "${1:-}" in
  production) flags=(--remote --config wrangler.jsonc) ;;
  local) flags=(--local --config wrangler.example.jsonc --persist-to .local/cf-isolated) ;;
  *) echo 'Укажите local или production' >&2; exit 2 ;;
esac
node scripts/menu.mjs
node scripts/menu-sql.mjs
pnpm exec wrangler d1 execute forma "${flags[@]}" --file .local/menu.sql
