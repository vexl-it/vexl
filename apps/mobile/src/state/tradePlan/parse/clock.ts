import {Array, Order, pipe} from 'effect'
import {type TimeOfDay} from '../times'
import {foldPattern, LETTER} from './fold'
import {
  createHourRules,
  DAY_PARTS,
  type ClockName,
  type DayPart,
  type HourRules,
} from './hours'
import {AFTER_COMMA} from './number'
import {compile, findAll, matches, NEVER} from './regex'
import {takeFirst, takeMatch, TAKEN, type Sentence} from './sentence'
import {type Vocabulary} from './vocabulary'

const MIDNIGHT = 24 * 60
const DAY_START = 8 * 60
const DAY_END = 22 * 60
const PART_TIMES: Readonly<Record<DayPart, TimeOfDay>> = {
  morning: {from: DAY_START, to: 12 * 60},
  noon: {from: 12 * 60, to: 12 * 60},
  afternoon: {from: 12 * 60, to: 18 * 60},
  evening: {from: 18 * 60, to: 21 * 60},
}

interface ClockReading {
  readonly time: TimeOfDay | undefined
  /** An hour or a part of the day was mentioned. */
  readonly saidTime: boolean
  readonly saidHour: boolean
  /** There is more about the time than we understood. */
  readonly isUnclear: boolean
  /** A number that can be a day as well as an hour was left over. */
  readonly hasStrayNumber: boolean
}

export interface ClockRules {
  readonly hours: HourRules
  readonly parts: ReadonlyArray<{
    readonly part: DayPart
    readonly pattern: RegExp
  }>
  readonly range: RegExp
  readonly betweenRange: RegExp
  readonly between: RegExp
  readonly after: readonly RegExp[]
  readonly before: readonly RegExp[]
  readonly exact: RegExp
  readonly alternative: RegExp
  readonly strayNumber: RegExp
  readonly strayWord: RegExp
  readonly dense: boolean
}

interface FoundPart {
  readonly part: DayPart
  readonly match: RegExpExecArray
}

export function createClockRules(
  vocabulary: Vocabulary,
  language: string
): ClockRules {
  const {pack, dense, raw, word, whole, prep} = vocabulary
  const hours = createHourRules(vocabulary, language)
  const edge = dense ? '' : `(?![${LETTER}])`
  const thousand = `(?:k|${raw('thousand')})`
  const start = `(?:(?<![\\d.:,${dense ? '' : `${LETTER}'`}])|${AFTER_COMMA})`
  const end = `(?![\\d%]|[.:]\\d| ?${thousand}${edge}| ?(?:min|hours?|hrs|days?|people|мин|دقیقه|分|時間|小时|个|km|m |x ))${edge}`
  const at = `(?:${word('at')} ?)?`
  const anyPart = DAY_PARTS.map(raw).join('|')
  const part = `(?: ?${prep}${whole(anyPart)}の?)?`
  const clock = (name: ClockName, before = ''): string =>
    `(?<${name}Lead>${before}${at}${part} ?${prep}${hours.lead(name)})${hours.body(name)}`
  const range = (to: string): string =>
    `${start}${clock('b', `${clock('a')}${part} ?${to} ?`)}${end}`
  const to = `(?:-|${word('to')})`
  const number = `(?:\\d{1,2}|${pack.numbers.map(foldPattern).join('|')})`

  return {
    hours,
    parts: DAY_PARTS.map((name) => ({
      part: name,
      pattern: compile(word(name)),
    })),
    range: compile(range(to)),
    betweenRange: compile(range(word('and'))),
    between: compile(word('between')),
    after: [
      compile(`${word('after')} ?${clock('a')}${end}`),
      compile(`${start}${clock('a')}${part} ?${word('afterPost')}`),
    ],
    before: [
      compile(`${word('before')} ?${clock('a')}${end}`),
      compile(`${start}${clock('a')}${part} ?${word('beforePost')}`),
    ],
    exact: compile(
      `${start}(?<aLead>(?<at>${word('at')} ?)?(?<part>${whole(anyPart)}の? ?)?${hours.lead('a')})${hours.body('a')}${end}`
    ),
    alternative: compile(
      `(?<=${TAKEN}) ?(?:[,/&-]|${raw('and')}|${raw('to')}) ?${at}${number}(?![\\d%${dense ? '' : LETTER}])`
    ),
    strayNumber: compile(`${start}\\d{1,2}(?![\\d%])`),
    strayWord: compile(
      `${dense ? NEVER : `${whole(pack.numbers.slice(1).map(foldPattern).join('|'))}(?! ?${thousand})`}|${word('half')}`
    ),
    dense,
  }
}

function nearestPart(
  parts: readonly FoundPart[],
  start: number,
  end: number
): DayPart | undefined {
  const distance = ({match}: FoundPart): number =>
    Math.max(match.index - end, start - (match.index + match[0].length), 0)
  return pipe(
    parts,
    Array.sort(Order.mapInput(Order.number, distance)),
    Array.map(({part}) => part)
  )[0]
}

/** Fixes "10-2" and drops what cannot be a time of one day. */
function toTimeRange(
  from: number | undefined,
  to: number | undefined
): TimeOfDay | undefined {
  if (from === undefined || to === undefined) return undefined
  const start = from > to && from >= 12 * 60 ? from - 12 * 60 : from
  return start <= to && start >= 0 && start < MIDNIGHT && to <= MIDNIGHT
    ? {from: start, to}
    : undefined
}

/**
 * @param text the sentence before days were taken from it, because words like
 * "tonight" are a day and a part of it.
 */
export function readClock(
  sentence: Sentence,
  text: string,
  rules: ClockRules,
  hasDays: boolean
): ClockReading {
  const claims: TimeOfDay[] = []
  let isBroken = false
  const parts = rules.parts.flatMap(({part, pattern}) =>
    findAll(pattern, text).map((match): FoundPart => ({part, match}))
  )

  const minutesOf = (
    match: RegExpExecArray,
    name: ClockName
  ): number | undefined => {
    const start = match.index + (match.groups?.[`${name}Lead`]?.length ?? 0)
    const end = start + (match.groups?.[`${name}Hour`]?.length ?? 0)
    return rules.hours.toMinutes(match, name, nearestPart(parts, start, end))
  }
  const claim = (
    regex: RegExp,
    toRange: (match: RegExpExecArray) => TimeOfDay | undefined
  ): void => {
    findAll(regex, sentence.rest).forEach((match) => {
      const range = toRange(match)
      if (range) claims.push(range)
      else isBroken = true
      takeMatch(sentence, match)
    })
  }

  const readRange = (match: RegExpExecArray): TimeOfDay | undefined => {
    const to = minutesOf(match, 'b')
    const from = minutesOf(match, 'a')
    const isHalfSaidOnce = match.groups?.bAmPm && !match.groups.aAmPm
    // "6-8pm": the end says which half of the day it is.
    if (isHalfSaidOnce && from !== undefined && to !== undefined) {
      const morning = from % (12 * 60)
      const evening = morning + 12 * 60
      return toTimeRange(evening < to ? evening : morning, to)
    }
    return toTimeRange(from, to)
  }
  const isClearlyTime = ({groups = {}}: RegExpExecArray): boolean => {
    const hour = groups.aHour ?? ''
    const isDigits = /^\d+$/.test(hour)
    if (groups.aMinute) return true
    // "一" and "半" are parts of many other words.
    if (rules.dense && !isDigits && !hasDays && parts.length === 0) return false
    return Boolean(
      groups.at ||
      groups.part ||
      groups.aBefore ||
      groups.aClock ||
      groups.aAfter ||
      groups.aAmPm ||
      (isDigits &&
        (parts.length > 0 ||
          (hasDays && Number(hour) >= 13 && Number(hour) <= 22)))
    )
  }

  claim(rules.range, readRange)
  if (matches(rules.between, text)) claim(rules.betweenRange, readRange)
  rules.after.forEach((regex) => {
    claim(regex, (match) => {
      const from = minutesOf(match, 'a')
      const isLate = from !== undefined && from >= DAY_END
      return toTimeRange(from, isLate ? MIDNIGHT : DAY_END)
    })
  })
  rules.before.forEach((regex) => {
    claim(regex, (match) => {
      const to = minutesOf(match, 'a')
      return to !== undefined && to > DAY_START
        ? {from: DAY_START, to}
        : undefined
    })
  })
  findAll(rules.exact, sentence.rest).forEach((match) => {
    const minutes = isClearlyTime(match) ? minutesOf(match, 'a') : undefined
    const range = toTimeRange(minutes, minutes)
    if (!range) return
    claims.push(range)
    takeMatch(sentence, match)
  })

  const hasAlternative =
    claims.length > 0 && takeFirst(sentence, rules.alternative) !== undefined
  const hasStrayNumber = matches(rules.strayNumber, sentence.rest)
  const [onlyClaim, ...otherClaims] = claims
  const [onlyPart] = parts
  const isOnePart = parts.every(({part}) => part === onlyPart?.part)
  const isUnclear =
    isBroken ||
    otherClaims.length > 0 ||
    (!onlyClaim && !isOnePart) ||
    hasAlternative ||
    hasStrayNumber ||
    matches(rules.strayWord, sentence.rest)
  if (!onlyClaim) {
    parts.forEach(({match}) => {
      if (!sentence.rest.slice(match.index).startsWith(TAKEN)) {
        takeMatch(sentence, match)
      }
    })
  }
  const time = onlyClaim ?? (onlyPart && PART_TIMES[onlyPart.part])

  return {
    time: isUnclear ? undefined : time,
    saidTime: claims.length > 0 || parts.length > 0 || isBroken,
    saidHour: claims.length > 0 || isBroken,
    isUnclear,
    hasStrayNumber,
  }
}
