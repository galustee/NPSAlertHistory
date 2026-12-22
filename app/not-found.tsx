import Link from 'next/link'
import TitleBand from '@/app/components/TitleBand'

export default function NotFound() {
  return (
    <>
      <TitleBand title="Not found" />
      <main id="main" className="mx-auto max-w-[100rem] px-5 py-10 sm:px-8">
        <p className="text-xl font-bold">
          <Link href="/parks">Parks</Link> or <Link href="/changes">Alerts</Link>
        </p>
      </main>
    </>
  )
}
