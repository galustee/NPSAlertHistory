import type { ReactNode } from 'react'

/** A part of a page, opened by a heavy black rule. */
export default function Section({
  id,
  title,
  note,
  aside,
  children,
}: {
  id: string
  title: string
  /** One or two sentences needed to read what follows. */
  note?: ReactNode
  aside?: ReactNode
  children?: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="mb-12 border-t-[6px] border-black pt-3">
      <div className="mb-6">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-3">
          <h2 id={id} className="text-3xl font-bold leading-[1.05] tracking-[-0.03em] sm:text-4xl">
            {title}
          </h2>
          {aside}
        </div>
        {note && <p className="mt-2 max-w-[44rem]">{note}</p>}
      </div>
      {children}
    </section>
  )
}
