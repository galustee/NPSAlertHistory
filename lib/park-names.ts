// Park names the way park brochures print them: the place set large, what kind
// of unit it is set small beside it.

const DESIGNATION = /\s+(?:National|International)\s+(?!Mall\b)(.*)$/i

/** "Padre Island" for "Padre Island National Seashore"; trails and rivers keep the word that names them. */
export function placeName(name: string): string {
  const clean = name.trim().replace(/\s+(Of|The|And|In)(?=\s)/g, (w) => w.toLowerCase())
  const m = clean.match(DESIGNATION)
  if (!m || !m.index) return clean
  const place = clean.slice(0, m.index).replace(/[,\s]+$/, '')
  const kept = m[1].match(/\b(Trail|River|Riverway|Parkway)$/i)?.[1]
  return kept && !new RegExp(`\\b${kept}$`, 'i').test(place) ? `${place} ${kept}` : place
}

/** What placeName leaves out: "National Seashore". Falls back to the NPS designation. */
export function unitKind(name: string, designation: string | null): string | null {
  const m = name.trim().match(/\s+((?:National|International)\s+(?!Mall\b).*)$/i)
  if (m && m.index) return m[1].replace(/\s+(Of|The|And|In)(?=\s)/g, (w) => w.toLowerCase())
  const d = designation?.trim()
  return d && !name.toLowerCase().includes(d.toLowerCase()) ? d : null
}

const STATES: Record<string, string> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'Washington, D.C.', FL: 'Florida', GA: 'Georgia', HI: 'Hawaiʻi', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  PR: 'Puerto Rico', VI: 'U.S. Virgin Islands', GU: 'Guam', AS: 'American Samoa', MP: 'Northern Mariana Islands',
}

/** "North Carolina, Virginia" for "NC,VA"; long trails that cross many states get a count. */
export function stateNames(codes: string | null | undefined): string | null {
  const list = (codes ?? '').split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
  if (list.length === 0) return null
  if (list.length > 3) return `${list.length} states`
  return list.map((c) => STATES[c] ?? c).join(', ')
}
