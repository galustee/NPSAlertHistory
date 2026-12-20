'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { AlertVersion } from '@/lib/alert-history'
import type { Lane } from '@/lib/version-lanes'
import CategoryBadge from '@/app/components/CategoryBadge'
import DiffText from '@/app/components/DiffText'
import Timestamp from '@/app/components/Timestamp'
import VersionStrip from '@/app/components/VersionStrip'
import { categoryKey } from '@/lib/categories'
import { formatInstant, formatInstantDay } from '@/lib/time'
import { diffStats, wordDiff } from '@/lib/word-diff'

/**
 * Interactive version history for an alert:
 * - Timeline list with auto-open/scroll on `#vN` or VersionStrip tick click.
 * - Scrub replay mode (3+ versions): drag a slider or step through revisions
 *   in place, comparing against the previous version, v1, or clean text.
 * - Compare any two versions mode (3+ versions).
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
  const [mode, setMode] = useState<'timeline' | 'scrub' | 'compare'>('timeline')
  const [openSet, setOpenSet] = useState<Set<number>>(() => new Set([total]))
  const [activeVersion, setActiveVersion] = useState<number | null>(null)
  const [scrubN, setScrubN] = useState<number>(total)
  const [scrubDiffBase, setScrubDiffBase] = useState<'prev' | 'first' | 'none'>('prev')
  const [playing, setPlaying] = useState(false)
  const [fromN, setFromN] = useState<number>(1)
  const [toN, setToN] = useState<number>(total)

  const openAndScroll = useCallback(
    (n: number, shouldScroll: boolean) => {
      if (n < 1 || n > total) return
      setMode('timeline')
      setActiveVersion(n)
      setScrubN(n)
      setPlaying(false)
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

  useEffect(() => {
    if (!playing || mode !== 'scrub') return
    const timer = window.setInterval(() => {
      setScrubN((prev) => {
        if (prev >= total) {
          setPlaying(false)
          return total
        }
        const next = prev + 1
        window.history.replaceState(null, '', `#v${next}`)
        setActiveVersion(next)
        return next
      })
    }, 1400)
    return () => window.clearInterval(timer)
  }, [playing, mode, total])

  const setScrubRevision = useCallback(
    (n: number) => {
      const clamped = Math.max(1, Math.min(total, n))
      setScrubN(clamped)
      setActiveVersion(clamped)
      if (typeof window !== 'undefined') {
        window.history.replaceState(null, '', `#v${clamped}`)
      }
    },
    [total]
  )

  const handleSelectTick = (n: number) => {
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#v${n}`)
    }
    if (mode === 'scrub') {
      setPlaying(false)
      setScrubN(n)
      setActiveVersion(n)
      return
    }
    openAndScroll(n, true)
  }

  const handleTogglePlay = () => {
    if (playing) {
      setPlaying(false)
      return
    }
    if (scrubN >= total) {
      setScrubRevision(1)
    }
    setPlaying(true)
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

  const oldestFirst = useMemo(() => [...versions].reverse(), [versions])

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

  const scrubData = useMemo(() => {
    if (mode !== 'scrub' || total < 3) return null
    const idx = Math.max(0, Math.min(total - 1, scrubN - 1))
    const current = oldestFirst[idx]
    const baseIdx = scrubDiffBase === 'prev' ? idx - 1 : scrubDiffBase === 'first' ? 0 : -1
    const base = baseIdx >= 0 && baseIdx < idx ? oldestFirst[baseIdx] : null
    const titleDiff = base && base.title !== current.title ? wordDiff(base.title, current.title) : null
    const bodyDiff = base ? wordDiff(base.description, current.description) : null
    const stats = bodyDiff ? diffStats([...bodyDiff, ...(titleDiff ?? [])]) : null
    const ticks = oldestFirst.map((v, i) => {
      const prevCat = i > 0 ? categoryKey(oldestFirst[i - 1].category) : categoryKey(v.category)
      const cat = categoryKey(v.category)
      const pct = total > 1 ? (i / (total - 1)) * 100 : 0
      return { n: i + 1, pct, cat, catChanged: i > 0 && prevCat !== cat, seenAt: v.seenAt }
    })
    return { current, base, baseN: baseIdx + 1, titleDiff, bodyDiff, stats, ticks }
  }, [mode, total, scrubN, scrubDiffBase, oldestFirst])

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
          activeVersion={mode === 'scrub' ? scrubN : activeVersion}
          onSelectVersion={handleSelectTick}
        />
      )}

      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {total >= 3 && (
            <div role="tablist" aria-label="Version history view" className="inline-flex border border-rule bg-surface">
              {(
                [
                  ['timeline', 'Timeline'],
                  ['scrub', 'Scrub'],
                  ['compare', 'Compare'],
                ] as const
              ).map(([m, label], idx) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => {
                    setPlaying(false)
                    setMode(m)
                    if (m === 'scrub') {
                      setActiveVersion(scrubN)
                    }
                  }}
                  className={`cursor-pointer px-3 py-1.5 text-xs font-semibold uppercase tracking-wide transition-colors ${
                    idx > 0 ? 'border-l border-rule' : ''
                  } ${mode === m ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {(mode !== 'scrub' || scrubDiffBase !== 'none') && (
            <p className="text-sm text-ink-muted">
              <ins className="diff-add">added</ins>, <del className="diff-del">removed</del>
            </p>
          )}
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

        {mode === 'scrub' && (
          <div role="group" aria-label="Diff baseline" className="inline-flex border border-rule bg-surface text-xs">
            {(
              [
                ['prev', 'vs previous'],
                ['first', 'vs v1'],
                ['none', 'As published'],
              ] as const
            ).map(([b, label], idx) => (
              <button
                key={b}
                type="button"
                aria-pressed={scrubDiffBase === b}
                onClick={() => setScrubDiffBase(b)}
                className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                  scrubDiffBase === b ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {mode === 'scrub' && scrubData ? (
        <div className="border border-rule bg-surface p-4 sm:p-5">
          {/* Controls + proportional version rail */}
          <div className="border-b border-rule pb-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlaying(false)
                  setScrubRevision(scrubN - 1)
                }}
                disabled={scrubN <= 1}
                aria-label="Previous version"
                className="btn-secondary !min-h-8 px-2.5 py-1 font-mono text-xs disabled:cursor-default disabled:opacity-40"
              >
                ← Prev
              </button>
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-pressed={playing}
                className={`cursor-pointer border px-3 py-1 font-mono text-xs font-medium transition-colors min-h-8 ${
                  playing
                    ? 'border-band bg-band text-band-ink'
                    : 'border-rule-strong bg-paper text-ink hover:bg-paper-raised'
                }`}
              >
                {playing ? 'Pause' : scrubN >= total ? 'Replay' : 'Play'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false)
                  setScrubRevision(scrubN + 1)
                }}
                disabled={scrubN >= total}
                aria-label="Next version"
                className="btn-secondary !min-h-8 px-2.5 py-1 font-mono text-xs disabled:cursor-default disabled:opacity-40"
              >
                Next →
              </button>

              <span className="ml-auto font-mono text-xs tabular text-ink">
                <strong>v{scrubN}</strong> of {total}
                <span className="mx-1.5 text-ink-muted">·</span>
                <time dateTime={new Date(scrubData.current.seenAt).toISOString()} className="text-ink-muted">
                  {formatInstant(scrubData.current.seenAt)}
                </time>
              </span>
            </div>

            <div className="mt-3">
              <div className="relative mx-[7px] mb-1 h-5 border-b border-rule" aria-hidden="true">
                {scrubData.ticks.map((t) => {
                  const isCurrent = t.n === scrubN
                  return (
                    <button
                      key={t.n}
                      type="button"
                      tabIndex={-1}
                      onClick={() => {
                        setPlaying(false)
                        setScrubRevision(t.n)
                      }}
                      title={`v${t.n} · ${formatInstantDay(t.seenAt)}`}
                      className="absolute bottom-0 flex h-5 w-2.5 -translate-x-1/2 cursor-pointer flex-col items-center justify-end"
                      style={{ left: `${t.pct.toFixed(2)}%` }}
                    >
                      {t.catChanged && (
                        <span className="mb-0.5 block h-1 w-1 rounded-full" style={{ background: 'var(--viz-up)' }} />
                      )}
                      <span
                        className={`block transition-all ${isCurrent ? 'h-4 w-1 bg-band-accent' : 'h-2.5 w-[2px]'}`}
                        style={isCurrent ? undefined : { background: `var(--cat-${t.cat})`, opacity: t.n < scrubN ? 0.85 : 0.35 }}
                      />
                    </button>
                  )
                })}
              </div>
              <label htmlFor="version-scrubber" className="sr-only">
                Select version from 1 to {total}
              </label>
              <input
                id="version-scrubber"
                type="range"
                min={1}
                max={total}
                step={1}
                value={scrubN}
                onChange={(e) => {
                  setPlaying(false)
                  setScrubRevision(Number(e.target.value))
                }}
                className="w-full cursor-pointer accent-[var(--band-accent)]"
              />
              <div className="mt-0.5 flex justify-between font-mono text-[0.68rem] text-ink-muted tabular">
                <span>v1 · {formatInstantDay(oldestFirst[0].seenAt)}</span>
                <span>v{total} · {formatInstantDay(oldestFirst[total - 1].seenAt)}</span>
              </div>
            </div>
          </div>

          <div className="pt-4" aria-live="polite">
            <p className="mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted tabular">
              <CategoryBadge category={scrubData.current.category} />
              {scrubData.base && scrubData.base.category !== scrubData.current.category && (
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true">from</span>
                  <CategoryBadge category={scrubData.base.category} />
                </span>
              )}
              {scrubData.current.npsDate && (
                <>
                  <span aria-hidden="true">·</span>
                  <Timestamp kind="nps" value={scrubData.current.npsDate} />
                </>
              )}
              <span aria-hidden="true">·</span>
              {scrubData.base && scrubData.stats ? (
                <span className="font-mono text-ink">
                  vs v{scrubData.baseN}: +{scrubData.stats.added} −{scrubData.stats.removed} words
                  {scrubData.titleDiff ? ', title changed' : ''}
                </span>
              ) : (
                <span className="font-mono">
                  {scrubDiffBase === 'none' ? 'Published text' : 'First recorded version'}
                </span>
              )}
            </p>

            {scrubData.titleDiff ? (
              <p className="mb-2 text-base font-semibold leading-snug">
                <DiffText segments={scrubData.titleDiff} />
              </p>
            ) : (
              <p className="mb-2 text-base font-semibold leading-snug">{scrubData.current.title}</p>
            )}

            <p className="whitespace-pre-line font-serif text-base leading-relaxed text-ink">
              {scrubData.bodyDiff ? <DiffText segments={scrubData.bodyDiff} /> : scrubData.current.description}
            </p>
          </div>
        </div>
      ) : mode === 'compare' && compareData ? (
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
