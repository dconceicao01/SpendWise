#!/usr/bin/env bash
# Adds the manifest and checksums to the dumps in $1 and encrypts them for AGE_RECIPIENT into $2.
set -euo pipefail

work_dir="${1:?Expected the dump directory}"
encrypted="${2:?Expected the encrypted output path}"
: "${AGE_RECIPIENT:?AGE_RECIPIENT is required}"
repository="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"

supabase_version="$(cd "$repository/Database" && pnpm exec supabase --version 2>/dev/null | tail -n 1)"
printf '{"created_at":"%s","run_id":"%s","supabase_cli":"%s"}\n' \
  "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "${GITHUB_RUN_ID:-local}" "$supabase_version" > "$work_dir/manifest.json"

files=(roles.sql schema.sql data.sql cron.sql inventory.txt manifest.json)
cd "$work_dir"
sha256sum "${files[@]}" > SHA256SUMS
tar -czf - "${files[@]}" SHA256SUMS | age -r "$AGE_RECIPIENT" -o "$encrypted"
rm -f "${files[@]}" SHA256SUMS
