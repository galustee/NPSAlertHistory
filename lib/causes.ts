// What an alert is about, when nature is the reason: snow, storms, fire, heat
// or animals. Colour on the site means one of these five and nothing else.
//
// The match is on NPS's own words, title first, because a title names the
// reason and the text often mentions other things in passing. It is a reading
// of the wording, not an NPS field; everything unmatched stays grey.

export type CauseKey = 'snow' | 'storm' | 'fire' | 'heat' | 'animal' | 'other'

export interface Cause {
  key: Exclude<CauseKey, 'other'>
  label: string
  /** How the cause reads inside a sentence. */
  noun: string
  patterns: RegExp[]
}

/** Stacking and legend order. The first cause that matches wins. */
export const CAUSES: Cause[] = [
  {
    key: 'fire',
    label: 'Fire and smoke',
    noun: 'fire and smoke',
    patterns: [
      /\b(wild ?fires?|wildland fires?|fire (?:danger|restrictions?|bans?|activity|weather|season|closures?)|(?:lightning|brush|active|structural) fires?|open fires?|campfires?|burn (?:bans?|restrictions?)|prescribed (?:fires?|burns?)|smoke|red flag|air quality)\b/i,
      // A named fire: "Pat's Cabin Fire", "Dellenbaugh Fire".
      /\b[A-Z][a-z]+ Fire\b(?! (?:Station|Road|Department|Tower|Lookout|Island|Hall|Museum|Engine))/,
    ],
  },
  {
    key: 'heat',
    label: 'Heat',
    noun: 'heat',
    patterns: [
      /\b((?:extreme|excessive|dangerous|high|recent) heat|heat (?:advisory|warning|watch|index|notice|wave|exhaustion|illness|related)|high (?:interior )?temperatures|(?:due to|because of|beat|summer) (?:the )?heat)\b/i,
    ],
  },
  {
    key: 'snow',
    label: 'Snow and ice',
    noun: 'snow and ice',
    patterns: [
      /\b(snow(?!mass|bird|berr|ball|mobile|coach|shoe)\w*|ice(?! (?:age|cream|house|rink|box|cave))|icy|winter (?:weather|storms?|conditions|road conditions)|wintry|blizzards?|tire chains|traction (?:devices|tires)|avalanches?|freezing|wind chill|(?:extreme|dangerous) cold|cold (?:weather|temperatures|emergency)|sleet|plow(?:s|ed|ing)?)\b/i,
    ],
  },
  {
    key: 'storm',
    label: 'Storms and flooding',
    noun: 'storms and flooding',
    patterns: [
      /\b(flood\w*|high water|water levels?|heavy rains?|rain(?:s|fall|storms?)?|wash(?:ed)? ?outs?|hurricane(?! (?:ridge|hill|creek|pass|road))|tropical storm|typhoon|tornado(?:es)?|thunderstorms?|(?:severe|inclement|adverse|hazardous|extreme) weather|storms?|(?:high|strong|gusty) winds?|wind advisory|high surf|king tides?|high tides?|rock ?falls?|rock ?slides?|land ?slides?|mud ?slides?|debris flows?|falling rocks?|(?:downed|fallen) trees?|erosion|eroded|lightning)\b/i,
    ],
  },
  {
    key: 'animal',
    label: 'Animals',
    noun: 'animals',
    patterns: [
      /\b((?<!sleeping )bears?(?! (?:with|in mind|lake|creek|valley|gulch|mountain|island|hollow|meadow|canyon|river|butte|run|brook))|elk(?! (?:mountain|creek|garden|ridge|meadow|prairie))|bison(?! (?:trail|flat))|moose(?![- –](?:wilson|lake|creek|island|flats))|coyotes?|wolf|wolves|mountain lions?|cougars?|alligators?|sharks?(?! (?:valley|river))|seals|elephant seals?|sea lions?|sea turtles?|nesting|peregrines?|falcons?|plovers?|gulls|raccoons?|bats?(?! house)|rattlesnakes?|snakes|wasps?|bees|ticks|rabies|rabid|avian influenza|bird flu|wild horses|(?:human|sick|injured|oiled)[- –]+wildlife|wildlife (?:activity|interactions?|viewing|closures?)|(?:approach|handle|around) (?:the )?wildlife)\b/i,
    ],
  },
]

const HOLIDAY =
  /\b(christmas|thanksgiving|new year'?s?|juneteenth|independence day|labor day|memorial day|veterans day|mlk|martin luther king|presidents'? day|columbus day|indigenous peoples'? day|inauguration day|federal holiday|holiday)\b/i

/** Curly apostrophes to straight ones, so patterns only need one form. */
const plain = (s: string) => s.replace(/[’‘]/g, "'")

export function causeOf(title: string, text: string | null | undefined): CauseKey {
  // "Closed for Christmas" is about the holiday, whatever else it mentions.
  if (isHolidayNotice(title)) return 'other'
  for (const part of [plain(title), plain(text ?? '')]) {
    if (!part) continue
    for (const c of CAUSES) if (c.patterns.some((p) => p.test(part))) return c.key
  }
  return 'other'
}

export function isHolidayNotice(title: string): boolean {
  return HOLIDAY.test(plain(title))
}

export function causeLabel(key: CauseKey): string {
  return CAUSES.find((c) => c.key === key)?.label ?? 'Everything else'
}
