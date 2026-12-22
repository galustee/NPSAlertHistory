import { ImageResponse } from 'next/og'

export const OG_SIZE = { width: 1200, height: 630 }

/**
 * A share card in the site's title-band style: site name, a small kicker,
 * the page name set large, and one line of facts.
 */
export function ogCard({ kicker, title, facts }: { kicker?: string; title: string; facts?: string }) {
  const size = title.length > 90 ? 52 : title.length > 50 ? 64 : 80
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          background: '#22372b',
          color: '#ffffff',
          padding: '56px 72px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 16,
            fontSize: 26,
            fontWeight: 700,
            letterSpacing: 8,
            paddingBottom: 18,
            borderBottom: '2px solid rgba(255,255,255,0.25)',
          }}
        >
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'flex-end',
              width: 18,
              height: 26,
              background: '#f7f5f0',
              paddingBottom: 4,
            }}
          >
            <div style={{ display: 'flex', width: '100%', height: 4, background: '#e2b45a' }} />
          </div>
          <span>LANDLOG</span>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, justifyContent: 'center' }}>
          {kicker && (
            <div style={{ display: 'flex', fontSize: 28, letterSpacing: 3, color: 'rgba(255,255,255,0.7)', marginBottom: 18 }}>
              {kicker.toUpperCase()}
            </div>
          )}
          <div style={{ display: 'flex', fontSize: size, fontWeight: 700, lineHeight: 1.08 }}>{clip(title, 140)}</div>
        </div>
        {facts && <div style={{ display: 'flex', fontSize: 30, color: 'rgba(255,255,255,0.85)' }}>{facts}</div>}
      </div>
    ),
    OG_SIZE
  )
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
