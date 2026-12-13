import runs from '@/data/collector-runs.json'
import { RECORD_START_DAY } from '@/lib/timeline'
import { formatDayKey } from '@/lib/time'

const DAY_MS = 86_400_000

/**
 * Collector runs per day, from GitHub's run history of the polling workflow.
 * Days before GitHub's retained history are hatched: runs happened, but how
 * many is unknown.
 */
export default function CoverageStrip() {
  const data = runs as unknown as { first: string; last: string; runs: Record<string, [number, number]> }
  const start = Date.parse(RECORD_START_DAY + 'T12:00:00Z')
  const end = Date.parse(data.last + 'T12:00:00Z')
  const days = Math.round((end - start) / DAY_MS) + 1
  const W = 700
  const H = 110
  const top = 16
  const bottom = 20
  const slot = W / days
  const max = Math.max(...Object.values(data.runs).map(([ok, bad]) => ok + bad))
  const y = (v: number) => H - bottom - ((H - bottom - top) * v) / max
  const firstKnown = Math.round((Date.parse(data.first + 'T12:00:00Z') - start) / DAY_MS)
  const ticks: { i: number; label: string }[] = []
  for (let i = 0; i < days; i++) {
    const d = new Date(start + i * DAY_MS)
    if (d.getUTCDate() === 1 && d.getUTCMonth() % 2 === 0) ticks.push({ i, label: d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) })
  }
  const monthly = new Map<string, { runs: number; days: number }>()
  for (const [day, [ok, bad]] of Object.entries(data.runs)) {
    const m = monthly.get(day.slice(0, 7)) ?? { runs: 0, days: 0 }
    m.runs += ok + bad
    m.days++
    monthly.set(day.slice(0, 7), m)
  }

  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Collector runs per day from ${formatDayKey(data.first)} to ${formatDayKey(data.last)}; at most ${max} in a day. Monthly averages are in the table below.`}>
        <defs>
          <pattern id="hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2="4" stroke="var(--rule)" strokeWidth="1.5" />
          </pattern>
        </defs>
        <rect x={0} y={top} width={firstKnown * slot} height={H - bottom - top} fill="url(#hatch)" />
        <text x={4} y={top + 14} fontSize={12} fill="var(--ink-muted)">
          No run history
        </text>
        <line x1={0} x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--rule-strong)" />
        <text x={W} y={11} fontSize={12} textAnchor="end" fill="var(--ink-muted)">
          {max} runs
        </text>
        <line x1={0} x2={W} y1={top} y2={top} stroke="var(--rule)" strokeDasharray="2 3" />
        {Object.entries(data.runs).map(([day, [ok, bad]]) => {
          const i = Math.round((Date.parse(day + 'T12:00:00Z') - start) / DAY_MS)
          const v = ok + bad
          return (
            <rect key={day} x={i * slot} y={y(v)} width={Math.max(1, slot - 0.3)} height={H - bottom - y(v)} fill="var(--ink)">
              <title>{`${formatDayKey(day)}: ${v} runs${bad ? `, ${bad} failed` : ''}`}</title>
            </rect>
          )
        })}
        {ticks.map((t) => (
          <text key={t.i} x={t.i * slot} y={H - 5} fontSize={12} fill="var(--ink-muted)">
            {t.label}
          </text>
        ))}
      </svg>
      <details className="mt-2 text-sm">
        <summary>Runs per day by month</summary>
        <table className="mt-2 text-left tabular">
          <thead>
            <tr className="text-ink-muted">
              <th scope="col" className="pr-6 font-normal">Month</th>
              <th scope="col" className="text-right font-normal">Average runs per day</th>
            </tr>
          </thead>
          <tbody>
            {[...monthly.entries()].map(([m, v]) => (
              <tr key={m}>
                <th scope="row" className="pr-6 font-normal">{m}</th>
                <td className="text-right">{(v.runs / v.days).toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
