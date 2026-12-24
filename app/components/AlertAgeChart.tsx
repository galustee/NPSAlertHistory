'use client'

import Link from '@/app/components/Link'
import { useState } from 'react'
import CategoryBadge from '@/app/components/CategoryBadge'
import type { AgeBucketKey, AlertAgeBucket } from '@/lib/insights'
import { alertPath, parkPath } from '@/lib/paths'
import { formatInstantDay } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')

const COHORT_COLOR: Record<AgeBucketKey, string> = {
  lt7: 'var(--chart)',
  d7_30: 'var(--chart-soft)',
  d30_90: '#9e8b52',
  d90_180: '#c5802d',
  gte180: '#b83728',
}

const COHORT_INK: Record<AgeBucketKey, string> = {
  lt7: 'var(--chart-ink)',
  d7_30: 'var(--chart-ink)',
  d30_90: '#191a17',
  d90_180: '#191a17',
  gte180: '#ffffff',
}

/**
 * "Zombie Alerts" age distribution: 100% stacked cohort bar of active alerts
 * grouped by days since their last captured change, with clickable cohort
 * inspection of the oldest untouched alerts still posted on NPS.gov.
 */
export default function AlertAgeChart({ buckets, totalActive }: { buckets: AlertAgeBucket[]; totalActive: number }) {
  const defaultBucket =
    buckets.find((b) => b.key === 'gte180' && b.count > 0)?.key ??
    [...buckets].reverse().find((b) => b.count > 0)?.key ??
    null
  const [selected, setSelected] = useState<AgeBucketKey | null>(defaultBucket)

  const activeBucket = buckets.find((b) => b.key === selected) ?? null
  const denom = Math.max(1, totalActive)

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      {/* 100% stacked proportional bar */}
      <div
        className="flex h-8 w-full overflow-hidden border border-rule bg-paper"
        role="img"
        aria-label={`Active alert age breakdown: ${buckets.map((b) => `${b.label}: ${b.count}`).join(', ')}.`}
      >
        {buckets.map((b) => {
          if (b.count === 0) return null
          const pct = (b.count / denom) * 100
          const isSel = selected === b.key
          return (
            <button
              key={b.key}
              type="button"
              onClick={() => setSelected((prev) => (prev === b.key ? null : b.key))}
              title={`${b.label}: ${fmt(b.count)} (${Math.round(pct)}%) — click to inspect`}
              style={{ width: `${pct}%`, backgroundColor: COHORT_COLOR[b.key], color: COHORT_INK[b.key] }}
              className={`relative flex h-full cursor-pointer items-center justify-center overflow-hidden border-r border-surface/50 text-xs font-semibold transition-opacity last:border-r-0 ${
                selected && !isSel ? 'opacity-55 hover:opacity-85' : 'opacity-100'
              }`}
            >
              {pct >= 9 && <span className="truncate px-1 tabular">{Math.round(pct)}%</span>}
            </button>
          )
        })}
      </div>

      {/* Clickable cohort legend strip */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {buckets.map((b) => {
          const pct = Math.round((b.count / denom) * 100)
          const isSel = selected === b.key
          return (
            <button
              key={b.key}
              type="button"
              disabled={b.count === 0}
              onClick={() => setSelected((prev) => (prev === b.key ? null : b.key))}
              className={`flex flex-col border px-2.5 py-2 text-left transition-colors ${
                b.count === 0
                  ? 'cursor-default border-rule/60 opacity-50'
                  : isSel
                    ? 'cursor-pointer border-rule-strong bg-paper-raised/70'
                    : 'cursor-pointer border-rule bg-paper/40 hover:border-rule-strong hover:bg-paper-raised/40'
              }`}
            >
              <span className="flex items-center gap-1.5 text-xs text-ink-muted">
                <span className="h-2.5 w-2.5 shrink-0" style={{ backgroundColor: COHORT_COLOR[b.key] }} aria-hidden="true" />
                <span className="truncate">{b.shortLabel}</span>
              </span>
              <span className="mt-1 font-mono text-base font-semibold leading-none tabular">
                {fmt(b.count)}{' '}
                <span className="text-xs font-normal text-ink-muted">({pct}%)</span>
              </span>
            </button>
          )
        })}
      </div>

      {/* Inspectable list of oldest alerts in the selected cohort */}
      {activeBucket && activeBucket.samples.length > 0 && (
        <div className="mt-4 border-t border-rule pt-3">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-xs text-ink-muted">
              {activeBucket.label}
              {activeBucket.count > activeBucket.samples.length
                ? ` · ${activeBucket.samples.length} of ${fmt(activeBucket.count)}`
                : ''}
            </p>
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="cursor-pointer text-xs text-ink-muted underline hover:text-ink"
            >
              Hide
            </button>
          </div>
          <ul className="divide-y divide-rule border border-rule bg-paper/35 text-sm">
            {activeBucket.samples.map((a) => (
              <li
                key={a.parkCode + a.npsAlertId}
                className="flex flex-col gap-1 px-3 py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-x-4"
              >
                <div className="min-w-0 sm:flex-1">
                  <span className="mr-2 inline-block align-baseline">
                    <CategoryBadge category={a.category} />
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
                  {a.daysUnchanged === 0 ? 'today' : `${fmt(a.daysUnchanged)}d`} · {formatInstantDay(a.latestSeenAt)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
