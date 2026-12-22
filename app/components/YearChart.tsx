'use client'

import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { STACK, type YearData, type YearTitles } from '@/lib/year'

/** Drawing units: each alert is an 8-unit square on a 10-unit grid. */
const CELL = 10
const MARK = 8

const longDay = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })

const plural = (n: number) => `${n} ${n === 1 ? 'alert' : 'alerts'}`

/**
 * Every alert of the year as one square, stacked on the day it was posted and
 * coloured by cause. The chart is also the way to move around: pointing reads
 * out the alert under the pointer, and clicking opens that day below.
 */
export default function YearChart({
  data,
  selected,
  chosen,
  children,
}: {
  data: YearData
  /** Days shown in full under the chart. */
  selected: string[]
  /** The day asked for, if any. */
  chosen: string | null
  /** Sits in the empty space above the squares. */
  children?: ReactNode
}) {
  const router = useRouter()
  const scroller = useRef<HTMLDivElement>(null)
  const [titles, setTitles] = useState<YearTitles | null>(null)
  const [at, setAt] = useState<{ i: number; row: number } | null>(null)
  const asked = useRef(false)

  const { days, counts, callouts } = data
  const totals = useMemo(() => counts.map((c) => c.reduce((a, b) => a + b, 0)), [counts])
  const rows = Math.max(30, ...totals)
  const width = days.length * CELL
  const height = rows * CELL

  // One dashed line per run of a cause in a day; the dashes are the squares.
  const paths = useMemo(() => {
    const d: string[] = STACK.map(() => '')
    counts.forEach((day, i) => {
      let y = 0
      day.forEach((n, k) => {
        if (n === 0) return
        d[k] += `M${i * CELL + CELL / 2} ${height - y * CELL}v-${n * CELL}`
        y += n
      })
    })
    return d
  }, [counts, height])

  const months = useMemo(
    () =>
      days.flatMap((d, i) =>
        d.endsWith('-01') || i === 0
          ? [{ i, label: new Date(d + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) }]
          : []
      ),
    [days]
  )

  // On a narrow screen the year scrolls sideways. It opens on January, or on the chosen day.
  useEffect(() => {
    const el = scroller.current
    if (!el || !chosen || el.scrollWidth <= el.clientWidth) return
    el.scrollLeft = (Math.max(0, days.indexOf(chosen)) / days.length) * el.scrollWidth - el.clientWidth / 2
  }, [days, chosen])

  const locate = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    const i = Math.min(days.length - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * days.length)))
    const row = Math.floor(((box.bottom - e.clientY) / box.height) * rows)
    return { i, row }
  }

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!asked.current) {
      asked.current = true
      fetch('/api/year')
        .then((r) => (r.ok ? r.json() : null))
        .then(setTitles)
        .catch(() => setTitles(null))
    }
    setAt(locate(e))
  }

  const open = (i: number) => router.push(`/?day=${days[i]}`, { scroll: false })

  const pct = (i: number) => `${((i + 0.5) / days.length) * 100}%`
  const here = at && totals[at.i] > 0 ? at : null
  const alert = here ? titles?.[days[here.i]]?.[Math.min(here.row, totals[here.i] - 1)] : undefined
  const hereRow = here ? Math.min(here.row, totals[here.i] - 1) : 0

  return (
    <div className="relative">
      <div className="xl:pointer-events-none xl:absolute xl:inset-x-0 xl:top-0 xl:z-10 xl:pl-[17%]">{children}</div>

      <div ref={scroller} className="-mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
        <div className="relative min-w-[72rem] pb-7 pt-10 lg:min-w-0 xl:pt-6">
          <div className="relative">
            <svg
              viewBox={`0 0 ${width} ${height}`}
              className="block w-full cursor-pointer touch-pan-x"
              role="img"
              aria-label={`${data.total.toLocaleString('en-US')} alerts by the day they were posted, ${longDay(days[0])} to ${longDay(days[days.length - 1])}. ${callouts
                .map((c) => `${c.date}: ${plural(c.total)}, mostly ${c.about}.`)
                .join(' ')}`}
              onPointerMove={onMove}
              onPointerLeave={() => setAt(null)}
              onClick={(e) => open(locate(e as unknown as PointerEvent<SVGSVGElement>).i)}
            >
              <rect width={width} height={height} fill="transparent" />
              {at && <rect x={at.i * CELL - 1} y={0} width={CELL} height={height} className="fill-black/6" />}
              {paths.map(
                (d, k) =>
                  d && (
                    <path
                      key={STACK[k]}
                      d={d}
                      fill="none"
                      strokeWidth={MARK}
                      strokeDasharray={`${MARK} ${CELL - MARK}`}
                      style={{ stroke: `var(--cause-${STACK[k]})` }}
                    />
                  )
              )}
              {here && (
                <rect
                  x={here.i * CELL - 1}
                  y={height - (hereRow + 1) * CELL}
                  width={CELL + 2}
                  height={CELL + 2}
                  fill="none"
                  stroke="#000"
                  strokeWidth={3}
                />
              )}
            </svg>

            {callouts.map((c, n) => (
              <p
                key={c.i}
                aria-hidden="true"
                className={`pointer-events-none absolute whitespace-nowrap text-xs leading-tight ${
                  c.i / days.length > 0.92 ? '-translate-x-full text-right' : c.total === rows ? 'pl-3' : '-translate-x-1/2 text-center'
                } ${n % 2 === 1 && c.total !== rows ? 'pb-1' : ''}`}
                style={
                  c.total === rows
                    ? { left: pct(c.i + 1), top: 0 }
                    : { left: pct(c.i), bottom: `calc(${(c.total / rows) * 100}% + 4px)` }
                }
              >
                <b className="block">{c.date}</b>
                {c.about}
              </p>
            ))}

            {data.firstCopy && (
              <p
                aria-hidden="true"
                className="pointer-events-none absolute left-0 w-12 text-xs leading-tight"
                style={{ bottom: `calc(${(data.firstCopy.total / rows) * 100}% + 4px)` }}
              >
                <b className="block">{data.firstCopy.date}</b>
                first full copy
              </p>
            )}

            {/* The day or days being read, marked under the baseline. */}
            {selected.map((d) => {
              const i = days.indexOf(d)
              return i < 0 ? null : (
                <span
                  key={d}
                  aria-hidden="true"
                  className="absolute top-full mt-[2px] h-[5px] bg-black"
                  style={{ left: `${(i / days.length) * 100}%`, width: `max(4px, ${100 / days.length}%)` }}
                />
              )
            })}
          </div>

          <div aria-hidden="true" className="relative mt-2.5 h-5 text-xs">
            {months.map((m) =>
              m.i > days.length - 12 ? null : (
                <span key={m.i} className="absolute" style={{ left: `${(m.i / days.length) * 100}%` }}>
                  {m.label}
                </span>
              )
            )}
          </div>
        </div>
      </div>

      <p className="hidden min-h-[3em] text-sm leading-snug md:block 2xl:absolute 2xl:right-0 2xl:top-[9.25rem] 2xl:w-72" aria-live="off">
        {here ? (
          <>
            <b>
              {longDay(days[here.i])}, {plural(totals[here.i])}
            </b>
            {alert && (
              <span className="line-clamp-2">
                {alert[0]}: {alert[1]}
              </span>
            )}
          </>
        ) : null}
      </p>
    </div>
  )
}
