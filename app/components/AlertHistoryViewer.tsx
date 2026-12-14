'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AlertVersion } from '@/lib/alert-history'
import type { Lane } from '@/lib/version-lanes'
import CategoryBadge from '@/app/components/CategoryBadge'
import DiffText from '@/app/components/DiffText'
import Timestamp from '@/app/components/Timestamp'
import VersionStrip from '@/app/components/VersionStrip'
import { formatInstant, formatInstantDay } from '@/lib/time'
import { diffStats, wordDiff } from '@/lib/word-diff'

/**
 * Interactive version history for an alert:
 * - Auto-opens and scrolls to `#vN` on load, hash change, or VersionStrip tick click.
 * - Expand all / Collapse all controls for long version histories.
 * - Compare any two versions mode when an alert has 3+ versions.
 */
export default function AlertHistoryViewer({
  versions,
  lanes,
  start,
  end,
}: {
  versions: AlertVersion[]
  lanes: Lane[]
  start: string
  end: string
}) {
  const total = versions.length
  const [mode, setMode] = useState<'timeline' | 'compare'>('timeline')
  const [openSet, setOpenSet] = useState<Set<number>>(() => new Set([total]))
  const [activeVersion, setActiveVersion] = useState<number | null>(null)
  const [fromN, setFromN] = useState<number>(1)
  const [toN, setToN] = useState<number>(total)

  const openAndScroll = useCallback(
    (n: number, shouldScroll: boolean) => {
      if (n < 1 || n > total) return
      setMode('timeline')
      setActiveVersion(n)
      setOpenSet((prev) => {
        if (prev.has(n)) return prev
        const next = new Set(prev)
        next.add(n)
        return next
      })
      if (shouldScroll) {
        requestAnimationFrame(() => {
          document.getElementById(`v${n}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        })
      }
    },
    [total]
  )

  useEffect(() => {
    const syncHash = (shouldScroll: boolean) => {
      const m = /^#v(\d+)$/.exec(window.location.hash)
      if (!m) return
      const n = Number.parseInt(m[1], 10)
      if (Number.isFinite(n) && n >= 1 && n <= total) {
        openAndScroll(n, shouldScroll)
      }
    }
    syncHash(false)
    const onHash = () => syncHash(true)
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [total, openAndScroll])

  const handleSelectTick = (n: number) => {
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#v${n}`)
    }
    openAndScroll(n, true)
  }

  const toggleVersion = (n: number) => {
    setOpenSet((prev) => {
      const next = new Set(prev)
      if (next.has(n)) next.delete(n)
      else next.add(n)
      return next
    })
  }

  const expandAll = () => {
    setOpenSet(new Set(versions.map((_, i) => total - i)))
  }

  const collapseAll = () => {
    setOpenSet(new Set())
  }

  const allExpanded = openSet.size === total
  const allCollapsed = openSet.size === 0

  const timelineRows = useMemo(
    () =>
      versions.map((v, i) => {
        const n = total - i
        const prev = versions[i + 1]
        const titleDiff = prev && prev.title !== v.title ? wordDiff(prev.title, v.title) : null
        const bodyDiff = prev ? wordDiff(prev.description, v.description) : null
        const stats = bodyDiff ? diffStats([...bodyDiff, ...(titleDiff ?? [])]) : null
        return { v, n, prev, titleDiff, bodyDiff, stats }
      }),
    [versions, total]
  )

  const compareData = useMemo(() => {
    if (mode !== 'compare' || total < 3) return null
    const older = versions[total - fromN]
    const newer = versions[total - toN]
    if (!older || !newer) return null
    if (fromN === toN) return { same: true as const, older, newer }
    const titleDiff = older.title !== newer.title ? wordDiff(older.title, newer.title) : null
    const bodyDiff = wordDiff(older.description, newer.description)
    const stats = diffStats([...bodyDiff, ...(titleDiff ?? [])])
    return { same: false as const, older, newer, titleDiff, bodyDiff, stats }
  }, [mode, total, versions, fromN, toN])

  return (
    <div>
      {lanes.length > 0 && (
        <VersionStrip
          lanes={lanes}
          start={start}
          end={end}
          activeVersion={activeVersion}
          onSelectVersion={handleSelectTick}
        />
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {total >= 3 && (
            <div role="tablist" aria-label="Version history view" className="inline-flex border border-rule bg-surface">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'timeline'}
                onClick={() => setMode('timeline')}
                className={`cursor-pointer px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                  mode === 'timeline' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Timeline diffs
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'compare'}
                onClick={() => setMode('compare')}
                className={`cursor-pointer border-l border-rule px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                  mode === 'compare' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                Compare any two
              </button>
            </div>
          )}
          <p className="text-sm text-ink-muted">
            <ins className="diff-add">added</ins>, <del className="diff-del">removed</del>
          </p>
        </div>

        {mode === 'timeline' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={expandAll}
              disabled={allExpanded}
              className="btn-secondary !min-h-0 px-2.5 py-1 text-xs disabled:cursor-default disabled:opacity-45"
            >
              Expand all
            </button>
            <button
              type="button"
              onClick={collapseAll}
              disabled={allCollapsed}
              className="btn-secondary !min-h-0 px-2.5 py-1 text-xs disabled:cursor-default disabled:opacity-45"
            >
              Collapse all
            </button>
          </div>
        )}
      </div>

      {mode === 'compare' && compareData ? (
        <div className="border border-rule bg-surface p-4 sm:p-5">
          <div className="grid gap-3 border-b border-rule pb-4 sm:grid-cols-2">
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              From version
              <select
                value={fromN}
                onChange={(e) => setFromN(Number(e.target.value))}
                className="field-control field-select mt-1"
              >
                {versions.map((v, i) => {
                  const n = total - i
                  return (
                    <option key={v.id} value={n}>
                      Version {n} — {formatInstantDay(v.seenAt)}
                    </option>
                  )
                })}
              </select>
            </label>
            <label className="block text-xs font-semibold uppercase tracking-wide text-ink-muted">
              To version
              <select
                value={toN}
                onChange={(e) => setToN(Number(e.target.value))}
                className="field-control field-select mt-1"
              >
                {versions.map((v, i) => {
                  const n = total - i
                  return (
                    <option key={v.id} value={n}>
                      Version {n} — {formatInstantDay(v.seenAt)}
                    </option>
                  )
                })}
              </select>
            </label>
          </div>

          {compareData.same ? (
            <p className="pt-4 text-sm text-ink-muted">
              Version {fromN} is selected on both sides. Choose two different versions to compare.
            </p>
          ) : (
            <div className="pt-4">
              <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted tabular">
                <span className="font-semibold text-ink">
                  Version {fromN} → Version {toN}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  +{compareData.stats.added} −{compareData.stats.removed} words
                  {compareData.titleDiff ? ', title changed' : ''}
                </span>
                {compareData.older.category !== compareData.newer.category && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      Category: <CategoryBadge category={compareData.older.category} /> →{' '}
                      <CategoryBadge category={compareData.newer.category} />
                    </span>
                  </>
                )}
              </p>
              {compareData.titleDiff ? (
                <p className="mb-2 font-semibold">
                  <DiffText segments={compareData.titleDiff} />
                </p>
              ) : (
                <p className="mb-2 font-semibold">{compareData.newer.title}</p>
              )}
              <p className="whitespace-pre-line font-serif leading-relaxed">
                <DiffText segments={compareData.bodyDiff} />
              </p>
            </div>
          )}
        </div>
      ) : (
        <ol className="divide-y divide-rule border border-rule bg-surface">
          {timelineRows.map(({ v, n, prev, titleDiff, bodyDiff, stats }) => {
            const isOpen = openSet.has(n)
            const isHighlighted = activeVersion === n
            return (
              <li
                key={v.id}
                id={`v${n}`}
                className={`scroll-mt-6 transition-colors ${isHighlighted ? 'border-l-[3px] border-l-band-accent bg-paper-raised/35' : ''}`}
              >
                <details open={isOpen}>
                  <summary
                    onClick={(e) => {
                      e.preventDefault()
                      toggleVersion(n)
                    }}
                    className="flex min-h-11 flex-wrap items-center gap-x-3 px-4 py-2.5 text-sm hover:bg-paper-raised/45"
                  >
                    <span className="font-semibold">Version {n}</span>
                    <time dateTime={new Date(v.seenAt).toISOString()} className="text-ink-muted tabular">
                      {formatInstant(v.seenAt)}
                    </time>
                    {stats ? (
                      <span className="tabular text-ink-muted">
                        +{stats.added} −{stats.removed} words{titleDiff ? ', new title' : ''}
                      </span>
                    ) : (
                      <span className="text-ink-muted">First recorded</span>
                    )}
                  </summary>
                  <div className="px-4 pb-5 pl-[calc(1rem+1.1em)] pt-1">
                    <p className="mb-2.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
                      {v.npsDate && <Timestamp kind="nps" value={v.npsDate} />}
                      {prev && v.category !== prev.category && (
                        <>
                          {v.npsDate && <span aria-hidden="true">·</span>}
                          <span>
                            Category now <CategoryBadge category={v.category} />
                          </span>
                        </>
                      )}
                      {(v.npsDate || (prev && v.category !== prev.category)) && <span aria-hidden="true">·</span>}
                      <a
                        href={`#v${n}`}
                        onClick={() => setActiveVersion(n)}
                        className="text-ink-muted hover:text-ink"
                      >
                        Permalink to v{n}
                      </a>
                    </p>
                    {titleDiff && (
                      <p className="mb-1.5 font-semibold">
                        <DiffText segments={titleDiff} />
                      </p>
                    )}
                    <p className="whitespace-pre-line font-serif leading-relaxed">
                      {bodyDiff ? <DiffText segments={bodyDiff} /> : v.description}
                    </p>
                    {bodyDiff && (
                      <details className="mt-3 border-t border-rule/70 pt-2 text-sm">
                        <summary className="min-h-10 py-1.5 text-ink-muted sm:min-h-0">
                          Text of version {n} as published
                        </summary>
                        <p className="mt-2 font-semibold">{v.title}</p>
                        <p className="mt-1 whitespace-pre-line font-serif text-base leading-relaxed">{v.description}</p>
                      </details>
                    )}
                  </div>
                </details>
              </li>
            )
          })}
        </ol>
      )}
    </div>
  )
}
