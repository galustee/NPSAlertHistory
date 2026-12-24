import Link from '@/app/components/Link'
import TitleBand from '@/app/components/TitleBand'

export default function NotFound() {
  return (
    <>
      <TitleBand title="Not found" />
      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <p>
          <Link href="/parks">Parks</Link> · <Link href="/changes">Changes</Link>
        </p>
      </main>
    </>
  )
}
