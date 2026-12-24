#!/usr/bin/env bash
# Backs up the running LOCAL SpendWise Supabase, then restores it into a new, empty local Supabase.
# Uses made-up data and a disposable key. Needs Docker, pnpm, psql and age.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
database="$here/../../Database"
local_url="postgresql://postgres:postgres@127.0.0.1:54322/postgres"
exclude="realtime,storage-api,imgproxy,postgrest,mailpit,postgres-meta,studio,edge-runtime,logflare,vector,supavisor"
scratch="$(mktemp -d)"
target="$scratch/restore-target"
mkdir -m 700 "$scratch/dump" "$target"

supabase() { (cd "$database" && pnpm exec supabase "$@"); }
cleanup() {
  supabase stop --no-backup --workdir "$target" > /dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT

psql "$local_url" --no-psqlrc --quiet --variable ON_ERROR_STOP=1 \
  --file "$here/sample-data.sql" > /dev/null

SUPABASE_DB_URL="$local_url" "$here/dump.sh" "$scratch/dump"
age-keygen -o "$scratch/key.txt" 2> /dev/null
AGE_RECIPIENT="$(age-keygen -y "$scratch/key.txt")" \
  "$here/package.sh" "$scratch/dump" "$scratch/backup.tar.gz.age"

# Both stacks use the same ports, so the source must stop first. Its data is only in the backup now.
supabase stop --no-backup --workdir . > /dev/null 2>&1
supabase init --workdir "$target" < /dev/null > /dev/null 2>&1
if ! supabase start --workdir "$target" --exclude "$exclude" > "$scratch/start.log" 2>&1; then
  echo "::error::The empty restore target failed to start."
  exit 1
fi

RESTORE_DB_URL="$local_url" node "$here/restore.mjs" "$scratch/backup.tar.gz.age" \
  --identity "$scratch/key.txt"

key="$(supabase status --workdir "$target" --output env 2> /dev/null \
  | sed -n 's/^PUBLISHABLE_KEY="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p')"
status="$(curl --silent --output /dev/null --write-out '%{http_code}' \
  --header "apikey: $key" --header 'Content-Type: application/json' \
  --data '{"email":"restore-1@example.com","password":"Synthetic-Restore-1"}' \
  'http://127.0.0.1:54321/auth/v1/token?grant_type=password')"
if [[ "$status" != "200" ]]; then
  echo "::error::A restored account could not sign in (HTTP $status)."
  exit 1
fi
echo "A restored account signed in."
