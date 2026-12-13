// Which data model the app reads and writes. Flip DATA_MODEL=era2 in Vercel at
// cutover, after supabase/migrations/20261214000000_era2_schema.sql is applied
// and the backfill has run. Until then everything uses the original table.
export const ERA2 = process.env.DATA_MODEL === 'era2'

/** Table (or view) with the legacy per-version row shape. */
export const ALERT_ROWS = ERA2 ? 'alerts_compat' : 'alerts'
