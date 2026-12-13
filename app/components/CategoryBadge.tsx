import { categoryStyle } from '@/lib/categories'

export default function CategoryBadge({ category, className = '' }: { category: string | null; className?: string }) {
  const style = categoryStyle(category)
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-sm px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide ${className}`}
      style={{ color: `var(--cat-${style.key})`, background: `var(--cat-${style.key}-bg)` }}
    >
      <span aria-hidden="true" className="text-[0.7em] leading-none">
        {style.glyph}
      </span>
      {style.label}
    </span>
  )
}
