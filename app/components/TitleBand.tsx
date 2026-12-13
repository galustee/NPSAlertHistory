import Link from 'next/link'

const NAV = [
  { href: '/', label: 'Parks' },
  { href: '/feed', label: 'Changes' },
]

/**
 * The black band at the top of every page: the site name and navigation,
 * then the page name set large.
 */
export default function TitleBand({
  title,
  kicker,
  children,
}: {
  title: string
  kicker?: React.ReactNode
  children?: React.ReactNode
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
          {kicker && <p className="mb-2 text-sm font-medium uppercase tracking-[0.12em] text-band-ink/70">{kicker}</p>}
          <h1 className="text-4xl font-bold leading-[1.05] tracking-tight sm:text-6xl">{title}</h1>
          {children && <div className="mt-4 max-w-3xl text-base text-band-ink/85 sm:text-lg">{children}</div>}
        </div>
      </div>
    </header>
  )
}
