'use client'

import { useMemo, useState } from 'react'
import type { PostedSeries } from '@/lib/data-science'
import type { DailyCoverage } from '@/lib/coverage'
import type { ShockwaveEvent } from '@/lib/analytics'
import { formatDayKey } from '@/lib/time'

const fmt = (n: number) => n.toLocaleString('en-US')

const W = 820
const PAD_L = 44
const PAD_R = 16
const PLOT_W = W - PAD_L - PAD_R

// Stacked new-alerts bars on top, aligned collector polling rate below.
const BAR_TOP = 30
const BAR_H = 162
const COV_TOP = BAR_TOP + BAR_H + 34
const COV_H = 32
const H = COV_TOP + COV_H + 26

const STACK_KEYS = ['closure', 'danger', 'caution', 'info'] as const
const STACK_LABELS: Record<(typeof STACK_KEYS)[number], string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
}

interface Bucket {
  key: string
  label: string
  startDay: string
  endDay: string
  closure: number
  danger: number
  caution: number
  info: number
  total: number
  isPartial: boolean
  pollMean: number | null
  pollEra: 'none' | 'inferred' | 'github' | 'era2' | 'mixed'
  pollDays: number
  pollOk: number
}

function monthShort(day: string): string {
  return new Date(day.slice(0, 7) + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })
}

function mondayOf(day: string): string {
  const d = new Date(day + 'T12:00:00Z')
  const dow = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

function formatShortDate(day: string): string {
  return new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

/**
 * Year in review: honest stacked new alerts per week or month (never guessing
 * unknown Era 1 removal dates), paired directly above the logged polling rate
 * so readers can see exactly where observation density changed.
 */
export default function ActiveStockChart({
  posted,
  coverage,
  shockwaves = [],
}: {
  posted: PostedSeries
  coverage: DailyCoverage[]
  shockwaves?: ShockwaveEvent[]
}) {
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)

  const covByDay = useMemo(() => new Map(coverage.map((c) => [c.day, c])), [coverage])

  const buckets = useMemo<Bucket[]>(() => {
    const map = new Map<string, {
      startDay: string
      endDay: string
      closure: number
      danger: number
      caution: number
      info: number
      total: number
      daysCount: number
      pollOk: number
      pollDays: number
      hasGithub: boolean
      hasEra2: boolean
      hasInferred: boolean
    }>()

    for (const d of posted.days) {
      const k = granularity === 'month' ? d.day.slice(0, 7) : mondayOf(d.day)
      let b = map.get(k)
      if (!b) {
        b = {
          startDay: d.day,
          endDay: d.day,
          closure: 0,
          danger: 0,
          caution: 0,
          info: 0,
          total: 0,
          daysCount: 0,
          pollOk: 0,
          pollDays: 0,
          hasGithub: false,
          hasEra2: false,
          hasInferred: false,
        }
        map.set(k, b)
      }
      b.endDay = d.day
      b.closure += d.closure
      b.danger += d.danger
      b.caution += d.caution
      b.info += d.info
      b.total += d.total
      b.daysCount++

      const c = covByDay.get(d.day)
      if (c) {
        if (c.era === 'github') {
          b.pollOk += c.ok
          b.pollDays++
          b.hasGithub = true
        } else if (c.era === 'era2') {
          b.pollOk += c.ok
          b.pollDays++
          b.hasEra2 = true
        } else if (c.era === 'inferred') {
          b.hasInferred = true
        }
      }
    }

    const entries = [...map.entries()].sort(([a], [b]) => a.localeCompare(b))
    const lastIdx = entries.length - 1

    return entries.map(([key, b], idx) => {
      const isLast = idx === lastIdx
      const isPartial =
        isLast &&
        ((granularity === 'week' && b.daysCount < 7) ||
          (granularity === 'month' && Number(b.endDay.slice(8, 10)) < 28))
      const pollEra: Bucket['pollEra'] =
        b.hasEra2 && b.hasGithub
          ? 'mixed'
          : b.hasEra2
            ? 'era2'
            : b.hasGithub
              ? 'github'
              : b.hasInferred
                ? 'inferred'
                : 'none'
      return {
        key,
        label:
          granularity === 'month'
            ? monthShort(key)
            : `${formatShortDate(b.startDay)}–${formatShortDate(b.endDay)}`,
        startDay: b.startDay,
        endDay: b.endDay,
        closure: b.closure,
        danger: b.danger,
        caution: b.caution,
        info: b.info,
        total: b.total,
        isPartial,
        pollMean: b.pollDays > 0 ? b.pollOk / b.pollDays : null,
        pollEra,
        pollDays: b.pollDays,
        pollOk: b.pollOk,
      }
    })
  }, [posted.days, covByDay, granularity])

  const n = buckets.length
  const maxTotal = Math.max(1, ...buckets.map((b) => b.total))
  const maxPollMean = Math.max(
    1,
    ...buckets.map((b) => (b.pollMean !== null ? b.pollMean : 0))
  )
  const hasEra2Polls = buckets.some((b) => b.pollEra === 'era2' || b.pollEra === 'mixed')
  const hasLoggedPolls = buckets.some((b) => b.pollMean !== null)

  const slotW = PLOT_W / Math.max(1, n)
  const barW = Math.max(3, Math.min(34, slotW * (granularity === 'month' ? 0.68 : 0.78)))
  const xCenter = (i: number) => PAD_L + (i + 0.5) * slotW
  const yBar = (v: number) => BAR_TOP + BAR_H - (v / maxTotal) * BAR_H

  const yTicks = useMemo(() => {
    const rawStep = maxTotal / 3
    const mag = Math.pow(10, Math.floor(Math.log10(Math.max(1, rawStep))))
    const step = Math.max(1, Math.ceil(rawStep / mag) * mag)
    const out: number[] = [0]
    for (let v = step; v < maxTotal; v += step) out.push(v)
    if (out[out.length - 1] !== maxTotal) out.push(maxTotal)
    return out
  }, [maxTotal])

  const xLabels = useMemo(() => {
    if (granularity === 'month') {
      return buckets.map((b, i) => ({ i, label: b.label }))
    }
    const out: { i: number; label: string }[] = []
    let lastMonth = ''
    buckets.forEach((b, i) => {
      const m = b.endDay.slice(0, 7)
      if (m !== lastMonth) {
        if (out.length === 0 || i - out[out.length - 1].i >= 3) {
          out.push({ i, label: monthShort(b.endDay) })
        }
        lastMonth = m
      }
    })
    return out
  }, [buckets, granularity])

  // Direct annotation for the top 2 multi-park spike events (when on weekly view).
  const annotations = useMemo(() => {
    if (granularity !== 'week' || n < 6) return []
    const chosen: { i: number; x: number; y: number; text: string; align: 'start' | 'end' }[] = []
    for (const s of shockwaves.slice(0, 4)) {
      if (s.parkCount < 5 && shockwaves.length > 2) continue
      const wk = mondayOf(s.day)
      const i = buckets.findIndex((b) => b.key === wk)
      if (i < 0) continue
      const x = xCenter(i)
      if (chosen.some((c) => Math.abs(c.x - x) < 135)) continue
      const term = s.topTerms[0] ? ` (${s.topTerms[0]})` : ''
      const text = `${formatShortDate(s.day)}: ${s.parkCount} parks${term}`
      chosen.push({
        i,
        x,
        y: yBar(buckets[i].total),
        text,
        align: x > W * 0.6 ? 'end' : 'start',
      })
      if (chosen.length >= 2) break
    }
    return chosen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [granularity, shockwaves, buckets, n, maxTotal])

  const hovered = hoverIdx !== null ? buckets[hoverIdx] ?? null : null

  return (
    <div className="border border-rule bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="min-h-5 font-mono text-xs tabular" aria-live="polite">
          {hovered ? (
            <span className="flex flex-wrap items-center gap-x-2 text-ink">
              <strong className="font-semibold">
                {granularity === 'month' ? `${hovered.label} 2026` : hovered.label}
                {hovered.isPartial ? ' (so far)' : ''}
              </strong>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span>{fmt(hovered.total)} new</span>
              <span className="text-ink-muted">
                ({hovered.closure} closure, {hovered.danger} danger, {hovered.caution} caution, {hovered.info} info)
              </span>
              {hovered.pollMean !== null ? (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="text-ink-muted">
                    ~{Math.round(hovered.pollMean)} polls/day
                    {hovered.pollEra === 'era2' ? ' (15-min)' : ''}
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="text-ink-muted">
                    {hovered.pollEra === 'inferred' ? 'before Mar 5 log' : 'no polling log'}
                  </span>
                </>
              )}
            </span>
          ) : (
            <span className="text-ink-muted">
              {fmt(posted.totalPosted)} new alerts across {fmt(posted.parksHit)} parks ·{' '}
              {fmt(posted.byCategory.closure)} closures, {fmt(posted.byCategory.danger)} danger,{' '}
              {fmt(posted.byCategory.caution)} caution, {fmt(posted.byCategory.info)} info
            </span>
          )}
        </div>

        <div role="group" aria-label="Time grouping" className="inline-flex shrink-0 border border-rule bg-paper text-xs">
          {([
            ['week', 'By week'],
            ['month', 'By month'],
          ] as const).map(([val, label], idx) => (
            <button
              key={val}
              type="button"
              aria-pressed={granularity === val}
              onClick={() => {
                setGranularity(val)
                setHoverIdx(null)
              }}
              className={`cursor-pointer px-2.5 py-1 font-medium transition-colors ${idx > 0 ? 'border-l border-rule' : ''} ${
                granularity === val ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full min-w-[600px]"
          role="img"
          aria-label={`Stacked bar chart of new NPS alerts posted per ${granularity} from ${posted.startDay} to ${posted.endDay}, paired with average collector polls per day.`}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Y gridlines */}
          {yTicks.map((v) => {
            const y = yBar(v)
            return (
              <g key={v}>
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke={v === 0 ? 'var(--rule-strong)' : 'var(--rule)'}
                  strokeWidth={v === 0 ? 1 : 0.75}
                  strokeOpacity={v === 0 ? 1 : 0.55}
                />
                <text x={PAD_L - 7} y={y + 3.5} textAnchor="end" fontSize={10} fill="var(--ink-muted)">
                  {v}
                </text>
              </g>
            )
          })}

          <text x={PAD_L} y={BAR_TOP - 13} fontSize={10} fontWeight={600} fill="var(--ink-muted)">
            New alerts posted per {granularity}
          </text>

          {/* Stacked category bars (bottom to top: info, caution, danger, closure) */}
          {buckets.map((b, i) => {
            const x = xCenter(i) - barW / 2
            const isHov = hoverIdx === i
            let yCursor = BAR_TOP + BAR_H
            const segments = (['info', 'caution', 'danger', 'closure'] as const).map((k) => {
              const v = b[k]
              if (v <= 0) return null
              const h = (v / maxTotal) * BAR_H
              yCursor -= h
              return (
                <rect
                  key={k}
                  x={x}
                  y={yCursor}
                  width={barW}
                  height={h}
                  fill={`var(--cat-${k})`}
                  fillOpacity={b.isPartial ? 0.5 : isHov ? 1 : 0.9}
                />
              )
            })
            return (
              <g key={b.key}>
                {segments}
                {granularity === 'month' && b.total > 0 && (
                  <text
                    x={xCenter(i)}
                    y={yCursor - 5}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill="var(--ink-muted)"
                    className="font-mono"
                  >
                    {b.total}
                    {b.isPartial ? '*' : ''}
                  </text>
                )}
                {isHov && (
                  <rect
                    x={x - 1}
                    y={BAR_TOP}
                    width={barW + 2}
                    height={BAR_H}
                    fill="none"
                    stroke="var(--ink)"
                    strokeWidth={1.2}
                    pointerEvents="none"
                  />
                )}
              </g>
            )
          })}

          {/* Editorial callouts for top multi-park spike days */}
          {annotations.map((a) => {
            const labelY = Math.max(BAR_TOP + 12, a.y - 10)
            const dx = a.align === 'start' ? 12 : -12
            return (
              <g key={a.text} pointerEvents="none">
                <line
                  x1={a.x}
                  y1={Math.max(BAR_TOP + 14, a.y - 2)}
                  x2={a.x + dx * 0.7}
                  y2={labelY}
                  stroke="var(--ink-muted)"
                  strokeWidth={0.9}
                />
                <text
                  x={a.x + dx}
                  y={labelY + 3}
                  textAnchor={a.align}
                  fontSize={10}
                  fontWeight={600}
                  fill="var(--ink)"
                  style={{ paintOrder: 'stroke', stroke: 'var(--surface)', strokeWidth: 3 }}
                >
                  {a.text}
                </text>
              </g>
            )
          })}

          {/* Track 2: Average collector polls per day */}
          <text x={PAD_L} y={COV_TOP - 7} fontSize={10} fontWeight={600} fill="var(--ink-muted)">
            Collector polls per day (average)
          </text>
          <line
            x1={PAD_L}
            x2={W - PAD_R}
            y1={COV_TOP + COV_H}
            y2={COV_TOP + COV_H}
            stroke="var(--rule)"
            strokeDasharray="2 3"
            strokeWidth={1}
          />
          {hasLoggedPolls && (
            <text x={PAD_L - 7} y={COV_TOP + 7} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)">
              {Math.round(maxPollMean)}
            </text>
          )}
          <text x={PAD_L - 7} y={COV_TOP + COV_H + 3} textAnchor="end" fontSize={9.5} fill="var(--ink-muted)">
            0
          </text>

          {buckets.map((b, i) => {
            if (b.pollMean === null || b.pollMean <= 0) return null
            const h = (b.pollMean / maxPollMean) * COV_H
            const isEra2 = b.pollEra === 'era2' || b.pollEra === 'mixed'
            return (
              <rect
                key={`cov-${b.key}`}
                x={xCenter(i) - barW / 2}
                y={COV_TOP + COV_H - h}
                width={barW}
                height={h}
                fill={isEra2 ? 'var(--band-accent)' : 'var(--viz-neutral)'}
                fillOpacity={hoverIdx === i ? 1 : 0.72}
              >
                <title>
                  {b.label}: ~{Math.round(b.pollMean)} polls/day ({b.pollOk} completed across {b.pollDays} logged day{b.pollDays === 1 ? '' : 's'})
                </title>
              </rect>
            )
          })}

          {/* Shared X-axis labels */}
          {xLabels.map((t) => (
            <text key={t.i} x={xCenter(t.i)} y={COV_TOP + COV_H + 16} textAnchor="middle" fontSize={10} fill="var(--ink-muted)">
              {t.label}
            </text>
          ))}

          {/* Full-height invisible hover targets */}
          {buckets.map((b, i) => (
            <rect
              key={`hit-${b.key}`}
              x={PAD_L + i * slotW}
              y={BAR_TOP}
              width={slotW}
              height={COV_TOP + COV_H - BAR_TOP}
              fill="transparent"
              onMouseEnter={() => setHoverIdx(i)}
            />
          ))}
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          {STACK_KEYS.map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0" style={{ background: `var(--cat-${k})` }} aria-hidden="true" />
              {STACK_LABELS[k]}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 bg-[var(--viz-neutral)] opacity-75" aria-hidden="true" />
            GitHub cron
          </span>
          {hasEra2Polls && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 shrink-0 bg-band-accent" aria-hidden="true" />
              15-min Era 2
            </span>
          )}
          <span>Gaps = no log</span>
        </div>
      </div>

      <details className="mt-3 border-t border-rule pt-2 text-xs text-ink-muted">
        <summary className="font-mono text-[0.72rem] hover:text-ink">Notes on dates and polling</summary>
        <p className="mt-1.5 max-w-2xl leading-relaxed">
          Bars count new alerts by the day NPS dated them (or first sighting if later), starting{' '}
          {formatDayKey(posted.startDay).replace(/^\w+, /, '')}. {fmt(posted.preRecordCount)} alerts were already live
          before recording started and are excluded here. Polling logs begin March 5, 2026; dotted gaps have no run log
          rather than zero polls. Faded final bar is still in progress. Because Era 1 slowed from ~24 polls/day in March
          to ~2/day in early December, very brief same-day alerts were more likely to be missed late in the year.
        </p>
      </details>
    </div>
  )
}
