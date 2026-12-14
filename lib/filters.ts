// Filters for the change feed, held in the URL so every view can be linked.

import { categoryKey, CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import { parkCodeSchema } from '@/lib/validation'

export const CATEGORY_NAMES: Record<Exclude<CategoryKey, 'other'>, string> = {
  closure: 'Park Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
}

export interface ChangeFilters {
  category?: Exclude<CategoryKey, 'other'>
  /** Designation group, as from designationGroup(). */
  type?: string
  park?: string
  kind?: 'posted' | 'edited'
  /** Optional keyword substring matched against alert title or body. */
  q?: string
  /** Calendar day (YYYY-MM-DD), inclusive. */
  from?: string
  to?: string
  /** Cursor from a previous page: "<ISO instant>~<row id>". */
  before?: string
}

const DAY = /^\d{4}-\d{2}-\d{2}$/

type Raw = Record<string, string | string[] | undefined> | URLSearchParams

function get(raw: Raw, key: string): string | undefined {
  const v = raw instanceof URLSearchParams ? raw.get(key) : raw[key]
  const s = Array.isArray(v) ? v[0] : v
  return s?.trim() || undefined
}

export function parseChangeFilters(raw: Raw): ChangeFilters {
  const f: ChangeFilters = {}
  const cat = get(raw, 'category')
  if (cat) {
    const key = categoryKey(cat)
    if (key !== 'other' && CATEGORY_ORDER.includes(key)) f.category = key
  }
  const type = get(raw, 'type')
  if (type && type.length <= 60) f.type = type
  const park = get(raw, 'park')?.toLowerCase()
  if (park && parkCodeSchema.safeParse(park).success) f.park = park
  const kind = get(raw, 'kind')
  if (kind === 'posted' || kind === 'edited') f.kind = kind
  const q = get(raw, 'q')
  if (q) f.q = q.replace(/\s+/g, ' ').slice(0, 80)
  const from = get(raw, 'from')
  if (from && DAY.test(from)) f.from = from
  const to = get(raw, 'to')
  if (to && DAY.test(to)) f.to = to
  const before = get(raw, 'before')
  if (before && parseCursor(before)) f.before = before

  return f
}

/** Query string for a set of filters (cursor included only if given). */
export function filtersToQuery(f: ChangeFilters): string {
  const p = new URLSearchParams()
  if (f.category) p.set('category', f.category)
  if (f.type) p.set('type', f.type)
  if (f.park) p.set('park', f.park)
  if (f.kind) p.set('kind', f.kind)
  if (f.q) p.set('q', f.q)
  if (f.from) p.set('from', f.from)
  if (f.to) p.set('to', f.to)
  if (f.before) p.set('before', f.before)
  const s = p.toString()
  return s ? `?${s}` : ''
}

/** Stable cache key for a set of filters. */
export function filtersKey(f: ChangeFilters): string {
  return filtersToQuery(f) || '-'
}

/** Split a "<ISO instant>~<row id>" cursor; null when malformed. */
export function parseCursor(value: string): { at: string; id?: string } | null {
  const [at, id] = value.split('~')
  if (!at || Number.isNaN(Date.parse(at))) return null
  if (id !== undefined && !/^[A-Za-z0-9-]{1,64}$/.test(id)) return null
  return { at: new Date(at).toISOString(), id }
}

export function formatCursor(at: string, id: string): string {
  return `${new Date(at).toISOString()}~${id}`
}
