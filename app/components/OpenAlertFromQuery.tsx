'use client'

import { useEffect } from 'react'

/**
 * Old links point at /parks/[code]?alertId=... . Open that alert's earlier
 * wordings and scroll to it. Runs only in the browser so the page itself can
 * stay cached.
 */
export default function OpenAlertFromQuery() {
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('alertId')
    if (!id) return
    const el = document.getElementById(`alert-${id}`)
    if (!el) return
    el.querySelector('details')?.setAttribute('open', '')
    el.scrollIntoView({ block: 'start' })
  }, [])
  return null
}
