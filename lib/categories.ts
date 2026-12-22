// The four NPS alert categories.

export type CategoryKey = 'closure' | 'danger' | 'caution' | 'info' | 'other'

export const CATEGORY_ORDER: CategoryKey[] = ['closure', 'danger', 'caution', 'info']

export function categoryKey(category: string | null | undefined): CategoryKey {
  const c = (category ?? '').trim().toLowerCase()
  if (c === 'park closure' || c === 'closure') return 'closure'
  if (c === 'danger') return 'danger'
  if (c === 'caution' || c === 'warning') return 'caution'
  if (c === 'information' || c === 'info') return 'info'
  return 'other'
}

const NAMES: Record<Exclude<CategoryKey, 'other'>, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Information',
}

/** NPS's category in one word, for running text. */
export function categoryName(category: string | null | undefined): string {
  const key = categoryKey(category)
  return key === 'other' ? category?.trim() || 'No category' : NAMES[key]
}
