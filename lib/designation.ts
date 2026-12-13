/**
 * Fold the ~45 NPS designation strings into a handful of groups for filtering.
 * Order matters: the first matching rule wins.
 */
const RULES: Array<[RegExp, string]> = [
  [/^national parks?\b|^national (and|&) state parks|^national park (and|&) preserve/i, 'National Park'],
  [/^part of /i, 'Other'],
  [/monument/i, 'National Monument'],
  [/historic(al)? (site|park|area|reserve|trail)|historic site|historical park|shrine/i, 'Historic Site or Park'],
  [/battlefield|military park/i, 'Battlefield or Military Park'],
  [/memorial/i, 'Memorial'],
  [/seashore|lakeshore/i, 'Seashore or Lakeshore'],
  [/river|riverway/i, 'River'],
  [/trail/i, 'Trail'],
  [/recreation area/i, 'Recreation Area'],
  [/preserve|reserve/i, 'Preserve or Reserve'],
  [/parkway/i, 'Parkway'],
]

export function designationGroup(designation: string | null | undefined): string {
  const d = (designation ?? '').trim()
  if (!d) return 'Other'
  for (const [re, group] of RULES) if (re.test(d)) return group
  return 'Other'
}
