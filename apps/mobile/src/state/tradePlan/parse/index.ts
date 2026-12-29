import {Array, Option, Order, pipe} from 'effect'
import {daysFrom, type TimeOfDay} from '../times'
import {takeAmount, type PlanAmount} from './amount'
import {createCalendar} from './calendar'
import {fold} from './fold'
import {getLanguage} from './language'
import {takePlace, type PlanPlace} from './places'
import {read, type Reading} from './read'
import {matches} from './regex'
import {type Sentence} from './sentence'

export {type PlanPlace} from './places'

export interface ParsedPlan {
  /** Local calendar days, 'YYYY-MM-DD', sorted. */
  readonly days?: readonly string[]
  readonly time?: TimeOfDay
  readonly placeId?: string
  /** The value of `btc` is in BTC, not in sats. */
  readonly amount?: PlanAmount
  /**
   * Days or a time were mentioned but not understood well enough. Ask, never
   * guess.
   */
  readonly unsure: boolean
  /** There is a message next to the plan, such as "please bring change". */
  readonly saysMore?: true
}

export interface PlanContext {
  readonly now: number
  /** ISO codes, the language of the writer first. */
  readonly languages: readonly string[]
  /** ISO code of the currency of the offer. */
  readonly currency: string
  readonly places: readonly PlanPlace[]
}

const NOTHING: ParsedPlan = {unsure: false}
/** Nobody writes a plan this long. Keeps typing long messages fast. */
const MAX_LENGTH = 300
const OWN_LANGUAGE_WEIGHT = 1.25
/** "How about" or "works for me" is shorter. */
const LETTERS_OF_A_MESSAGE = 11
/** One character of these is about half a word. */
const WITHOUT_SPACES = /[\u3040-\u30ff\u3400-\u9fff]/g

function saysMore(rest: string): boolean {
  const letters = rest.replace(WITHOUT_SPACES, '$&$&$&').match(/\p{L}/gu)
  return !!letters && letters.length >= LETTERS_OF_A_MESSAGE
}

/** Another language has to explain a full day and time before it counts. */
function isProven(
  reading: Reading,
  hasPlace: boolean,
  length: number
): boolean {
  const saysDays = reading.days.length > 0
  if (reading.time && (saysDays || hasPlace || reading.unsure)) return true
  return (saysDays || reading.unsure) && reading.covered > length / 2
}

/**
 * A "no" or a story about the past in any of the languages means there is nothing
 * to offer. Words that are common elsewhere only count in the language that
 * understands the sentence best.
 */
function isPlainChat(best: Reading, readings: readonly Reading[]): boolean {
  return readings.some(({language, covered, isPast}, index) => {
    if (matches(language.refusal, best.rest)) return true
    if (index > 0 && covered < best.covered) return false
    return isPast || matches(language.possibleRefusal, best.rest)
  })
}

/**
 * Understands a chat message well enough to offer it as a plan. Runs on the
 * phone only. It is a shortcut, so being wrong is much worse than being silent.
 */
export function parsePlan(text: string, context: PlanContext): ParsedPlan {
  if (text.length > MAX_LENGTH) return NOTHING
  const {now, currency, places} = context
  const folded = fold(text)
  const codes = Array.dedupe(context.languages)
  const languages = Array.filterMap(codes, (code) =>
    Option.fromNullable(getLanguage(code))
  )
  const sentence: Sentence = {rest: folded, covered: 0}
  const placeId = takePlace(sentence, places)
  const amount = takeAmount(sentence, currency, languages, codes.join(' '))
  const hasPlace = placeId !== undefined

  const calendar = createCalendar(now)
  const readings = Array.map(languages, (language) =>
    read(sentence, language, calendar, now, folded.length, hasPlace)
  )
  const score = (reading: Reading): number =>
    reading.covered * (reading === readings[0] ? OWN_LANGUAGE_WEIGHT : 1)
  const best = pipe(
    readings,
    Array.filter(
      (reading, index) =>
        index === 0 || isProven(reading, hasPlace, folded.length)
    ),
    Array.sort(Order.reverse(Order.mapInput(Order.number, score)))
  )[0]
  if (best && isPlainChat(best, readings)) return NOTHING

  const {
    days = [],
    time,
    unsure = false,
    covered = sentence.covered,
    rest = sentence.rest,
  } = best ?? {}
  // A place inside of a longer sentence is small talk, on its own an answer.
  const isAnswer =
    days.length > 0 || time || amount || unsure || covered >= folded.length / 2
  const calendarDays = daysFrom(now, (days.at(-1) ?? 0) + 1)

  return {
    ...(days.length > 0 && {
      days: Array.filterMap(days, (day) => Array.get(calendarDays, day)),
    }),
    ...(time && {time}),
    ...(hasPlace && isAnswer && {placeId}),
    ...(amount && {amount}),
    unsure,
    ...(isAnswer && saysMore(rest) && {saysMore: true}),
  }
}
