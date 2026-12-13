import { formatDayKey } from '@/lib/time'

/**
 * One small column chart: a count per week. Server-rendered SVG; each column
 * has a native tooltip and the figure has a text summary for screen readers.
 */
export default function WeeklyBars({
  weeks,
  counts,
  color,
  label,
  max,
  unit = 'new alerts',
}: {
  weeks: string[]
  counts: number[]
  color: string
  label: string
  max: number
  unit?: string
}) {
  const W = 600
  const H = 120
  const top = 18
  const bottom = 22
  const n = weeks.length
  const slot = W / Math.max(n, 1)
  const barW = Math.max(1, slot - 2)
  const y = (v: number) => H - bottom - ((H - bottom - top) * v) / Math.max(max, 1)
  const total = counts.reduce((a, b) => a + b, 0)
  const peak = counts.reduce((best, v, i) => (v > counts[best] ? i : best), 0)
  const monthTicks = weeks
    .map((w, i) => ({ w, i }))
    .filter(({ w }, idx, arr) => idx === 0 || w.slice(0, 7) !== arr[idx - 1].w.slice(0, 7))
    .filter((_, idx, arr) => idx % 2 === 0 && idx < arr.length - 1)

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block h-auto w-full"
      role="img"
      aria-label={`${label}: ${total} ${unit} over ${n} weeks; busiest week of ${formatDayKey(weeks[peak] ?? '')} with ${counts[peak] ?? 0}.`}
    >
      <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--rule-strong)" strokeWidth={1} />
      <text x={0} y={13} fontSize={14} fill="var(--ink-muted)">
        {max}
      </text>
      <line x1={24} x2={W} y1={top} y2={top} stroke="var(--rule)" strokeWidth={1} strokeDasharray="2 3" />
      {counts.map((v, i) => (
        <g key={weeks[i]} className="[&:hover>rect:last-child]:opacity-70">
          <title>{`Week of ${formatDayKey(weeks[i])}: ${v}`}</title>
          <rect x={i * slot} y={top} width={slot} height={H - bottom - top} fill="transparent" />
          {v > 0 && (
            <rect x={i * slot + 1} y={y(v)} width={barW} height={H - bottom - y(v)} rx={Math.min(2, barW / 2)} fill={color} />
          )}
        </g>
      ))}
      {monthTicks.map(({ w, i }) => (
        <text key={w} x={i * slot} y={H - 4} fontSize={14} fill="var(--ink-muted)">
          {new Date(w + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })}
        </text>
      ))}
    </svg>
  )
}
