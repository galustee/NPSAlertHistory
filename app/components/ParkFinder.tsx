'use client'

import ParkCombobox, { type ParkOption } from '@/app/components/ParkCombobox'

/** Type a park name and go to its page. Falls back to a search of the parks list. */
export default function ParkFinder({ parks }: { parks: ParkOption[] }) {
  return (
    <form action="/parks" role="search" className="flex w-full gap-2">
      <label htmlFor="park-q" className="sr-only">
        Find a park
      </label>
      <ParkCombobox
        id="park-q"
        name="q"
        parks={parks}
        placeholder="Find a park"
        inputClassName="field-control min-h-11 !border-ink-muted bg-surface text-base"
        navigateOnSelect
      />
      <button type="submit" className="btn-primary min-h-11 px-5">
        Go
      </button>
    </form>
  )
}
