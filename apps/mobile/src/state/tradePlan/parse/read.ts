import {type TimeOfDay} from '../times'
import {type Calendar} from './calendar'
import {readClock} from './clock'
import {readDays} from './days'
import {type Language} from './language'
import {matches} from './regex'
import {type Sentence} from './sentence'

/** What one language makes of the sentence. */
export interface Reading {
  readonly language: Language
  /** Offsets from today. Empty when no day is certain. */
  readonly days: readonly number[]
  readonly time: TimeOfDay | undefined
  readonly unsure: boolean
  readonly isPast: boolean
  readonly covered: number
  readonly rest: string
  readonly isPartlyUsed: boolean
}

/** "Today at 9" at ten o'clock was hardly meant. */
function isOver(
  days: readonly number[],
  time: TimeOfDay | undefined,
  now: number
): boolean {
  const date = new Date(now)
  const minutes = date.getHours() * 60 + date.getMinutes()
  return days.includes(0) && time !== undefined && time.to < minutes
}

export function read(
  source: Sentence,
  language: Language,
  calendar: Calendar,
  now: number,
  textLength: number,
  hasPlace: boolean
): Reading {
  const text = source.rest
  const isPast = matches(language.past, text)
  const knowsWords = matches(language.trigger, text)
  const sentence: Sentence = {...source}
  const nothing: Reading = {
    language,
    days: [],
    time: undefined,
    unsure: false,
    isPast,
    covered: source.covered,
    rest: source.rest,
    isPartlyUsed: !!source.isPartlyUsed,
  }
  if (!knowsWords && !/\d/.test(text)) return nothing

  const found = readDays(sentence, language.days, calendar, textLength)
  const clock = readClock(sentence, text, language.clock, found.days.length > 0)
  // "út nebo pá po 17h" in a language that only knows the "17h".
  const isMostlyForeign =
    !knowsWords && !found.unclear && sentence.covered * 3 < textLength
  if (isMostlyForeign) return nothing
  const isChatter = found.couldBeChatter && !clock.saidTime
  const isUncertainDay =
    found.unclear || clock.hasStrayNumber || isOver(found.days, clock.time, now)
  const days = isUncertainDay || isChatter ? [] : found.days
  const isDayMissing = found.saidDays && days.length === 0
  const isWorthAsking =
    clock.saidTime ||
    (isChatter ? hasPlace : found.weekdayCount > 1 || clock.hasStrayNumber)

  return {
    language,
    days,
    time: clock.time,
    unsure:
      found.unclear ||
      (isDayMissing && isWorthAsking) ||
      (clock.isUnclear && (clock.saidHour || days.length > 0)),
    isPast,
    covered: sentence.covered,
    rest: sentence.rest,
    isPartlyUsed: !!source.isPartlyUsed || clock.isUnclear || isDayMissing,
  }
}
