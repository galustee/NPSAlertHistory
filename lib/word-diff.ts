import { diffWords } from 'diff'

export interface DiffSegment {
  kind: 'same' | 'added' | 'removed'
  text: string
}

/** Word-level changes from `before` to `after`. */
export function wordDiff(before: string, after: string): DiffSegment[] {
  return diffWords(before ?? '', after ?? '').map((part) => ({
    kind: part.added ? 'added' : part.removed ? 'removed' : 'same',
    text: part.value,
  }))
}

/** Counts of words added and removed, for summaries like "+12 −3 words". */
export function diffStats(segments: DiffSegment[]): { added: number; removed: number } {
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length
  let added = 0
  let removed = 0
  for (const s of segments) {
    if (s.kind === 'added') added += words(s.text)
    if (s.kind === 'removed') removed += words(s.text)
  }
  return { added, removed }
}
