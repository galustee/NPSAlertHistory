'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import type { ParkCategoryCounts, ParkSummary } from '@/lib/queries'
import { foldName, stateNames } from '@/lib/park-names'
import { formatShortDay } from '@/lib/time'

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
  const maxActive = Math.max(1, ...parks.map((p) => p.activeAlerts))

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir(key === 'name' ? 'asc' : 'desc')
    }
  }

  const visible = useMemo(() => {
    const q = foldName(query)
    const filtered = parks.filter((p) => {
      if (group !== 'all' && p.group !== group) return false
      if (stateFilter !== 'all' && !parseStates(statesByCode[p.code]).includes(stateFilter)) return false
      if (withAlerts && p.activeAlerts === 0) return false
      if (q) {
        const place = foldName(`${p.name} ${stateNames(statesByCode[p.code])}`)
        if (!place.includes(q) && p.code !== q) return false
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

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Park or state"
          aria-label="Park or state"
          className="field-control sm:!w-72"
        />
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Type of park" className="field-control field-select sm:!w-auto">
          <option value="all">Every type</option>
          {groups.map(([g, count]) => (
            <option key={g} value={g}>
              {g} ({count})
            </option>
          ))}
        </select>
        {hasStates && (
          <select value={stateFilter} onChange={(e) => setStateFilter(e.target.value)} aria-label="State" className="field-control field-select sm:!w-auto">
            <option value="all">Every state</option>
            {states.map(([st, count]) => (
              <option key={st} value={st}>
                {stateNames(st)} ({count})
              </option>
            ))}
          </select>
        )}
        <label className="flex cursor-pointer items-center gap-2">
          <input
            type="checkbox"
            checked={withAlerts}
            onChange={(e) => setWithAlerts(e.target.checked)}
            className="h-4 w-4 accent-[var(--band)]"
          />
          With alerts now
        </label>
        <p className="ml-auto text-sm text-ink-muted" aria-live="polite">
          {visible.length === parks.length ? `${parks.length} parks` : `${visible.length} of ${parks.length} parks`}
          {hasActiveFilters && (
            <button type="button" onClick={resetFilters} className="ml-3 cursor-pointer text-ink underline decoration-rule-strong underline-offset-4">
              Clear
            </button>
          )}
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rule-strong text-sm text-ink-muted">
              <SortHeader label="Park" column="name" active={sortKey} dir={sortDir} onToggle={toggleSort} className="py-2.5 pr-3" />
              {hasStates && (
                <th scope="col" className="hidden py-2.5 pr-4 font-medium lg:table-cell">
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
                label="Since Jan 2"
                column="recorded"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="hidden py-2.5 pr-4 sm:table-cell"
              />
              <SortHeader
                label="Closure or danger"
                column="severe"
                active={sortKey}
                dir={sortDir}
                onToggle={toggleSort}
                align="right"
                className="hidden py-2.5 pr-4 md:table-cell"
              />
              <SortHeader
                label="Newest"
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
              return (
                <tr key={p.code} className="border-b border-rule transition-colors hover:bg-paper-raised/45">
                  <td className="py-2 pr-4">
                    <Link href={`/parks/${p.code}`} className="font-medium no-underline hover:underline">
                      {p.name}
                    </Link>
                  </td>
                  {hasStates && (
                    <td className="hidden py-2 pr-4 text-sm text-ink-muted lg:table-cell">{st?.replaceAll(',', ', ')}</td>
                  )}
                  <td className="py-2 pr-4 text-right">
                    {p.activeAlerts > 0 && (
                      <span className="inline-flex items-center justify-end gap-3">
                        {p.activeByCategory && <CategoryBar counts={p.activeByCategory} max={maxActive} />}
                        <span className="min-w-[2ch] font-medium">{p.activeAlerts}</span>
                      </span>
                    )}
                  </td>
                  <td className="hidden py-2 pr-4 text-right sm:table-cell">{p.recordedAlerts > 0 && p.recordedAlerts}</td>
                  <td className="hidden py-2 pr-4 text-right text-ink-muted md:table-cell">{p.severeAlerts > 0 && p.severeAlerts}</td>
                  <td className="hidden whitespace-nowrap py-2 text-right text-ink-muted sm:table-cell">
                    {p.lastChangeAt && formatShortDay(p.lastChangeAt)}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {visible.length === 0 && <p className="py-10 text-ink-muted">No parks match.</p>}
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
        className={`inline-flex cursor-pointer items-center gap-1 whitespace-nowrap transition-colors hover:text-ink ${
          align === 'right' ? 'flex-row-reverse' : ''
        } ${isActive ? 'text-ink' : 'text-ink-muted'}`}
      >
        <span>{label}</span>
        <span aria-hidden="true" className="w-2.5 text-[0.625rem]">
          {isActive && (dir === 'asc' ? '▲' : '▼')}
        </span>
      </button>
    </th>
  )
}

/** What a park has posted now, coloured by category, on a scale shared by every row. */
function CategoryBar({ counts, max }: { counts: ParkCategoryCounts; max: number }) {
  const parts = SEGMENTS.filter((s) => counts[s.key] > 0)
  const summary = parts.map((s) => `${counts[s.key]} ${s.label}`).join(', ')
  return (
    <span className="hidden h-2.5 w-40 justify-end sm:inline-flex" title={summary} role="img" aria-label={summary}>
      {parts.map((s) => (
        <span key={s.key} style={{ width: `${(counts[s.key] / max) * 100}%`, backgroundColor: s.color }} />
      ))}
    </span>
  )
}
