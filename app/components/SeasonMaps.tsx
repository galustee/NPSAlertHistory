import type { Topic } from '@/app/components/TopicExplorer'

const W = 975
const H = 610
const SEASONS = [
  { label: 'Winter', months: ['12', '01', '02'] },
  { label: 'Spring', months: ['03', '04', '05'] },
  { label: 'Summer', months: ['06', '07', '08'] },
  { label: 'Fall', months: ['09', '10', '11'] },
]
const TOPICS: [string, string][] = [
  ['Snow', 'var(--viz-down)'],
  ['Ice', 'var(--viz-down)'],
  ['Flooding', 'var(--viz-down)'],
  ['Fire', 'var(--viz-up)'],
  ['Heat', 'var(--viz-up)'],
]

/** One small map per topic and season, so a year of weather reads left to right. */
export default function SeasonMaps({ topics, months }: { topics: Topic[]; months: string[] }) {
  const rows = TOPICS.flatMap(([label, color]) => {
    const topic = topics.find((t) => t.label === label && t.total > 0)
    if (!topic) return []
    const seasons = SEASONS.map((s) => {
      const parks = topic.parks
        .map((p) => ({ ...p, count: p.byMonth.reduce((n, v, i) => (s.months.includes(months[i].slice(5)) ? n + v : n), 0) }))
        .filter((p) => p.count > 0)
      return { label: s.label, parks, alerts: parks.reduce((n, p) => n + p.count, 0) }
    })
    const max = Math.max(1, ...seasons.flatMap((s) => s.parks.map((p) => p.count)))
    return [{ label, color, seasons, max }]
  })

  return (
    <div className="space-y-8 md:space-y-3">
      {rows.map((row, i) => (
        <div key={row.label} className="grid grid-cols-2 gap-x-6 gap-y-3 md:grid-cols-[5.5rem_repeat(4,minmax(0,1fr))] md:items-center">
          <h3 className="col-span-2 font-semibold md:col-span-1">{row.label}</h3>
          {row.seasons.map((s) => (
            <figure key={s.label}>
              <figcaption className={`text-sm ${i === 0 ? '' : 'md:hidden'}`}>{s.label}</figcaption>
              <svg viewBox={`0 0 ${W} ${H}`} className="block w-full overflow-visible" role="img" aria-label={`${row.label}, ${s.label.toLowerCase()}: ${s.alerts} alerts at ${s.parks.length} parks`}>
                <image href="/maps/us-albers.svg" x={0} y={0} width={W} height={H} />
                {s.parks.map(
                  (p) =>
                    p.x !== null &&
                    p.y !== null && (
                      <circle key={p.code} cx={p.x} cy={p.y} r={Math.max(10, Math.sqrt(p.count / row.max) * 32)} fill={row.color} fillOpacity={0.7} stroke="var(--paper)" strokeWidth={2}>
                        <title>{`${p.name}: ${p.count}`}</title>
                      </circle>
                    )
                )}
              </svg>
              <p className="text-sm text-ink-muted">
                {s.alerts > 0 ? `${s.alerts} at ${s.parks.length} ${s.parks.length === 1 ? 'park' : 'parks'}` : 'None'}
              </p>
            </figure>
          ))}
        </div>
      ))}
    </div>
  )
}
