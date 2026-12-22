'use client'

import { useState } from 'react'
import type { Lane, LaneTick } from '@/lib/version-lanes'
import { formatInstant, formatInstantDay } from '@/lib/time'

/**
 * Interactive edit-magnitude seismograph: every recorded version on a time
 * axis, one lane per title. Tick height encodes log(1 + added + removed words);
 * tick color encodes the alert's category at that revision; cap dots mark
 * category transitions. Clicking any tick opens that version below.
 */
export default function VersionStrip({
  lanes,
  start,
  end,
  activeVersion = null,
  onSelectVersion,
}: {
  lanes: Lane[]
  start: string
  end: string
  activeVersion?: number | null
  onSelectVersion?: (n: number) => void
}) {
  const [hovered, setHovered] = useState<LaneTick | null>(null)

  const t0 = Date.parse(start)
  const t1 = Date.parse(end)
  const pct = (at: string) => `${(((Date.parse(at) - t0) / Math.max(1, t1 - t0)) * 100).toFixed(2)}%`
  const months: { at: string; label: string }[] = []
  const m = new Date(t0)
  m.setUTCDate(1)
  m.setUTCHours(12)
  if (m.getTime() < t0) m.setUTCMonth(m.getUTCMonth() + 1)
  while (m.getTime() < t1) {
    months.push({ at: m.toISOString(), label: m.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) })
    m.setUTCMonth(m.getUTCMonth() + 1)
  }
  const every = months.length > 8 ? 2 : 1
  const span = Math.max(1, t1 - t0)
  const clear = (at: string) => {
    const f = (Date.parse(at) - t0) / span
    return f > 0.16 && f < 0.84
  }

  const allTicks = lanes.flatMap((l) => l.ticks)
  const maxDelta = Math.max(1, ...allTicks.map((t) => t.added + t.removed))
  const maxLogDelta = Math.max(1, Math.log2(1 + maxDelta))
  const heightPx = (t: LaneTick) => {
    const delta = t.added + t.removed
    if (t.n === 1 && delta === 0) return 14
    const ratio = Math.log2(1 + delta) / maxLogDelta
    return Math.round(7 + ratio * 19)
  }
  const heightForDelta = (d: number) => Math.round(7 + (Math.log2(1 + Math.min(d, maxDelta)) / maxLogDelta) * 19)
  const refDeltas = maxDelta >= 50 ? [5, 25, maxDelta] : maxDelta >= 10 ? [2, maxDelta] : [maxDelta]

  const inspected = hovered ?? (activeVersion !== null ? allTicks.find((t) => t.n === activeVersion) ?? null : null)
  const hasCatChange = allTicks.some((t) => t.catChanged)

  return (
    <figure
      className="mb-6 border border-rule bg-surface p-4"
      aria-label={`Version history timeline with ${allTicks.length} versions across ${lanes.length} title lanes from ${formatInstantDay(start)} to ${formatInstantDay(end)}.`}
      onMouseLeave={() => setHovered(null)}
    >
      <div className="mb-3 flex min-h-6 flex-wrap items-center justify-between gap-2 border-b border-rule/70 pb-2 font-mono text-xs tabular" aria-live="polite">
        {inspected ? (
          <span className="flex flex-wrap items-center gap-x-2 text-ink">
            <strong className="font-semibold">v{inspected.n}</strong>
            <span className="text-ink-muted">{formatInstant(inspected.at)}</span>
            <span aria-hidden="true" className="text-ink-muted">·</span>
            <span>
              {inspected.n === 1 ? 'first recorded' : `+${inspected.added} −${inspected.removed}w`}
            </span>
            {inspected.catChanged && (
              <span className="font-semibold" style={{ color: 'var(--viz-up)' }}>· category changed</span>
            )}
          </span>
        ) : (
          <span className="text-ink-muted">
            {allTicks.length} versions · {formatInstantDay(start)} – {formatInstantDay(end)}
          </span>
        )}
        <div className="flex flex-wrap items-center gap-3 text-[0.68rem] text-ink-muted">
          <span className="inline-flex items-end gap-1.5" aria-hidden="true">
            {refDeltas.map((d) => (
              <span key={d} className="inline-flex items-end gap-0.5">
                <span className="inline-block w-[2px] bg-ink-muted/70" style={{ height: `${Math.min(18, Math.round(heightForDelta(d) * 0.72))}px` }} />
                <span>{d}w</span>
              </span>
            ))}
          </span>
          {hasCatChange && (
            <span className="inline-flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-full" style={{ background: 'var(--viz-up)' }} aria-hidden="true" />
              category change
            </span>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {lanes.map((lane) => (
          <div key={lane.label}>
            <div className="truncate text-sm font-medium" title={lane.titles.join('\n')}>
              {lane.label} <span className="font-normal text-ink-muted tabular">({lane.ticks.length})</span>
            </div>
            <div className="relative h-7 border-b border-rule">
              {lane.ticks.map((t) => {
                const isActive = activeVersion === t.n
                const isHov = hovered?.n === t.n
                const h = heightPx(t)
                const color = isActive || isHov ? 'var(--band-accent)' : `var(--cat-${t.category ?? 'other'})`
                return (
                  <a
                    key={t.n}
                    href={`#v${t.n}`}
                    tabIndex={-1}
                    onMouseEnter={() => setHovered(t)}
                    onClick={
                      onSelectVersion
                        ? (e) => {
                            e.preventDefault()
                            onSelectVersion(t.n)
                          }
                        : undefined
                    }
                    title={`Version ${t.n}, ${formatInstant(t.at)}${t.n > 1 ? ` (+${t.added} −${t.removed} words)` : ''}`}
                    className="group absolute bottom-0 flex h-7 w-3 -translate-x-1/2 flex-col items-center justify-end no-underline"
                    style={{ left: pct(t.at) }}
                  >
                    {t.catChanged && (
                      <span className="mb-0.5 block h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: 'var(--viz-up)' }} />
                    )}
                    <span
                      style={{ height: `${h}px`, background: color }}
                      className={`block transition-all ${
                        isActive || isHov ? 'w-1' : 'w-[2px] group-hover:w-1'
                      }`}
                    />
                  </a>
                )
              })}
            </div>
          </div>
        ))}
        <div className="relative h-5 text-xs text-ink-muted tabular" aria-hidden="true">
          <span className="absolute left-0 top-1">{formatInstantDay(start)}</span>
          <span className="absolute right-0 top-1">{formatInstantDay(end)}</span>
          {months.map((mo, i) =>
            i % every === 0 && clear(mo.at) ? (
              <span key={mo.at} className="absolute top-1 hidden -translate-x-1/2 sm:inline" style={{ left: pct(mo.at) }}>
                {mo.label}
              </span>
            ) : null
          )}
        </div>
      </div>
    </figure>
  )
}
