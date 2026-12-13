import type { DiffSegment } from '@/lib/word-diff'

/** Word-level diff: additions underlined and tinted, deletions struck through. */
export default function DiffText({ segments }: { segments: DiffSegment[] }) {
  return (
    <>
      {segments.map((s, i) =>
        s.kind === 'added' ? (
          <ins key={i} className="diff-add">
            <span className="sr-only">[added: </span>
            {s.text}
            <span className="sr-only">]</span>
          </ins>
        ) : s.kind === 'removed' ? (
          <del key={i} className="diff-del">
            <span className="sr-only">[removed: </span>
            {s.text}
            <span className="sr-only">]</span>
          </del>
        ) : (
          <span key={i}>{s.text}</span>
        )
      )}
    </>
  )
}
