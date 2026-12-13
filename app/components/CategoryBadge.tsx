import { categoryStyle } from '@/lib/categories'

/** NPS alert category: glyph plus the category name in its colour. */
export default function CategoryBadge({ category, className = '' }: { category: string | null; className?: string }) {
  const style = categoryStyle(category)
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap font-semibold ${className}`} style={{ color: `var(--cat-${style.key})` }}>
      <span aria-hidden="true" className="text-[0.75em] leading-none">
        {style.glyph}
      </span>
      {style.label}
    </span>
  )
}
