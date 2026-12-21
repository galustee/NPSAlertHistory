import { categoryStyle } from '@/lib/categories'

const SHORT: Record<string, string> = { closure: 'Closure', danger: 'Danger', caution: 'Caution', info: 'Information' }

/** NPS alert category as a solid sign-colour tag. */
export default function CategoryBadge({ category, className = '' }: { category: string | null; className?: string }) {
  const style = categoryStyle(category)
  return (
    <span
      className={`inline-block whitespace-nowrap px-1.5 py-px text-xs font-bold ${className}`}
      style={{ background: `var(--cat-${style.key})`, color: `var(--cat-${style.key}-ink)` }}
    >
      {SHORT[style.key] ?? style.label}
    </span>
  )
}

/** The coloured bar across the top of a sign panel: category on the left, optional facts on the right. */
export function Overbar({ category, children }: { category: string | null; children?: React.ReactNode }) {
  const style = categoryStyle(category)
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-1.5 text-sm"
      style={{ background: `var(--cat-${style.key})`, color: `var(--cat-${style.key}-ink)` }}
    >
      <span className="font-bold">{SHORT[style.key] ?? style.label}</span>
      {children && <span className="tabular">{children}</span>}
    </div>
  )
}
