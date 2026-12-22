import { categoryStyle } from '@/lib/categories'

/** The coloured bar across the top of an alert, like the band on an NPS sign: category on the left, status on the right. */
export default function Overbar({ category, children }: { category: string | null; children?: React.ReactNode }) {
  const style = categoryStyle(category)
  return (
    <div
      className="flex flex-wrap items-baseline justify-between gap-x-4 px-5 py-2"
      style={{ background: `var(--cat-${style.key})`, color: `var(--cat-${style.key}-ink)` }}
    >
      <span className="font-semibold">{style.key === 'closure' ? 'Closure' : style.label}</span>
      {children && <span>{children}</span>}
    </div>
  )
}
