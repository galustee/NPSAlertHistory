import CauseMark from '@/app/components/CauseMark'
import { causeLabel } from '@/lib/causes'
import { MAP_HEIGHT, MAP_WIDTH } from '@/lib/park-map'
import { SEASONS, type seasonMaps } from '@/lib/trends'

/** Five causes by four seasons, one small map each. A dot is a park; its area is how many alerts it posted. */
export default function SeasonMaps({ rows }: { rows: ReturnType<typeof seasonMaps> }) {
  return (
    <div className="relative -mx-5 overflow-x-auto px-5 sm:mx-0 sm:px-0">
      <table className="w-full min-w-[44rem] table-fixed border-collapse text-left">
        <thead>
          <tr>
            <th scope="col" className="w-32 lg:w-52">
              <span className="sr-only">About</span>
            </th>
            {SEASONS.map((s) => (
              <th key={s.label} scope="col" className="pb-1 text-xl font-bold tracking-[-0.015em]">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.cause} className="border-t border-black align-top">
              <th scope="row" className="pt-2 font-bold leading-tight">
                <CauseMark cause={r.cause} className="mr-2" />
                <span aria-hidden="true">{causeLabel(r.cause)}</span>
              </th>
              {r.maps.map((m, i) => (
                <td key={SEASONS[i].label} className="pb-3 pr-4 pt-2">
                  <span className="block text-sm leading-none">
                    {m.total}
                    <span className="sr-only"> alerts</span>
                  </span>
                  <svg viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} className="block w-full" aria-hidden="true">
                    <image href="/maps/us-albers.svg" width={MAP_WIDTH} height={MAP_HEIGHT} />
                    <g style={{ fill: `var(--cause-${r.cause})` }} stroke="#fff" strokeWidth={2}>
                      {m.dots.map((d, k) => (
                        <circle key={k} cx={d.xy[0]} cy={d.xy[1]} r={Math.round(90 * Math.sqrt(d.n)) / 10} />
                      ))}
                    </g>
                  </svg>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
