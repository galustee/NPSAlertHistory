import { ImageResponse } from 'next/og'

export const OG_SIZE = { width: 1200, height: 630 }

/** A share card laid out like the site's title band: the name large on black, a few short lines under it. */
export function ogCard({ title, lines = [] }: { title: string; lines?: string[] }) {
  const size = title.length > 90 ? 60 : title.length > 40 ? 80 : 130
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          background: '#000000',
          color: '#ffffff',
          padding: '60px 64px',
          fontWeight: 700,
        }}
      >
        <div style={{ display: 'flex', fontSize: size, lineHeight: 1.02, letterSpacing: '-0.03em' }}>{clip(title, 140)}</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', fontSize: 36, lineHeight: 1.3 }}>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {lines.map((l) => (
              <div key={l} style={{ display: 'flex' }}>
                {l}
              </div>
            ))}
          </div>
          {title !== 'Landlog' && <div style={{ display: 'flex' }}>Landlog</div>}
        </div>
      </div>
    ),
    OG_SIZE
  )
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
