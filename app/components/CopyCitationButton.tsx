'use client'

import { useState } from 'react'

/** Copies citation text to the clipboard with brief confirmation feedback. */
export default function CopyCitationButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <button type="button" onClick={handleCopy} className="btn-secondary !min-h-0 px-3 py-1 text-xs">
      {copied ? 'Copied' : 'Copy citation'}
    </button>
  )
}
