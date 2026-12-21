#!/usr/bin/env bash
set -euo pipefail
umask 077
case "${1:-}" in
  production) flags=(--remote --config wrangler.jsonc) ;;
  local) flags=(--local --config "${LOCAL_CONFIG:-wrangler.example.jsonc}") ;;
  *) echo 'Укажите local или production' >&2; exit 2 ;;
esac
: "${BACKUP_DIR:?Укажите закрытую папку для копий}" "${GPG_RECIPIENT:?Укажите отпечаток ключа}"
mkdir -p "$BACKUP_DIR"
work=$(mktemp -d)
trap 'rm -f -- "$work/forma.sql" "$work/copy.gpg"; rmdir "$work"' EXIT
pnpm exec wrangler d1 export forma "${flags[@]}" --output "$work/forma.sql"
node scripts/check-dump.mjs "$work/forma.sql"
gpg --batch --encrypt --recipient "$GPG_RECIPIENT" --output "$work/copy.gpg" "$work/forma.sql"
name="forma-$1-$(date -u +%Y%m%dT%H%M%SZ).sql.gpg"
install -m 600 "$work/copy.gpg" "$BACKUP_DIR/$name"
if [[ -n "${PRIVATE_REMOTE:-}" ]];then
  rclone copyto "$BACKUP_DIR/$name" "$PRIVATE_REMOTE/$name"
fi
