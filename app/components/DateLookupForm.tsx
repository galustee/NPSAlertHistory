/** A plain GET form; /parks/[code]/on turns it into a date URL. */
export default function DateLookupForm({ parkCode, from = '', to = '' }: { parkCode: string; from?: string; to?: string }) {
  const field = 'mt-1 block rounded-none border border-rule-strong bg-paper-raised px-2 py-1.5 text-base text-ink'
  return (
    <form method="get" action={`/parks/${parkCode}/on`} className="flex flex-wrap items-end gap-3">
      <label className="text-sm font-medium">
        From
        <input type="date" name="from" required defaultValue={from} min="2026-01-03" className={field} />
      </label>
      <label className="text-sm font-medium">
        To <span className="font-normal text-ink-muted">(optional)</span>
        <input type="date" name="to" defaultValue={to} min="2026-01-03" className={field} />
      </label>
      <button type="submit" className="bg-band px-4 py-2 font-semibold text-band-ink">
        Look up
      </button>
    </form>
  )
}
