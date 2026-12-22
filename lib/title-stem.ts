const BARE_DATE_OR_PREFIX =
  /^(?:update(?:d)?\s*)?(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z.]*\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s*\d{2,4})?|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{4}-\d{2}-\d{2}|alert|notice|update|advisory)$/i

/**
 * The recurring part of a title: the text before a colon (not inside a clock
 * time like "8:00") or dash that introduces a status ("Paradise Road Status:
 * Gate closed" → "Paradise Road Status"), with trailing date/time stamps
 * stripped. Bare date prefixes ("Sept 1: Road Closed") fall through to the
 * substantive part or full title.
 */
export function titleStem(title: string): string {
  const clean = title.trim().replace(/\s+/g, ' ')
  // Split on a non-time colon (skip ":00", ":30", etc.) or spaced dash.
  const m = clean.match(/^(.{3,64}?)\s*(?:(?::(?!\d{2}\b))|\s[-–—]\s)\s*(.+)$/)
  let stem = clean
  if (m) {
    const left = m[1].trim()
    const right = m[2].trim()
    if (BARE_DATE_OR_PREFIX.test(left)) {
      stem = right.length >= 6 ? right : clean
    } else if (left.length >= 6) {
      stem = left
    }
  }
  // Drop trailing date/time stamps such as "4/21/26 8:00 AM" or "12/14 - 12/17".
  const stripped = stem
    .replace(/\s+(?:on\s+|for\s+|as\s+of\s+)?\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s*(?:[-–—]\s*\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)?.*))?$/i, '')
    .replace(/\s+(?:at\s+)?\d{1,2}:\d{2}(?:\s*(?:a\.?m\.?|p\.?m\.?))?.*$/i, '')
    .trim()
  return stripped.length >= 6 && !BARE_DATE_OR_PREFIX.test(stripped) ? stripped : stem
}
