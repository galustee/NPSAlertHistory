import { formatInstant, formatNpsDate, npsDateIso, DEFAULT_TIME_ZONE } from '@/lib/time'

type Props =
  | {
      /** An NPS lastIndexedDate: a date with no time of day. */
      kind: 'nps'
      value: string
      label?: string
      className?: string
    }
  | {
      /** A moment Landlog's collector observed. */
      kind: 'seen'
      value: string
      label?: string
      timeZone?: string | null
      className?: string
    }

const NPS_NOTE =
  'The date NPS gives for this alert. NPS publishes a date only, with no time of day.'
const SEEN_NOTE =
  "When Landlog's collector first captured this. The change was made at or before this time."

/**
 * The one way the site shows a date or time, at the precision it really has.
 * NPS dates never get a time; observed times always carry a time zone.
 */
export default function Timestamp(props: Props) {
  if (props.kind === 'nps') {
    return (
      <span className={props.className} title={NPS_NOTE}>
        {prefix(props.label, 'NPS date')}
        <time dateTime={npsDateIso(props.value)}>{formatNpsDate(props.value)}</time>
      </span>
    )
  }
  const tz = props.timeZone || DEFAULT_TIME_ZONE
  return (
    <span className={`whitespace-nowrap ${props.className ?? ""}`} title={SEEN_NOTE}>
      {prefix(props.label, 'First seen')}
      <time dateTime={new Date(props.value).toISOString()}>{formatInstant(props.value, tz)}</time>
    </span>
  )
}

function prefix(label: string | undefined, fallback: string): string {
  const text = label ?? fallback
  return text ? text + ' ' : ''
}
