#!/usr/bin/env bash
# Dumps the database in SUPABASE_DB_URL into the existing private directory $1.
# Provider output is suppressed because it can contain connection details.
set -euo pipefail

work_dir="${1:?Expected an output directory}"
: "${SUPABASE_DB_URL:?SUPABASE_DB_URL is required}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$here/../../Database"

fail() {
  echo "::error::$1 failed; provider output was suppressed."
  exit 1
}

dump() {
  pnpm exec supabase db dump --remote="$SUPABASE_DB_URL" "$@" > /dev/null 2>&1
}

query() {
  psql "$SUPABASE_DB_URL" --no-psqlrc --quiet --tuples-only --no-align \
    --variable ON_ERROR_STOP=1 --file "$1" --output "$2" > /dev/null 2>&1
}

dump -f "$work_dir/roles.sql" --role-only || fail "Role dump"
# No --schema filter: Supabase owns auth and storage, and a dump that redefines them cannot be restored.
dump -f "$work_dir/schema.sql" || fail "Schema dump"
dump --schema auth,public,private -f "$work_dir/data.sql" --use-copy --data-only || fail "Data dump"
query "$here/cron-jobs.sql" "$work_dir/cron.sql" || fail "Scheduled job export"
query "$here/inventory.sql" "$work_dir/inventory.txt" || fail "Inventory export"

node "$here/verify-dump.mjs" "$work_dir/schema.sql" "$work_dir/data.sql"
if [[ ! -s "$work_dir/inventory.txt" ]]; then
  echo "::error::The database inventory is empty."
  exit 1
fi
