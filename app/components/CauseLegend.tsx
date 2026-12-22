import CauseMark from '@/app/components/CauseMark'
import { causeLabel } from '@/lib/causes'
import { STACK } from '@/lib/year'

/** What each colour stands for. */
export default function CauseLegend({ className }: { className: string }) {
  return (
    <ul className={`text-sm ${className}`}>
      {STACK.map((c) => (
        <li key={c} className="flex items-baseline gap-2 whitespace-nowrap">
          <CauseMark cause={c} />
          <span aria-hidden="true">{causeLabel(c)}</span>
        </li>
      ))}
    </ul>
  )
}
