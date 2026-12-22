import type { ReactNode } from 'react'
import NavLinks from '@/app/components/NavLinks'

/**
 * The black band across the top of every page, laid out like the one on a park
 * brochure: the name of the place set large, and beside it a few short lines
 * on what this is.
 */
export default function TitleBand({
  title,
  lines = [],
  long = false,
}: {
  title: string
  /** One short fact per line. */
  lines?: ReactNode[]
  /** For alert headlines, which run to a sentence. */
  long?: boolean
}) {
  const size = long || title.length > 44 ? 'text-[1.75rem] sm:text-4xl' : title.length > 26 ? 'text-4xl sm:text-5xl' : 'text-5xl sm:text-6xl'
  return (
    <header className="bg-black text-white">
      <div className="mx-auto flex max-w-[100rem] flex-col gap-x-14 gap-y-4 px-5 pb-6 pt-4 sm:px-8 lg:flex-row-reverse lg:items-start lg:pb-7 lg:pt-6">
        <NavLinks />
        {lines.length > 0 && (
          <ul className="order-last text-[0.9375rem] font-bold leading-[1.35] lg:order-none lg:w-72 lg:shrink-0">
            {lines.map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        )}
        <h1 className={`flex-1 font-bold leading-[1.02] tracking-[-0.03em] ${size}`}>{title}</h1>
      </div>
    </header>
  )
}
