'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { ParkCategoryCounts, ParkSummary } from '@/lib/queries'
import { formatInstantDay } from '@/lib/time'

type SortKey = 'name' | 'active' | 'lastChange'
type SortDir = 'asc' | 'desc'

const SEGMENTS: { key: keyof ParkCategoryCounts; label: string; color: string }[] = [
  { key: 'closure', label: 'closure', color: 'var(--cat-closure)' },
  { key: 'danger', label: 'danger', color: 'var(--cat-danger)' },
  { key: 'caution', label: 'caution', color: 'var(--cat-caution)' },
  { key: 'info', label: 'info', color: 'var(--cat-info)' },
]

function parseStates(raw?: string): string[] {
  if (!raw) return []
  return raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
}

/**
 * Every park unit, filterable and sortable in the browser. The full list is
 * rendered on the server, so it is there for crawlers and readers without
 * JavaScript.
 */
export default function ParkDirectory({
  parks,
  statesByCode = {},
  initialQuery = '',
}: {
  parks: ParkSummary[]
  statesByCode?: Record<string, string>
  initialQuery?: string
}) {
  const [query, setQuery] = useState(initialQuery)
  const [group, setGroup] = useState('all')
  const [stateFilter, setStateFilter] = useState('all')
  const [withAlerts, setWithAlerts] = useState(false)
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [sortDir, setSortDir] = useState<SortDir>('asc')

  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of parks) counts.set(p.group, (counts.get(p.group) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [parks])

  const states = useMemo(() => {
    const counts = new Map<string, number>()
    for (const p of parks) {
      for (const st of parseStates(statesByCode[p.code])) {
        counts.set(st, (counts.get(st) ?? 0) + 1)
      }
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]))
  }, [parks, statesByCode])

  const hasStates = states.length > 0

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir(key === 'name' ? 'asc' : 'desc')
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const filtered = parks.filter((p) => {
      if (group !== 'all' && p.group !== group) return false
      if (stateFilter !== 'all' && !parseStates(statesByCode[p.code]).includes(stateFilter)) return false
      if (withAlerts && p.activeAlerts === 0) return false
      if (q) {
        const st = (statesByCode[p.code] ?? '').toLowerCase()
        if (!p.name.toLowerCase().includes(q) && p.code !== q && !st.includes(q)) return false
      }
      return true
    })

    const dir = sortDir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      if (sortKey === 'active') {
        const diff = (a.activeAlerts - b.activeAlerts) * dir
        return diff !== 0 ? diff : a.name.localeCompare(b.name)
      }
      if (sortKey === 'lastChange') {
        const ta = a.lastChangeAt ?? ''
        const tb = b.lastChangeAt ?? ''
        if (ta !== tb) {
          if (!ta) return 1
          if (!tb) return -1
          return ta.localeCompare(tb) * dir
        }
        return a.name.localeCompare(b.name)
      }
      return a.name.localeCompare(b.name) * dir
    })
  }, [parks, statesByCode, query, group, stateFilter, withAlerts, sortKey, sortDir])

  const hasActiveFilters = query.trim() !== '' || group !== 'all' || stateFilter !== 'all' || withAlerts

  const resetFilters = () => {
    setQuery('')
    setGroup('all')
    setStateFilter('all')
    setWithAlerts(false)
  }

  return (
    <section aria-labelledby="directory-heading">
      <h2 id="directory-heading" className="sr-only">
        Park units
      </h2>

      <div className="mb-6 border border-rule bg-surface p-4">
        <div className={`grid gap-3 ${hasStates ? 'sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.75fr]' : 'sm:grid-cols-[1.4fr_1fr]'}`}>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Search
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Park name, code, or state"
              className="field-control mt-1"
            />
          </label>
          <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
            Type
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="field-control field-select mt-1">
              <option value="all">All types ({parks.length})</option>
              {groups.map(([g, count]) => (
                <option key={g} value={g}>
                  {g} ({count})
                </option>
              ))}
            </select>
          </label>
          {hasStates && (
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              State
              <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} className="field-control field-select mt-1">
                <option value="all">All states</option>
                {states.map(([st, count]) => (
                  <option key={st} value={st}>
                    {st} ({count})
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-rule pt-3">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={withAlerts}
                onChange={(e) => setWithAlerts(e.target.checked)}
                className="h-4 w-4 accent-[var(--band)]"
              />
              Only parks with current alerts
            </label>
            {hasActiveFilters && (
              <button type="button" onClick={resetFilters} className="btn-secondary !min-h-0 px-2.5 py-1 text-xs">
                Reset filters
              </button>
            )}
          </div>
          <p className="text-sm text-ink-muted tabular" aria-live="polite">
            Showing {visible.length.toLocaleString('en-US')} of {parks.length.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      <div className="border border-rule bg-surface">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rule-strong bg-paper-raised/50 text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <SortHeader label="Park" column="name" active={sortKey} dir={sortDir} onToggle={toggleSort} className="py-2.5 pl-4 pr-3" />
              <th scope="col" className="hidden py-2.5 pr-4 font-semibold md:table-cell">
                Type
              </th>
              {hasStates && (
                <th scope="col" className="hidden py-2.5 pr-4 font-semibold lg:table-cell">
                  State
                </th>
              )}
              <SortHeader
                label="Posted now"
                column="active"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="py-2.5 pr-4"
              />
              <SortHeader
                label="Last change"
                column="lastChange"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="hidden py-2.5 pr-4 sm:table-cell"
              />
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => {
              const st = statesByCode[p.code]
              return (
                <tr key={p.code} className="border-b border-rule transition-colors last:border-b-0 hover:bg-paper-raised/45">
                  <td className="py-2.5 pl-4 pr-3">
                    <Link href={`/parks/${p.code}`} className="block font-medium no-underline hover:underline">
                      {p.name}
                    </Link>
                    <span className="mt-0.5 block text-xs text-ink-muted md:hidden">
                      {p.designation ?? p.group}
                      {st ? ` · ${st.replaceAll(',', ', ')}` : ''}
                    </span>
                  </td>
                  <td className="hidden py-2.5 pr-4 text-sm text-ink-muted md:table-cell">{p.designation ?? p.group}</td>
                  {hasStates && (
                    <td className="hidden py-2.5 pr-4 font-mono text-xs text-ink-muted lg:table-cell">
                      {st ? st.replaceAll(',', ', ') : '—'}
                    </td>
                  )}
                  <td className="py-2.5 pr-4 text-right tabular">
                    {p.activeAlerts > 0 ? (
                      <span className="inline-flex items-center justify-end gap-2">
                        {p.activeByCategory && <SeverityMicroBar counts={p.activeByCategory} total={p.activeAlerts} />}
                        <span className="min-w-[1.5ch] font-semibold">{p.activeAlerts}</span>
                      </span>
                    ) : (
                      <span className="text-ink-muted">0</span>
                    )}
                  </td>
                  <td className="hidden py-2.5 pr-4 text-right text-sm text-ink-muted tabular sm:table-cell">
                    {p.lastChangeAt ? formatInstantDay(p.lastChangeAt) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="py-10 text-center text-ink-muted">No parks match these filters.</p>}
      </div>
    </section>
  )
}

function SortHeader({
  label,
  column,
  active,
  dir,
  onToggle,
  align = 'left',
  className = '',
}: {
  label: string
  column: SortKey
  active: SortKey
  dir: SortDir
  onToggle: (key: SortKey) => void
  align?: 'left' | 'right'
  className?: string
}) {
  const isActive = active === column
  const ariaSort = isActive ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'
  return (
    <th scope="col" aria-sort={ariaSort} className={`${align === 'right' ? 'text-right' : 'text-left'} ${className}`}>
      <button
        type="button"
        onClick={() => onToggle(column)}
        className={`inline-flex cursor-pointer items-center gap-1 uppercase tracking-wide transition-colors hover:text-ink ${
          isActive ? 'text-ink' : 'text-ink-muted'
        }`}
      >
        <span>{label}</span>
        <span aria-hidden="true" className="text-[0.7rem]">
          {isActive ? (dir === 'asc' ? '↑' : '↓') : '↕'}
        </span>
      </button>
    </th>
  )
}

function SeverityMicroBar({ counts, total }: { counts: ParkCategoryCounts; total: number }) {
  const parts = SEGMENTS.filter((s) => counts[s.key] > 0)
  if (parts.length === 0) return null
  const summary = parts.map((s) => `${counts[s.key]} ${s.label}`).join(', ')
  return (
    <span
      className="hidden h-2 w-14 overflow-hidden bg-paper-raised sm:inline-flex"
      title={summary}
      aria-label={summary}
    >
      {parts.map((s) => (
        <span
          key={s.key}
          style={{ width: `${(counts[s.key] / total) * 100}%`, backgroundColor: s.color }}
          className="h-full"
        />
      ))}
    </span>
  )
}

