'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { ParkSummary } from '@/lib/queries'
import { formatInstantDay } from '@/lib/time'

/**
 * Every park unit, filterable in the browser. The full list is rendered on
 * the server, so it is there for crawlers and readers without JavaScript.
 */
export default function ParkDirectory({ parks, initialQuery = '' }: { parks: ParkSummary[]; initialQuery?: string }) {
  const [query, setQuery] = useState(initialQuery)
  const [group, setGroup] = useState('all')
  const [withAlerts, setWithAlerts] = useState(false)

  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of parks) counts.set(p.group, (counts.get(p.group) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [parks])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return parks.filter(
      (p) =>
        (group === 'all' || p.group === group) &&
        (!withAlerts || p.activeAlerts > 0) &&
        (!q || p.name.toLowerCase().includes(q) || p.code === q)
    )
  }, [parks, query, group, withAlerts])

  return (
    <section aria-labelledby="directory-heading">
      <div className="mb-2 flex justify-end">
        <h2 id="directory-heading" className="sr-only">
          Park units
        </h2>
        <p className="text-sm text-ink-muted tabular" aria-live="polite">
          Showing {visible.length} of {parks.length}
        </p>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <label className="block text-sm font-medium">
          Search
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Park name or code"
            className="mt-1 block w-full rounded-none border border-rule-strong bg-paper-raised px-3 py-2 text-base text-ink placeholder:text-ink-muted"
          />
        </label>
        <label className="block text-sm font-medium">
          Type
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className="mt-1 block w-full rounded-none border border-rule-strong bg-paper-raised px-3 py-2 text-base text-ink"
          >
            <option value="all">All types ({parks.length})</option>
            {groups.map(([g, count]) => (
              <option key={g} value={g}>
                {g} ({count})
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 py-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={withAlerts}
            onChange={(e) => setWithAlerts(e.target.checked)}
            className="h-4 w-4 accent-[var(--ink)]"
          />
          Only parks with current alerts
        </label>
      </div>

      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b-2 border-rule-strong text-xs uppercase tracking-wide text-ink-muted">
            <th scope="col" className="py-2 pr-4 font-semibold">
              Park
            </th>
            <th scope="col" className="hidden py-2 pr-4 font-semibold md:table-cell">
              Type
            </th>
            <th scope="col" className="py-2 pr-4 text-right font-semibold">
              Current alerts
            </th>
            <th scope="col" className="hidden py-2 text-right font-semibold sm:table-cell">
              Last change seen
            </th>
          </tr>
        </thead>
        <tbody>
          {visible.map((p) => (
            <tr key={p.code} className="border-b border-rule">
              <td className="py-2.5 pr-4">
                <Link href={`/parks/${p.code}`} className="font-medium no-underline hover:underline">
                  {p.name}
                </Link>
              </td>
              <td className="hidden py-2.5 pr-4 text-sm text-ink-muted md:table-cell">{p.designation ?? p.group}</td>
              <td className="py-2.5 pr-4 text-right tabular">{p.activeAlerts > 0 ? p.activeAlerts : <span className="text-ink-muted">0</span>}</td>
              <td className="hidden py-2.5 text-right text-sm text-ink-muted tabular sm:table-cell">
                {p.lastChangeAt ? formatInstantDay(p.lastChangeAt) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {visible.length === 0 && <p className="py-8 text-center text-ink-muted">No parks match these filters.</p>}
    </section>
  )
}
