'use client'

import Link from '@/app/components/Link'
import { useMemo, useState } from 'react'
import type { ParkCategoryCounts, ParkSummary } from '@/lib/queries'
import { formatInstantDay } from '@/lib/time'

type SortKey = 'name' | 'active' | 'recorded' | 'severe' | 'lastChange'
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
  const [sortKey, setSortKey] = useState<SortKey>('recorded')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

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
        return diff !== 0 ? diff : b.recordedAlerts - a.recordedAlerts || a.name.localeCompare(b.name)
      }
      if (sortKey === 'recorded') {
        const diff = (a.recordedAlerts - b.recordedAlerts) * dir
        return diff !== 0 ? diff : b.activeAlerts - a.activeAlerts || a.name.localeCompare(b.name)
      }
      if (sortKey === 'severe') {
        const diff = (a.severeAlerts - b.severeAlerts) * dir
        return diff !== 0 ? diff : b.recordedAlerts - a.recordedAlerts || a.name.localeCompare(b.name)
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

      <div className="mb-6 border-b border-rule pb-4">
        <div className={`grid gap-3 ${hasStates ? 'sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_0.75fr]' : 'sm:grid-cols-[1.4fr_1fr]'}`}>
          <label className="block font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
            Search
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Park name, code, or state"
              className="field-control mt-1 font-sans normal-case tracking-normal"
            />
          </label>
          <label className="block font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
            Type
            <select value={group} onChange={(e) => setGroup(e.target.value)} className="field-control field-select mt-1 font-sans normal-case tracking-normal">
              <option value="all">All types ({parks.length})</option>
              {groups.map(([g, count]) => (
                <option key={g} value={g}>
                  {g} ({count})
                </option>
              ))}
            </select>
          </label>
          {hasStates && (
            <label className="block font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
              State
              <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} className="field-control field-select mt-1 font-sans normal-case tracking-normal">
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

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={withAlerts}
                onChange={(e) => setWithAlerts(e.target.checked)}
                className="h-4 w-4 accent-[var(--band)]"
              />
              Active alerts only
            </label>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="cursor-pointer font-mono text-xs text-ink-muted underline decoration-rule underline-offset-2 hover:text-ink"
              >
                Reset
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[0.7rem] text-ink-muted">
            <span className="hidden items-center gap-3 sm:inline-flex">
              {SEGMENTS.map((s) => (
                <span key={s.key} className="inline-flex items-center gap-1 capitalize">
                  <span className="h-2 w-2 rounded-full" style={{ background: s.color }} aria-hidden="true" />
                  {s.label}
                </span>
              ))}
            </span>
            <p className="tabular" aria-live="polite">
              {visible.length.toLocaleString('en-US')} of {parks.length.toLocaleString('en-US')} units
            </p>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rule-strong font-mono text-[0.7rem] font-medium uppercase tracking-wide text-ink-muted">
              <SortHeader label="Park" column="name" active={sortKey} dir={sortDir} onToggle={toggleSort} className="py-2.5 pr-3" />
              {hasStates && (
                <th scope="col" className="hidden py-2.5 pr-4 font-medium lg:table-cell">
                  State
                </th>
              )}
              <SortHeader
                label="Active"
                column="active"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="py-2.5 pr-4"
              />
              <SortHeader
                label="Archived"
                column="recorded"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="py-2.5 pr-4"
              />
              <SortHeader
                label="Closure / Danger"
                column="severe"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="hidden py-2.5 pr-4 md:table-cell"
              />
              <SortHeader
                label="Latest alert"
                column="lastChange"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="hidden py-2.5 sm:table-cell"
              />
            </tr>
          </thead>
          <tbody>
            {visible.map((p) => {
              const st = statesByCode[p.code]
              const severePct = p.recordedAlerts > 0 ? Math.round((p.severeAlerts / p.recordedAlerts) * 100) : 0
              return (
                <tr key={p.code} className="border-b border-rule transition-colors hover:bg-paper-raised/45">
                  <td className="py-2.5 pr-3">
                    <Link href={`/parks/${p.code}`} className="block font-medium no-underline hover:underline">
                      {p.name}
                    </Link>
                    <span className="mt-0.5 block text-xs text-ink-muted">
                      {p.designation ?? p.group}
                      {st ? <span className="lg:hidden"> · {st.replaceAll(',', ', ')}</span> : null}
                    </span>
                  </td>
                  {hasStates && (
                    <td className="hidden py-2.5 pr-4 font-mono text-xs text-ink-muted lg:table-cell">
                      {st ? st.replaceAll(',', ', ') : '—'}
                    </td>
                  )}
                  <td className="py-2.5 pr-4 text-right font-mono text-xs tabular">
                    {p.activeAlerts > 0 ? (
                      <span className="inline-flex items-center justify-end gap-2">
                        {p.activeByCategory && <SeverityMicroBar counts={p.activeByCategory} total={p.activeAlerts} />}
                        <span className="min-w-[1.5ch] font-semibold text-ink">{p.activeAlerts}</span>
                      </span>
                    ) : (
                      <span className="text-ink-muted">0</span>
                    )}
                  </td>
                  <td className="py-2.5 pr-4 text-right font-mono text-xs tabular">
                    {p.recordedAlerts > 0 ? (
                      <span className="font-medium text-ink">{p.recordedAlerts.toLocaleString('en-US')}</span>
                    ) : (
                      <span className="text-ink-muted">0</span>
                    )}
                  </td>
                  <td className="hidden py-2.5 pr-4 text-right font-mono text-xs text-ink-muted tabular md:table-cell">
                    {p.severeAlerts > 0 ? (
                      <span>
                        <span className="font-medium text-ink">{p.severeAlerts}</span> ({severePct}%)
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="hidden py-2.5 text-right font-mono text-xs text-ink-muted tabular sm:table-cell">
                    {p.lastChangeAt ? formatInstantDay(p.lastChangeAt) : '—'}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="py-10 text-center text-sm text-ink-muted">No parks match these filters.</p>}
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

