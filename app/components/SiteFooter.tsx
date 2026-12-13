import Link from 'next/link'

export default function SiteFooter() {
  return (
    <footer className="mt-20 border-t-2 border-rule-strong">
      <div className="mx-auto max-w-5xl px-5 py-8 text-sm text-ink-muted sm:px-8">
        <p>
          Alert text from the{' '}
          <a href="https://www.nps.gov/subjects/developer/index.htm" rel="noopener noreferrer">
            National Park Service API
          </a>
          , unedited. Landlog is not affiliated with the National Park Service.
        </p>
        <p className="mt-2">
          <Link href="/data">Data and methods</Link>
          {' · '}
          <a href="https://github.com/galustee/NPSAlertHistory" rel="noopener noreferrer">
            Source code
          </a>
        </p>
      </div>
    </footer>
  )
}
