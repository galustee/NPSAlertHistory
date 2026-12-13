import { createHash } from 'node:crypto'

export interface AlertContent {
  title: string | null | undefined
  description: string | null | undefined
  category: string | null | undefined
  url: string | null | undefined
}

/** Normalize text so cosmetic whitespace differences do not count as edits. */
export function normalizeText(value: string | null | undefined): string {
  return (value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .trim()
}

/**
 * Content hash of an alert's wording. The NPS date is deliberately excluded:
 * NPS re-indexes alerts without changing them, and that is not an edit.
 */
export function contentHash(a: AlertContent): string {
  const parts = [a.title, a.description, a.category, a.url].map(normalizeText)
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex')
}

/** NPS `lastIndexedDate` is date-only in practice; keep just YYYY-MM-DD. */
export function npsDate(value: string | null | undefined): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(value ?? '')
  return m ? m[1] : null
}
