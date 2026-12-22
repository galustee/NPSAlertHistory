import { causeLabel, type CauseKey } from '@/lib/causes'

/** The same square the year chart is built from. */
export default function CauseMark({ cause, className = '' }: { cause: CauseKey; className?: string }) {
  return (
    <span
      className={`inline-block h-[0.6em] w-[0.6em] shrink-0 ${className}`}
      style={{ background: `var(--cause-${cause})` }}
      title={causeLabel(cause)}
    >
      <span className="sr-only">{causeLabel(cause)}. </span>
    </span>
  )
}
