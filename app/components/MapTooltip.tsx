/** A park's name and count, above its circle on a map. */
export default function MapTooltip({
  park,
  view,
}: {
  park: { name: string; states?: string; count: number; x: number; y: number }
  view: { x: number; y: number; w: number; h: number }
}) {
  const left = ((park.x - view.x) / view.w) * 100
  const top = ((park.y - view.y) / view.h) * 100
  const shift = left < 20 ? '-0.5rem' : left > 80 ? 'calc(-100% + 0.5rem)' : '-50%'
  return (
    <div
      className="pointer-events-none absolute z-10 whitespace-nowrap border border-rule-strong bg-surface px-2.5 py-1 text-sm"
      style={{ left: `${left}%`, top: `${Math.max(top, 9)}%`, transform: `translate(${shift}, calc(-100% - 0.9rem))` }}
    >
      <span className="font-semibold">{park.name}</span>{' '}
      <span className="text-ink-muted">
        {park.count} {park.count === 1 ? 'alert' : 'alerts'}
      </span>
    </div>
  )
}
