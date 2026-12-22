'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import CauseLegend from '@/app/components/CauseLegend'
import { STACK } from '@/lib/year'

/** Grey first, so a coloured tick is never hidden behind one. */
const PAINT_ORDER = STACK.map((_, k) => k).reverse()

type SortKey = 'name' | 'now' | 'total'

export interface DirectoryPark {
  code: string
  name: string
  /** "Virginia, North Carolina" */
  states: string | null
  stateCodes: string[]
  now: number
  total: number
  /** One tick per alert as an SVG path, for each cause in STACK order. */
  ticks: string[]
}

export default function ParkDirectory({
  parks,
  states,
  months,
  days,
  initialQuery = '',
}: {
  parks: DirectoryPark[]
  /** State code and full name, for the menu. */
  states: [string, string][]
  /** First day of each month as an index into the year, with its label. */
  months: { i: number; label: string }[]
  days: number
  initialQuery?: string
}) {
  const [query, setQuery] = useState(initialQuery)
  const [state, setState] = useState('')
  const [sort, setSort] = useState<{ key: SortKey; down: boolean }>({ key: 'total', down: true })

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const sign = sort.down ? -1 : 1
    return parks
      .filter((p) => (!state || p.stateCodes.includes(state)) && (!q || p.name.toLowerCase().includes(q) || p.code === q))
      .sort((a, b) => (sort.key === 'name' ? sign * a.name.localeCompare(b.name) : sign * (a[sort.key] - b[sort.key]) || a.name.localeCompare(b.name)))
  }, [parks, query, state, sort])

  const sortBy = (key: SortKey) => setSort((s) => ({ key, down: s.key === key ? !s.down : key !== 'name' }))
  const header = (key: SortKey, label: string, className: string) => (
    <th scope="col" aria-sort={sort.key === key ? (sort.down ? 'descending' : 'ascending') : undefined} className={className}>
      <button type="button" onClick={() => sortBy(key)} className={`cursor-pointer font-bold ${sort.key === key ? 'underline decoration-2 underline-offset-4' : 'hover:underline'}`}>
        {label}
      </button>
    </th>
  )

  return (
    <>
      <div className="mb-8 flex flex-wrap items-end gap-x-5 gap-y-3">
        <label className="w-full text-sm font-bold sm:w-80">
          Name
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} className="field-control mt-1 font-normal" />
        </label>
        {states.length > 0 && (
          <label className="w-full text-sm font-bold sm:w-60">
            State
            <select value={state} onChange={(e) => setState(e.target.value)} className="field-control field-select mt-1 font-normal">
              <option value="">Any</option>
              {states.map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="pb-2 text-sm" aria-live="polite">
          {visible.length === parks.length ? `${parks.length} parks` : `${visible.length} of ${parks.length} parks`}
        </p>
        <CauseLegend className="hidden flex-wrap gap-x-5 gap-y-1 pb-2 md:flex lg:ml-auto" />
      </div>

      <table className="w-full table-fixed border-collapse text-left">
        <thead className="text-sm">
          <tr className="border-b border-black align-bottom">
            {header('name', 'Park', 'pb-2 pr-4 lg:w-[30rem]')}
            <th scope="col" className="relative hidden h-9 md:table-cell">
              <span className="sr-only">Alerts through the year</span>
              {months.map((m, n) => (
                <span
                  key={m.label + m.i}
                  aria-hidden="true"
                  className={`absolute bottom-2 text-xs font-normal ${n % 2 === 1 ? 'hidden lg:inline' : ''}`}
                  style={{ left: `${(m.i / days) * 100}%` }}
                >
                  {m.label}
                </span>
              ))}
            </th>
            {header('now', 'Up now', 'w-20 pb-2 text-right')}
            {header('total', 'Total', 'w-16 pb-2 text-right')}
          </tr>
        </thead>
        <tbody>
          {visible.map((p) => (
            <tr key={p.code} className="border-b border-rule hover:bg-paper-raised">
              <td className="py-1.5 pr-4 leading-snug">
                <Link href={`/parks/${p.code}`} className="font-bold no-underline hover:underline">
                  {p.name}
                </Link>{' '}
                {p.states && <span className="text-sm text-ink-muted">{p.states}</span>}
              </td>
              <td className="hidden md:table-cell">
                <svg viewBox={`0 0 ${days} 10`} preserveAspectRatio="none" className="block h-4 w-full" aria-hidden="true">
                  {PAINT_ORDER.map(
                    (k) => p.ticks[k] && <path key={k} d={p.ticks[k]} fill="none" strokeWidth={1.4} style={{ stroke: `var(--cause-${STACK[k]})` }} />
                  )}
                </svg>
              </td>
              <td className="py-1.5 text-right">{p.now || ''}</td>
              <td className="py-1.5 text-right">{p.total || ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {visible.length === 0 && <p className="py-6">No park matches.</p>}
    </>
  )
}
