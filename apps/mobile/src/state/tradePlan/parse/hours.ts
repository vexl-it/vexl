import {foldPattern, LETTER} from './fold'
import {compile, longestFirst, matches, NEVER} from './regex'
import {type Vocabulary} from './vocabulary'

export type DayPart = 'morning' | 'noon' | 'afternoon' | 'evening'
export const DAY_PARTS: readonly DayPart[] = [
  'morning',
  'noon',
  'afternoon',
  'evening',
]

/** A range holds two clock times, so their groups need a name. */
export type ClockName = 'a' | 'b'

type Offsets = ReadonlyArray<{
  readonly pattern: RegExp
  readonly minutes: number
}>

export interface HourRules {
  /** Words in front of the hour, "half past" and similar. */
  readonly lead: (name: ClockName) => string
  /** The hour and everything glued to it. */
  readonly body: (name: ClockName) => string
  /** Minutes since midnight, or undefined when this is no time. */
  readonly toMinutes: (
    match: RegExpExecArray,
    name: ClockName,
    said: DayPart | undefined
  ) => number | undefined
}

function toOffsets(
  words: ReadonlyArray<readonly [string, number]> = []
): Offsets {
  return words.map(([pattern, minutes]) => ({
    pattern: compile(`^(?:${foldPattern(pattern)})$`),
    minutes,
  }))
}

function anyOf(words: ReadonlyArray<readonly [string, number]> = []): string {
  return words.length > 0
    ? longestFirst(words.map(([word]) => foldPattern(word)).join('|'))
    : NEVER
}

function offsetOf(offsets: Offsets, found: string | undefined): number {
  if (!found) return 0
  return offsets.find(({pattern}) => matches(pattern, found))?.minutes ?? 0
}

/** Nobody trades at 6 in the morning, so a bare 6 is the evening one. */
function isInSecondHalf(hour: number, said: DayPart | undefined): boolean {
  if (hour >= 12) return false
  if (said === 'evening') return true
  if (said === 'afternoon') return hour < 10
  if (said === 'noon') return hour < 5
  return said === undefined && hour < 9
}

function fromSwahiliHour(hour: number, said: DayPart): number {
  const daytime = (hour % 12) + 6
  const isLate = said === 'evening' || (said === 'afternoon' && daytime < 12)
  return isLate ? daytime + 12 : daytime
}

export function createHourRules(
  {pack, dense, raw}: Vocabulary,
  language: string
): HourRules {
  const numbers = pack.numbers.map(foldPattern)
  const exactNumbers = numbers.map((number) => compile(`^(?:${number})$`))
  const spelled = [...numbers].reverse().join('|')
  const exactNoon = compile(`^${raw('noonHour')}$`)
  const beforeHour = toOffsets(pack.beforeHour)
  const afterHour = toOffsets(pack.afterHour)
  const edge = dense ? '' : `(?![${LETTER}])`
  // The German "am" is a preposition, so elsewhere it has to touch the number.
  const isEnglish = language === 'en'
  const amPm = isEnglish
    ? ' ?(?:am|pm|a\\.m\\.|p\\.m\\.)'
    : 'am|pm| ?p\\.?m\\.?'

  return {
    lead: (name) => `(?:(?<${name}Before>${anyOf(pack.beforeHour)}) )?`,
    body: (name) =>
      [
        `(?<${name}Hour>\\d{1,2}(?!\\d)|(?:${spelled})${edge}|${raw('noonHour')}${edge})`,
        `(?:(?:[:.]|h|時|点|點)(?<${name}Minute>\\d{2})(?!\\d)分?)?`,
        `(?: ?(?<${name}Clock>${raw('hour')})${edge})?`,
        `(?: ?(?<${name}After>${anyOf(pack.afterHour)})${edge})?`,
        `(?:(?<${name}AmPm>${amPm})(?![${LETTER}]))?`,
      ].join(''),
    toMinutes: (match, name, said) => {
      const {groups = {}} = match
      const written = groups[`${name}Hour`] ?? ''
      const isDigits = /^\d+$/.test(written)
      const isNoon = matches(exactNoon, written)
      const minute = Number(groups[`${name}Minute`] ?? 0)
      const spelledHour = exactNumbers.findIndex((n) => matches(n, written)) + 1
      const hour = isNoon ? 12 : isDigits ? Number(written) : spelledHour
      if (hour > 24 || minute > 59 || (!isDigits && hour === 0))
        return undefined

      const extra =
        minute +
        offsetOf(beforeHour, groups[`${name}Before`]) +
        offsetOf(afterHour, groups[`${name}After`])
      const half = groups[`${name}AmPm`]?.trim()
      if (half) {
        if (hour > 12) return undefined
        return ((hour % 12) + (half.startsWith('p') ? 12 : 0)) * 60 + extra
      }
      if (pack.swahiliClock && hour <= 12) {
        if (said) return fromSwahiliHour(hour, said) * 60 + extra
        // Without "saa" and with minutes it is the clock everybody uses.
        const isInternational =
          groups[`${name}Minute`] && !match[0].includes('saa')
        return isInternational ? hour * 60 + extra : undefined
      }
      const isExplicit = isNoon || written.startsWith('0')
      const later = !isExplicit && isInSecondHalf(hour, said) ? 12 : 0
      return (hour + later) * 60 + extra
    },
  }
}
