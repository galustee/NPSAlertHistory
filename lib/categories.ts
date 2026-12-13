// The four NPS alert categories, each with a colour token and a short glyph so
// that colour is never the only signal.

export type CategoryKey = 'closure' | 'danger' | 'caution' | 'info' | 'other'

export interface CategoryStyle {
  key: CategoryKey
  label: string
  glyph: string
}

const STYLES: Record<CategoryKey, CategoryStyle> = {
  closure: { key: 'closure', label: 'Park Closure', glyph: '■' },
  danger: { key: 'danger', label: 'Danger', glyph: '▲' },
  caution: { key: 'caution', label: 'Caution', glyph: '◆' },
  info: { key: 'info', label: 'Information', glyph: '●' },
  other: { key: 'other', label: 'Other', glyph: '○' },
}

export const CATEGORY_ORDER: CategoryKey[] = ['closure', 'danger', 'caution', 'info']

export function categoryKey(category: string | null | undefined): CategoryKey {
  const c = (category ?? '').trim().toLowerCase()
  if (c === 'park closure' || c === 'closure') return 'closure'
  if (c === 'danger') return 'danger'
  if (c === 'caution' || c === 'warning') return 'caution'
  if (c === 'information' || c === 'info') return 'info'
  return 'other'
}

export function categoryStyle(category: string | null | undefined): CategoryStyle {
  const key = categoryKey(category)
  if (key === 'other' && category) return { ...STYLES.other, label: category }
  return STYLES[key]
}
