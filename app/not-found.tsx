import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'

export default function NotFound() {
  return (
    <>
      <TitleBand title="Not found" />
      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <p>
          There is no page here. <Link href="/">Browse all parks</Link> or see <Link href="/changes">recent changes</Link>.
        </p>
      </main>
    </>
  )
}
