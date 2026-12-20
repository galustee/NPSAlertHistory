'use client'

import { useMemo, useRef, useState } from 'react'
import {
  filterPostedExplorer,
  type MainCategory,
  type PostedExplorerData,
  type PostedSeries,
} from '@/lib/data-science'
import type { DailyCoverage } from '@/lib/coverage'
import type { ShockwaveEvent } from '@/lib/analytics'
import { formatDayKey } from '@/lib/time'
import PostedSlicePanel from '@/app/components/PostedSlicePanel'
import { useTrendsFilter } from '@/app/components/TrendsFilterContext'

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
 * Alerts posted: honest stacked new alerts per week or month (never guessing
 * unknown Era 1 removal dates), paired directly above the logged polling rate
 * so readers can see exactly where observation density changed.
 */
export default function ActiveStockChart({
  posted,
  coverage,
  shockwaves = [],
  postedExplorer,
  allParkCoords = [],
}: {
  posted: PostedSeries
  coverage: DailyCoverage[]
  shockwaves?: ShockwaveEvent[]
  postedExplorer?: PostedExplorerData
  allParkCoords?: { code: string; x: number; y: number }[]
}) {
  const filter = useTrendsFilter()
  const [granularity, setGranularity] = useState<'week' | 'month'>('week')
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [localFrom, setLocalFrom] = useState<string | null>(null)
  const [localTo, setLocalTo] = useState<string | null>(null)
  const [localCat, setLocalCat] = useState<MainCategory | null>(null)
  const [localPark, setLocalPark] = useState<string | null>(null)
  const [inspectOpen, setInspectOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  // Drag-brush state (mouse drag selects a range; single click/tap isolates one bar).
  const svgRef = useRef<SVGSVGElement | null>(null)
  const [dragStartIdx, setDragStartIdx] = useState<number | null>(null)
  const [dragEndIdx, setDragEndIdx] = useState<number | null>(null)

  const fromDay = filter ? filter.from : localFrom
  const toDay = filter ? filter.to : localTo
  const activeCat = filter ? filter.cat : localCat
  const pinnedPark = filter ? filter.park : localPark

  const setRange = filter
    ? filter.setRange
    : (f: string | null, t: string | null) => {
        setLocalFrom(f)
        setLocalTo(t)
      }
  const toggleCat = filter
    ? filter.toggleCat
    : (c: MainCategory) => setLocalCat((prev) => (prev === c ? null : c))
  const setPark = filter ? filter.setPark : setLocalPark
  const clearAll = filter
    ? filter.clearAll
    : () => {
        setLocalFrom(null)
        setLocalTo(null)
        setLocalCat(null)
        setLocalPark(null)
      }

  const hasFilter = Boolean(fromDay || toDay || activeCat || pinnedPark)
  const showSlicePanel = Boolean(postedExplorer && (hasFilter || inspectOpen))

  const covByDay = useMemo(() => new Map(coverage.map((c) => [c.day, c])), [coverage])

  // Per-bucket counts for the currently pinned park so national context stays visible underneath.
  const parkByBucket = useMemo(() => {
    if (!pinnedPark || !postedExplorer) return null
    const map = new Map<string, { closure: number; danger: number; caution: number; info: number }>()
    for (const [parkIdx, , day, catIdx] of postedExplorer.items) {
      const p = postedExplorer.parks[parkIdx]
      if (!p || p.code !== pinnedPark) continue
      const k = granularity === 'month' ? day.slice(0, 7) : mondayOf(day)
      const entry = map.get(k) ?? { closure: 0, danger: 0, caution: 0, info: 0 }
      const cat = STACK_KEYS[catIdx]
      if (cat) entry[cat]++
      map.set(k, entry)
    }
    return map
  }, [pinnedPark, postedExplorer, granularity])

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

  const sliceResult = useMemo(() => {
    if (!postedExplorer || !showSlicePanel) return null
    return filterPostedExplorer(postedExplorer, {
      from: fromDay,
      to: toDay,
      cat: activeCat,
      park: pinnedPark,
    })
  }, [postedExplorer, showSlicePanel, fromDay, toDay, activeCat, pinnedPark])

  const pinnedParkName = useMemo(() => {
    if (!pinnedPark || !postedExplorer) return null
    return postedExplorer.parks.find((p) => p.code === pinnedPark)?.name ?? null
  }, [pinnedPark, postedExplorer])

  const isBucketSelected = (b: Bucket) => {
    if (!fromDay && !toDay) return false
    const f = fromDay ?? '0000-01-01'
    const t = toDay ?? '9999-12-31'
    return b.endDay >= f && b.startDay <= t
  }

  const brushIdxRange = useMemo<[number, number] | null>(() => {
    if (dragStartIdx !== null && dragEndIdx !== null) {
      return [Math.min(dragStartIdx, dragEndIdx), Math.max(dragStartIdx, dragEndIdx)]
    }
    if (!fromDay && !toDay) return null
    let lo = -1
    let hi = -1
    buckets.forEach((b, i) => {
      if (isBucketSelected(b)) {
        if (lo === -1) lo = i
        hi = i
      }
    })
    return lo >= 0 ? [lo, hi] : null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dragStartIdx, dragEndIdx, fromDay, toDay, buckets])

  const bucketIdxFromClientX = (clientX: number): number => {
    const svg = svgRef.current
    if (!svg || n === 0) return 0
    const rect = svg.getBoundingClientRect()
    const svgX = ((clientX - rect.left) / Math.max(1, rect.width)) * W
    const raw = Math.floor((svgX - PAD_L) / slotW)
    return Math.max(0, Math.min(n - 1, raw))
  }

  const handlePlotPointerDown = (e: React.PointerEvent<SVGRectElement>) => {
    if (e.pointerType !== 'mouse' || e.button !== 0 || n === 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const idx = bucketIdxFromClientX(e.clientX)
    setDragStartIdx(idx)
    setDragEndIdx(idx)
  }

  const handlePlotPointerMove = (e: React.PointerEvent<SVGRectElement>) => {
    const idx = bucketIdxFromClientX(e.clientX)
    setHoverIdx(idx)
    if (dragStartIdx !== null) {
      setDragEndIdx(idx)
    }
  }

  const handlePlotPointerUp = (e: React.PointerEvent<SVGRectElement>) => {
    if (dragStartIdx === null) return
    const endIdx = dragEndIdx ?? dragStartIdx
    const lo = Math.min(dragStartIdx, endIdx)
    const hi = Math.max(dragStartIdx, endIdx)
    setDragStartIdx(null)
    setDragEndIdx(null)
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId)
    }
    const nextFrom = buckets[lo]?.startDay ?? null
    const nextTo = buckets[hi]?.endDay ?? null
    if (!nextFrom || !nextTo) return
    if (lo === hi && fromDay === nextFrom && toDay === nextTo) {
      setRange(null, null)
    } else {
      setRange(nextFrom, nextTo)
    }
  }

  const handleTapBucket = (i: number) => {
    const b = buckets[i]
    if (!b) return
    if (fromDay === b.startDay && toDay === b.endDay) {
      setRange(null, null)
    } else {
      setRange(b.startDay, b.endDay)
    }
  }

  const handleCopyLink = () => {
    const url = filter ? filter.shareUrl() : typeof window !== 'undefined' ? window.location.href : ''
    if (!url || typeof navigator === 'undefined' || !navigator.clipboard) return
    navigator.clipboard.writeText(url).then(() => {
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    }).catch(() => {})
  }

  const rangeLabel = fromDay || toDay
    ? fromDay && toDay
      ? fromDay === toDay
        ? formatShortDate(fromDay)
        : `${formatShortDate(fromDay)}–${formatShortDate(toDay)}`
      : fromDay
        ? `From ${formatShortDate(fromDay)}`
        : `Through ${formatShortDate(toDay!)}`
    : null

  const hovered = hoverIdx !== null ? buckets[hoverIdx] ?? null : null

  return (
    <div>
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

        <div className="flex flex-wrap items-center gap-2">
          {postedExplorer && (
            <button
              type="button"
              aria-pressed={showSlicePanel}
              onClick={() => {
                if (hasFilter) {
                  clearAll()
                  setInspectOpen(false)
                } else {
                  setInspectOpen((prev) => !prev)
                }
              }}
              className={`cursor-pointer border px-2.5 py-1 text-xs font-medium transition-colors ${
                showSlicePanel
                  ? 'border-band bg-band text-band-ink'
                  : 'border-rule bg-paper text-ink-muted hover:text-ink'
              }`}
            >
              {hasFilter ? 'Reset filter' : 'Inspect alerts'}
            </button>
          )}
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
      </div>

      <div className="overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full min-w-[600px] select-none"
          role="img"
          aria-label={`Stacked bar chart of new NPS alerts posted per ${granularity} from ${posted.startDay} to ${posted.endDay}, paired with average collector polls per day.`}
          onMouseLeave={() => {
            if (dragStartIdx === null) setHoverIdx(null)
          }}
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

          {/* Active or in-progress brush range background band */}
          {brushIdxRange && (
            <rect
              x={PAD_L + brushIdxRange[0] * slotW}
              y={BAR_TOP}
              width={(brushIdxRange[1] - brushIdxRange[0] + 1) * slotW}
              height={COV_TOP + COV_H - BAR_TOP}
              fill="var(--band-accent)"
              fillOpacity={dragStartIdx !== null ? 0.22 : 0.14}
              stroke="var(--band-accent)"
              strokeWidth={1}
              strokeOpacity={0.65}
              pointerEvents="none"
            />
          )}

          {/* Stacked category bars (bottom to top: info, caution, danger, closure) */}
          {buckets.map((b, i) => {
            const x = xCenter(i) - barW / 2
            const isHov = hoverIdx === i
            const inRange = !brushIdxRange || (i >= brushIdxRange[0] && i <= brushIdxRange[1])
            const parkBucket = parkByBucket ? parkByBucket.get(b.key) ?? null : null
            let yCursor = BAR_TOP + BAR_H
            const segments = (['info', 'caution', 'danger', 'closure'] as const).map((k) => {
              const v = b[k]
              if (v <= 0) return null
              const h = (v / maxTotal) * BAR_H
              yCursor -= h
              const catMatch = !activeCat || activeCat === k
              const opacity = parkByBucket
                ? 0.14
                : !inRange
                  ? 0.22
                  : !catMatch
                    ? 0.16
                    : b.isPartial
                      ? 0.5
                      : isHov
                        ? 1
                        : 0.9
              return (
                <rect
                  key={k}
                  x={x}
                  y={yCursor}
                  width={barW}
                  height={h}
                  fill={`var(--cat-${k})`}
                  fillOpacity={opacity}
                />
              )
            })

            let yParkCursor = BAR_TOP + BAR_H
            const parkSegments = parkBucket
              ? (['info', 'caution', 'danger', 'closure'] as const).map((k) => {
                  const v = parkBucket[k]
                  if (v <= 0 || (activeCat && activeCat !== k)) return null
                  const h = Math.max(2, (v / maxTotal) * BAR_H)
                  yParkCursor -= h
                  return (
                    <rect
                      key={`pk-${k}`}
                      x={x}
                      y={yParkCursor}
                      width={barW}
                      height={h}
                      fill={`var(--cat-${k})`}
                      fillOpacity={inRange ? 1 : 0.35}
                    />
                  )
                })
              : null

            return (
              <g key={b.key}>
                {segments}
                {parkSegments}
                {granularity === 'month' && b.total > 0 && (
                  <text
                    x={xCenter(i)}
                    y={yCursor - 5}
                    textAnchor="middle"
                    fontSize={9.5}
                    fill="var(--ink-muted)"
                    fillOpacity={inRange ? 1 : 0.4}
                    className="font-mono"
                  >
                    {b.total}
                    {b.isPartial ? '*' : ''}
                  </text>
                )}
                {isHov && dragStartIdx === null && (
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
                  style={{ paintOrder: 'stroke', stroke: 'var(--paper)', strokeWidth: 3 }}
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

          {/* Full-height interactive brush & tap hit surface */}
          <rect
            x={PAD_L}
            y={BAR_TOP}
            width={PLOT_W}
            height={COV_TOP + COV_H - BAR_TOP}
            fill="transparent"
            className="cursor-crosshair"
            onPointerDown={handlePlotPointerDown}
            onPointerMove={handlePlotPointerMove}
            onPointerUp={handlePlotPointerUp}
            onClick={(e) => {
              // Touch taps (pointerType !== 'mouse') bypass drag capture and toggle the tapped bar.
              const native = e.nativeEvent as PointerEvent
              if (native.pointerType === 'mouse') return
              handleTapBucket(bucketIdxFromClientX(e.clientX))
            }}
          />
        </svg>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.7rem] text-ink-muted">
        <div role="group" aria-label="Filter by category" className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {STACK_KEYS.map((k) => {
            const isSel = activeCat === k
            const isDim = activeCat !== null && !isSel
            return (
              <button
                key={k}
                type="button"
                aria-pressed={isSel}
                onClick={() => toggleCat(k)}
                className={`inline-flex cursor-pointer items-center gap-1.5 transition-opacity hover:text-ink ${
                  isSel ? 'font-semibold text-ink underline decoration-2 underline-offset-2' : isDim ? 'opacity-45 hover:opacity-100' : ''
                }`}
              >
                <span className="h-2.5 w-2.5 shrink-0" style={{ background: `var(--cat-${k})` }} aria-hidden="true" />
                {STACK_LABELS[k]}
              </button>
            )
          })}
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

      {showSlicePanel && sliceResult && (
        <PostedSlicePanel
          result={sliceResult}
          allParkCoords={allParkCoords}
          rangeLabel={rangeLabel}
          activeCat={activeCat}
          pinnedPark={pinnedPark}
          pinnedParkName={pinnedParkName}
          onSelectPark={setPark}
          onClear={() => {
            clearAll()
            setInspectOpen(false)
          }}
          onCopyLink={handleCopyLink}
          copied={copied}
        />
      )}

      <details className="mt-3 border-t border-rule pt-2 text-xs text-ink-muted">
        <summary className="font-mono text-[0.72rem] hover:text-ink">Notes</summary>
        <p className="mt-1.5 max-w-2xl leading-relaxed">
          Dated by NPS last-indexed day (or first capture if later), starting{' '}
          {formatDayKey(posted.startDay).replace(/^\w+, /, '')}. {fmt(posted.preRecordCount)} alerts already live before
          collection began are excluded. Polling logs start Mar 5, 2026; dotted gaps indicate missing logs, not zero
          polls. Faded final bar is incomplete.
        </p>
      </details>
    </div>
  )
}
