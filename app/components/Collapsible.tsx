'use client'

import { useId, useState } from 'react'

/** Content that is always shown from the `sm` breakpoint up, and behind a toggle on phones. */
export default function Collapsible({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false)
  const id = useId()
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="mb-2 min-h-11 border border-rule-strong px-3 font-semibold sm:hidden"
      >
        {open ? '▾' : '▸'} {label}
      </button>
      <div id={id} className={open ? 'block' : 'hidden sm:block'}>
        {children}
      </div>
    </div>
  )
}
