export default function SiteFooter() {
  return (
    <footer className="mt-20 border-t-2 border-rule-strong">
      <div className="mx-auto max-w-5xl px-5 py-8 text-sm text-ink-muted sm:px-8">
        <p>
          Landlog keeps a record of alerts published through the{' '}
          <a href="https://www.nps.gov/subjects/developer/index.htm" rel="noopener noreferrer">
            National Park Service API
          </a>
          . It is an independent project, not affiliated with or endorsed by the National Park Service. For current
          conditions, always check NPS.gov.
        </p>
      </div>
    </footer>
  )
}
