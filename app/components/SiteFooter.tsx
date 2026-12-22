import Link from 'next/link'

export default function SiteFooter() {
  return (
    <footer className="mx-auto mt-16 w-full max-w-[100rem] px-5 pb-8 text-sm sm:px-8">
      <div className="flex flex-wrap justify-between gap-x-10 gap-y-2 border-t border-black pt-4">
        <p>
          Alerts come from the{' '}
          <a href="https://www.nps.gov/subjects/developer/index.htm" rel="noopener noreferrer">
            National Park Service API
          </a>
          , copied word for word. Landlog is independent and not affiliated with the National Park Service.
        </p>
        <Link href="/data">About the record</Link>
      </div>
    </footer>
  )
}
