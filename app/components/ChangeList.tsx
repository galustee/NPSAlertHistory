import DiffText from '@/app/components/DiffText'
import { Body, COLUMNS, Entry, EntryHeading, Foot, ParkLinks, TitleLink } from '@/app/components/Notice'
import Section from '@/app/components/Section'
import { categoryName } from '@/lib/categories'
import { causeOf } from '@/lib/causes'
import { alertPath } from '@/lib/paths'
import type { ChangeWithPark } from '@/lib/queries'
import { dayKey, formatDayKey } from '@/lib/time'
import { diffExcerpt, wordDiff } from '@/lib/word-diff'

interface GroupedChange {
  primary: ChangeWithPark
  extraParks: { code: string; name: string; alertId: string }[]
}

/** Collapse identical cross-posted alerts captured on the same day (e.g. Golden Gate + Fort Point). */
function groupIdenticalInDay(items: ChangeWithPark[]): GroupedChange[] {
  const byKey = new Map<string, GroupedChange>()
  const out: GroupedChange[] = []
  for (const item of items) {
    const sig = [
      item.kind,
      item.row.category ?? '',
      item.row.title.trim(),
      (item.row.description ?? '').trim(),
      item.previous?.title.trim() ?? '',
      (item.previous?.description ?? '').trim(),
    ].join('\u0000')
    const existing = byKey.get(sig)
    if (existing && existing.primary.park.code !== item.park.code) {
      if (!existing.extraParks.some((p) => p.code === item.park.code)) {
        existing.extraParks.push({ code: item.park.code, name: item.park.name, alertId: item.row.nps_alert_id })
      }
    } else {
      const entry: GroupedChange = { primary: item, extraParks: [] }
      byKey.set(sig, entry)
      out.push(entry)
    }
  }
  return out
}

/** Alerts in full, by the day they were captured. */
export default function ChangeList({ changes }: { changes: ChangeWithPark[] }) {
  const days: { key: string; items: ChangeWithPark[] }[] = []
  for (const c of changes) {
    const key = dayKey(c.row.fetched_at)
    const last = days[days.length - 1]
    if (last?.key === key) last.items.push(c)
    else days.push({ key, items: [c] })
  }
  return days.map((day) => (
    <Section key={day.key} id={`day-${day.key}`} title={formatDayKey(day.key).replace(/, \d{4}$/, '')}>
      <ul className={COLUMNS}>
        {groupIdenticalInDay(day.items).map((g) => (
          <Item key={g.primary.row.id} group={g} />
        ))}
      </ul>
    </Section>
  ))
}

function Item({ group }: { group: GroupedChange }) {
  const { kind, row, previous, park } = group.primary
  const before = kind === 'edited' ? previous : undefined
  const text = row.description ?? ''
  return (
    <Entry>
      <EntryHeading as="h3" cause={causeOf(row.title, row.description)}>
        <ParkLinks parks={[park, ...group.extraParks]} />
      </EntryHeading>
      <TitleLink href={alertPath(park.code, row.nps_alert_id, row.title)}>
        {before && before.title !== row.title ? <DiffText segments={wordDiff(before.title, row.title)} /> : row.title}
      </TitleLink>
      {text && <Body>{before ? <DiffText segments={diffExcerpt(wordDiff(before.description ?? '', text))} /> : text}</Body>}
      {before && before.category !== row.category ? (
        <p className="text-sm">
          <del className="diff-del">{categoryName(before.category)}</del>{' '}
          <ins className="diff-add">{categoryName(row.category)}</ins>
        </p>
      ) : (
        <Foot category={row.category} />
      )}
    </Entry>
  )
}
