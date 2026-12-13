import Link from 'next/link'

const NAV = [
  { href: '/parks', label: 'Parks' },
  { href: '/changes', label: 'Changes' },
  { href: '/insights', label: 'Insights' },
  { href: '/search', label: 'Search' },
]

/**
 * The black band at the top of every page: the site name and navigation,
 * then the page name set large.
 */
export default function TitleBand({
  title,
  kicker,
  children,
  size = 'lg',
}: {
  title: string
  kicker?: React.ReactNode
  children?: React.ReactNode
  /** 'md' for long titles such as alert headlines. */
  size?: 'lg' | 'md'
}) {
  return (
    <header className="bg-band text-band-ink">
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <nav aria-label="Main" className="flex items-center justify-between border-b border-white/20 py-3 text-sm">
          <Link href="/" className="font-bold uppercase tracking-[0.2em] text-band-ink no-underline">
            Landlog
          </Link>
          <ul className="flex gap-5">
            {NAV.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="text-band-ink/85 no-underline hover:text-band-ink hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="pb-7 pt-8 sm:pb-9 sm:pt-12">
          {kicker && <div className="mb-2 text-sm font-medium uppercase tracking-[0.12em] text-band-ink/70">{kicker}</div>}
          <h1 className={`font-bold leading-[1.08] tracking-tight ${size === 'lg' ? 'text-4xl sm:text-6xl' : 'max-w-4xl text-3xl sm:text-5xl'}`}>
            {title}
          </h1>
          {children && <div className="mt-4 max-w-3xl text-base text-band-ink/85 sm:text-lg">{children}</div>}
        </div>
      </div>
    </header>
  )
}
