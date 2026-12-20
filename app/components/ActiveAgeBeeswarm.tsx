'use client'

import Link from 'next/link'
import { useMemo, useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import { CATEGORY_ORDER, type CategoryKey } from '@/lib/categories'
import type { ActiveAgePoint, ActiveAgeSummary } from '@/lib/data-science'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')

type BucketKey = 'lt7' | 'd7_30' | 'd30_90' | 'd90_180' | 'gte180'

const BUCKETS: { key: BucketKey; label: string; min: number; max: number; bg: string; ink: string }[] = [
  { key: 'lt7', label: '< 1 wk', min: 0, max: 7, bg: 'var(--paper-raised)', ink: 'var(--ink)' },
  {
    key: 'd7_30',
    label: '1–4 wk',
    min: 7,
    max: 30,
    bg: 'color-mix(in oklab, var(--chart) 24%, var(--surface))',
    ink: 'var(--ink)',
  },
  {
    key: 'd30_90',
    label: '1–3 mo',
    min: 30,
    max: 90,
    bg: 'color-mix(in oklab, var(--chart) 48%, var(--surface))',
    ink: 'var(--ink)',
  },
  {
    key: 'd90_180',
    label: '3–6 mo',
    min: 90,
    max: 180,
    bg: 'color-mix(in oklab, var(--chart) 74%, var(--surface))',
    ink: 'var(--chart-ink)',
  },
  { key: 'gte180', label: '6+ mo', min: 180, max: Infinity, bg: 'var(--chart)', ink: 'var(--chart-ink)' },
]

const CAT_LABEL: Record<CategoryKey, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

function bucketFor(days: number): BucketKey {
  return BUCKETS.find((b) => days >= b.min && days < b.max)?.key ?? 'gte180'
}

/**
 * Clean horizontal age breakdown of currently active alerts by category.
 * Replaces both the muddy 639-dot smear and the invalid Era-1 survival curve,
 * showing instantly how many "live" alerts are actually months-old fixtures.
 */
export default function ActiveAgeBeeswarm({
  summary,
  exactRemovedCount = 0,
}: {
  summary: ActiveAgeSummary
  exactRemovedCount?: number
}) {
  const [metric, setMetric] = useState<'daysUnchanged' | 'daysLive'>('daysUnchanged')
  const [selectedCat, setSelectedCat] = useState<CategoryKey | 'all'>('all')
  const mainPoints = useMemo(
    () => summary.points.filter((p) => p.category !== 'other'),
    [summary.points]
  )

  const [selectedBucket, setSelectedBucket] = useState<BucketKey | null>(() => {
    const initialPoints = summary.points.filter((p) => p.category !== 'other')
    if (initialPoints.some((p) => bucketFor(p.daysUnchanged) === 'gte180')) return 'gte180'
    for (let i = BUCKETS.length - 1; i >= 0; i--) {
      if (initialPoints.some((p) => bucketFor(p.daysUnchanged) === BUCKETS[i].key)) return BUCKETS[i].key
    }
    return null
  })

  const countBuckets = (pts: ActiveAgePoint[]) => {
    const counts: Record<BucketKey, number> = { lt7: 0, d7_30: 0, d30_90: 0, d90_180: 0, gte180: 0 }
    for (const p of pts) counts[bucketFor(p[metric])]++
    return counts
  }

  const allCounts = useMemo(() => countBuckets(mainPoints), [mainPoints, metric]) // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(
    () =>
      CATEGORY_ORDER.map((cat) => {
        const pts = mainPoints.filter((p) => p.category === cat)
        return { cat, total: pts.length, counts: countBuckets(pts) }
      }).filter((r) => r.total > 0),
    [mainPoints, metric] // eslint-disable-line react-hooks/exhaustive-deps
  )

  const filteredSamples = useMemo(() => {
    return mainPoints
      .filter((p) => (selectedCat === 'all' ? true : p.category === selectedCat))
      .filter((p) => (selectedBucket === null ? true : bucketFor(p[metric]) === selectedBucket))
      .sort((a, b) => b[metric] - a[metric] || a.title.localeCompare(b.title))
  }, [mainPoints, selectedCat, selectedBucket, metric])

  if (summary.points.length === 0) {
    return (
      <div className="border border-rule bg-surface p-5 text-sm text-ink-muted">
        No active alerts currently recorded.
      </div>
    )
  }

  const totalMain = Math.max(1, mainPoints.length)
  const oldestCount = allCounts.gte180
  const oldestPct = Math.round((oldestCount / totalMain) * 100)
  const bucketLabel = selectedBucket ? BUCKETS.find((b) => b.key === selectedBucket)?.label : null

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink">
          <strong className="font-semibold tabular">{fmt(oldestCount)}</strong> of{' '}
          <span className="tabular">{fmt(mainPoints.length)}</span> active alerts ({oldestPct}%){' '}
          {metric === 'daysUnchanged' ? 'have gone 6+ months without an edit.' : 'were posted 6+ months ago.'}
        </p>

        <div role="group" aria-label="Age measure" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
          <button
            type="button"
            aria-pressed={metric === 'daysUnchanged'}
            onClick={() => setMetric('daysUnchanged')}
            className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${
              metric === 'daysUnchanged' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Since last edit
          </button>
          <button
            type="button"
            aria-pressed={metric === 'daysLive'}
            onClick={() => setMetric('daysLive')}
            className={`cursor-pointer border-l border-rule px-2.5 py-1 font-medium transition-colors ${
              metric === 'daysLive' ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Since posted
          </button>
        </div>
      </div>

      {/* Category-by-age stacked horizontal bars */}
      <div className="space-y-2">
        <StackedRow
          label="All active"
          total={mainPoints.length}
          counts={allCounts}
          active={selectedCat === 'all'}
          selectedBucket={selectedBucket}
          isTotal
          onSelectCat={() => setSelectedCat('all')}
          onSelectBucket={(b) => setSelectedBucket((prev) => (prev === b ? null : b))}
        />
        <div className="border-t border-rule/70 pt-2 space-y-2">
          {rows.map((r) => (
            <StackedRow
              key={r.cat}
              label={CAT_LABEL[r.cat]}
              dotColor={`var(--cat-${r.cat})`}
              total={r.total}
              counts={r.counts}
              active={selectedCat === r.cat}
              selectedBucket={selectedBucket}
              onSelectCat={() => setSelectedCat((prev) => (prev === r.cat ? 'all' : r.cat))}
              onSelectBucket={(b) => {
                setSelectedCat(r.cat)
                setSelectedBucket((prev) => (prev === b && selectedCat === r.cat ? null : b))
              }}
            />
          ))}
        </div>
      </div>

      {/* Color key (clickable age filter) */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter list by age">
          {BUCKETS.map((b) => {
            const isSel = selectedBucket === b.key
            return (
              <button
                key={b.key}
                type="button"
                aria-pressed={isSel}
                onClick={() => setSelectedBucket((prev) => (prev === b.key ? null : b.key))}
                className={`inline-flex cursor-pointer items-center gap-1.5 border px-2 py-0.5 transition-colors ${
                  isSel ? 'border-rule-strong bg-paper-raised text-ink' : 'border-rule bg-paper hover:text-ink'
                }`}
              >
                <span className="h-2.5 w-2.5 border border-rule/60" style={{ background: b.bg }} aria-hidden="true" />
                <span>{b.label}</span>
                <span className="tabular opacity-75">{fmt(allCounts[b.key])}</span>
              </button>
            )
          })}
        </div>
        {summary.preRecordCount > 0 && (
          <span className="tabular">{fmt(summary.preRecordCount)} already live before Jan 2</span>
        )}
      </div>

      {/* Inspectable alert examples */}
      <div className="mt-4 border-t border-rule pt-3">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-[0.7rem] uppercase tracking-wide text-ink-muted">
            {selectedCat === 'all' ? 'Active alerts' : `${CAT_LABEL[selectedCat]} alerts`}
            {bucketLabel ? ` · ${bucketLabel}` : ''}
            {` · showing ${Math.min(10, filteredSamples.length)} of ${fmt(filteredSamples.length)}`}
          </p>
          {(selectedCat !== 'all' || selectedBucket !== null) && (
            <button
              type="button"
              onClick={() => {
                setSelectedCat('all')
                setSelectedBucket(null)
              }}
              className="cursor-pointer font-mono text-[0.7rem] text-ink-muted underline hover:text-ink"
            >
              Show all
            </button>
          )}
        </div>

        {filteredSamples.length === 0 ? (
          <p className="py-3 text-xs text-ink-muted">No active alerts match this filter.</p>
        ) : (
          <ul className="divide-y divide-rule border border-rule bg-paper/35 text-sm">
            {filteredSamples.slice(0, 10).map((a) => (
              <li
                key={a.parkCode + a.npsAlertId}
                className="flex flex-col gap-1 px-3 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-4"
              >
                <div className="min-w-0 sm:flex-1">
                  <span className="mr-2 inline-block align-baseline">
                    <CategoryBadge
                      category={a.category === 'info' ? 'Information' : a.category === 'closure' ? 'Park Closure' : a.category}
                    />
                  </span>
                  <Link href={alertPath(a.parkCode, a.npsAlertId, a.title)} className="font-medium no-underline hover:underline">
                    {a.title}
                  </Link>
                  <span className="ml-2 text-xs text-ink-muted">
                    <Link href={parkPath(a.parkCode)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                      {a.parkName}
                    </Link>
                  </span>
                </div>
                <span className="shrink-0 font-mono text-xs text-ink-muted tabular">
                  {fmt(a[metric])}d{a.preRecord ? '+' : ''} · {formatInstantDay(metric === 'daysLive' ? a.firstSeenAt : a.latestSeenAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {exactRemovedCount < 30 && (
        <p className="mt-3 border-t border-rule pt-2.5 text-xs text-ink-muted">
          Exact removal tracking began with 15-minute polling in Dec 2026 ({fmt(exactRemovedCount)} removed alerts
          timed so far). Full duration curves for cleared alerts appear here once 30+ alerts are tracked end to end.
        </p>
      )}
    </div>
  )
}

function StackedRow({
  label,
  dotColor,
  total,
  counts,
  active,
  selectedBucket,
  isTotal,
  onSelectCat,
  onSelectBucket,
}: {
  label: string
  dotColor?: string
  total: number
  counts: Record<BucketKey, number>
  active: boolean
  selectedBucket: BucketKey | null
  isTotal?: boolean
  onSelectCat: () => void
  onSelectBucket: (b: BucketKey) => void
}) {
  const denom = Math.max(1, total)
  return (
    <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
      <button
        type="button"
        onClick={onSelectCat}
        className={`flex shrink-0 cursor-pointer items-center justify-between gap-2 text-left text-xs sm:w-32 ${
          active ? 'font-semibold text-ink' : 'text-ink-muted hover:text-ink'
        }`}
      >
        <span className="inline-flex items-center gap-1.5">
          {dotColor && <span className="h-2.5 w-2.5 shrink-0" style={{ background: dotColor }} aria-hidden="true" />}
          <span className={isTotal ? 'font-semibold text-ink' : ''}>{label}</span>
        </span>
        <span className="font-mono text-[0.7rem] text-ink-muted tabular">{fmt(total)}</span>
      </button>

      <div
        className={`flex flex-1 overflow-hidden border border-rule bg-paper ${isTotal ? 'h-7' : 'h-6'}`}
        role="group"
        aria-label={`${label} age distribution`}
      >
        {BUCKETS.map((b) => {
          const cnt = counts[b.key]
          if (cnt === 0) return null
          const pct = (cnt / denom) * 100
          const dim = selectedBucket !== null && selectedBucket !== b.key
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => onSelectBucket(b.key)}
              title={`${label} · ${b.label}: ${fmt(cnt)} (${Math.round(pct)}%)`}
              style={{ width: `${pct}%`, background: b.bg, color: b.ink }}
              className={`flex h-full cursor-pointer items-center justify-center overflow-hidden border-r border-surface/60 font-mono text-[0.7rem] font-medium tabular transition-opacity last:border-r-0 ${
                dim ? 'opacity-40 hover:opacity-80' : 'opacity-100'
              }`}
            >
              {pct >= 10 && <span>{Math.round(pct)}%</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}
