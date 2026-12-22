import { RECORD_START_DAY } from '@/lib/timeline'

/** A plain GET form; /parks/[code]/on turns it into a date URL. */
export default function DateLookupForm({ parkCode, from = '', to = '' }: { parkCode: string; from?: string; to?: string }) {
  const today = new Date().toISOString().slice(0, 10)
  const field = 'border-b border-black bg-transparent py-0.5 font-normal'
  return (
    <form method="get" action={`/parks/${parkCode}/on`} className="flex flex-wrap items-baseline gap-x-4 gap-y-3 font-bold">
      <label>
        From <input type="date" name="from" required defaultValue={from} min={RECORD_START_DAY} max={today} className={field} />
      </label>
      <label>
        to <input type="date" name="to" defaultValue={to} min={RECORD_START_DAY} max={today} className={field} />
      </label>
      <button type="submit" className="btn-primary">
        Show alerts
      </button>
    </form>
  )
}
