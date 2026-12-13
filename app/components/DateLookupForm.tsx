import { RECORD_START_DAY } from '@/lib/timeline'
/** A plain GET form; /parks/[code]/on turns it into a date URL. */
export default function DateLookupForm({ parkCode, from = '', to = '' }: { parkCode: string; from?: string; to?: string }) {
  const field = 'mt-1 block min-h-11 sm:min-h-0 rounded-none border border-rule-strong bg-paper-raised px-2 py-1.5 text-base text-ink'
  return (
    <form method="get" action={`/parks/${parkCode}/on`} className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-medium">
        From
        <input type="date" name="from" required defaultValue={from} min={RECORD_START_DAY} className={field} />
      </label>
      <label className="text-sm font-medium">
        To <span className="font-normal text-ink-muted">(optional)</span>
        <input type="date" name="to" defaultValue={to} min={RECORD_START_DAY} className={field} />
      </label>
      <button type="submit" className="min-h-11 bg-band px-4 py-2 font-semibold text-band-ink sm:min-h-0">
        Look up
      </button>
    </form>
  )
}
