#!/usr/bin/env bash
# Full logical backup of the Supabase database, stored outside Supabase.
# Usage: DATABASE_URL='postgresql://postgres.<ref>:<password>@<host>:5432/postgres' ./scripts/backup-db.sh
# Use the "Session pooler" or direct connection string from
# Supabase > Project Settings > Database. Needs pg_dump 17+ (match the server major version).
set -euo pipefail
: "${DATABASE_URL:?set DATABASE_URL}"
mkdir -p backups
out="backups/landlog-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump "$DATABASE_URL" --format=custom --no-owner --no-privileges --file "$out"
pg_restore --list "$out" > /dev/null   # fails if the archive is unreadable
echo "Backup written to $out ($(du -h "$out" | cut -f1)). Copy it somewhere outside Supabase."
