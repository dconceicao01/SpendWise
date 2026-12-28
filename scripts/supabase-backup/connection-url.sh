#!/usr/bin/env bash
# Prints the session pooler URL for SUPABASE_PROJECT_REF in SUPABASE_REGION, using SUPABASE_DB_PASSWORD.
# Supabase places projects on one of several pooler hosts per region, so each is tried in turn.
set -euo pipefail

: "${SUPABASE_PROJECT_REF:?}" "${SUPABASE_REGION:?}" "${SUPABASE_DB_PASSWORD:?}"

for pool in aws-1 aws-0; do
  host="$pool-$SUPABASE_REGION.pooler.supabase.com"
  if PGPASSWORD="$SUPABASE_DB_PASSWORD" PGCONNECT_TIMEOUT=15 PGSSLMODE=require \
    psql --no-psqlrc --quiet --tuples-only --host "$host" --port 5432 \
    --username "postgres.$SUPABASE_PROJECT_REF" --dbname postgres --command "select 1" \
    > /dev/null 2>&1; then
    encoded="$(node -p 'encodeURIComponent(process.env.SUPABASE_DB_PASSWORD)')"
    printf 'postgresql://postgres.%s:%s@%s:5432/postgres?sslmode=require\n' \
      "$SUPABASE_PROJECT_REF" "$encoded" "$host"
    exit 0
  fi
done
echo "::error::Could not connect to the database. Check SPENDWISE_SUPABASE_DB_PASSWORD and that the Supabase project is not paused." >&2
exit 1
