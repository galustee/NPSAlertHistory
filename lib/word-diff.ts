import { diffArrays } from 'diff'

export interface DiffSegment {
  kind: 'same' | 'added' | 'removed'
  text: string
}

/** Above this share of changed words, a sentence is shown as replaced rather than interleaved. */
const REWRITE_SHARE = 0.6

/** Words with their following whitespace kept separate, so "10/26/2026" and "a.m." stay whole. */
function tokens(text: string): string[] {
  return text.split(/(\s+)/).filter(Boolean)
}

/** Sentences, each with its trailing whitespace. */
function sentences(text: string): string[] {
  // Split after sentence punctuation plus whitespace, keeping the whitespace
  // with the sentence before it; joining the pieces gives the text back.
  return text.match(/[^.!?\n]*(?:[.!?]+|\n|$)\s*/g)?.filter(Boolean) ?? []
}

function push(out: DiffSegment[], kind: DiffSegment['kind'], text: string) {
  if (!text) return
  const last = out[out.length - 1]
  if (last && last.kind === kind) last.text += text
  else out.push({ kind, text })
}

/**
 * Within a run of changes, put all removed text before all added text, and
 * absorb whitespace-only "same" pieces between changes into both sides, so
 * the result reads as "old words, new words" instead of alternating.
 */
function tidy(raw: DiffSegment[]): DiffSegment[] {
  const out: DiffSegment[] = []
  let removed = ''
  let added = ''
  const flush = () => {
    push(out, 'removed', removed)
    push(out, 'added', added)
    removed = ''
    added = ''
  }
  for (let i = 0; i < raw.length; i++) {
    const s = raw[i]
    if (s.kind === 'removed') removed += s.text
    else if (s.kind === 'added') added += s.text
    else if (/^\s+$/.test(s.text) && (removed || added) && raw[i + 1] && raw[i + 1].kind !== 'same') {
      removed += s.text
      added += s.text
    } else {
      flush()
      push(out, 'same', s.text)
    }
  }
  flush()
  return out
}

function tokenDiff(before: string, after: string): DiffSegment[] {
  const raw: DiffSegment[] = []
  for (const part of diffArrays(tokens(before), tokens(after))) {
    raw.push({ kind: part.added ? 'added' : part.removed ? 'removed' : 'same', text: part.value.join('') })
  }
  return tidy(raw)
}

function changedShare(segs: DiffSegment[]): number {
  const count = (kind: DiffSegment['kind']) =>
    segs.filter((s) => s.kind === kind).reduce((n, s) => n + s.text.split(/\s+/).filter(Boolean).length, 0)
  const same = count('same')
  const total = same + Math.max(count('added'), count('removed'))
  return total === 0 ? 0 : 1 - same / total
}

/**
 * Changes from `before` to `after`. Sentences are matched first; inside a
 * changed passage, words are compared whole (split on whitespace). When most
 * of a passage was rewritten, the old passage is shown struck and the new one
 * added, since interleaving would be unreadable.
 */
export function wordDiff(before: string, after: string): DiffSegment[] {
  const a = before ?? ''
  const b = after ?? ''
  const out: DiffSegment[] = []
  const parts = diffArrays(sentences(a), sentences(b))
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i]
    if (!part.added && !part.removed) {
      push(out, 'same', part.value.join(''))
      continue
    }
    // Gather one run of removed and added sentences.
    let removed = ''
    let added = ''
    while (i < parts.length && (parts[i].added || parts[i].removed)) {
      if (parts[i].removed) removed += parts[i].value.join('')
      else added += parts[i].value.join('')
      i++
    }
    i--
    const inner = tokenDiff(removed, added)
    if (removed && added && changedShare(inner) > REWRITE_SHARE) {
      push(out, 'removed', removed)
      push(out, 'added', added)
    } else {
      for (const s of inner) push(out, s.kind, s.text)
    }
  }
  return out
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

/**
 * A short view of a diff for lists: unchanged text is cut to a few words of
 * context around each change, and long changed passages are cut too.
 */
export function diffExcerpt(segments: DiffSegment[], context = 8, maxChanged = 40): DiffSegment[] {
  const words = (s: string) => s.match(/\S+\s*/g) ?? []
  const lead = (s: string) => s.match(/^\s*/)?.[0] ?? ''
  const out: DiffSegment[] = []
  segments.forEach((s, i) => {
    const w = words(s.text)
    if (s.kind !== 'same') {
      out.push(w.length > maxChanged ? { kind: s.kind, text: w.slice(0, maxChanged).join('').trimEnd() + '… ' } : s)
      return
    }
    const first = i === 0
    const last = i === segments.length - 1
    if (first && last) out.push(s)
    else if (first) out.push({ kind: 'same', text: w.length > context ? '…' + w.slice(-context).join('') : s.text })
    else if (last) out.push({ kind: 'same', text: w.length > context ? lead(s.text) + w.slice(0, context).join('').trimEnd() + '…' : s.text })
    else if (w.length > context * 2) out.push({ kind: 'same', text: lead(s.text) + w.slice(0, context).join('') + '… ' + w.slice(-context).join('') })
    else out.push(s)
  })
  return out
}
