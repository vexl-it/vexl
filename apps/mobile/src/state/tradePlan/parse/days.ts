import {Array, Order, pipe} from 'effect'
import {isWeekend, offsetsBetween, type Calendar} from './calendar'
import {createDateRules, takeDates, type DateRules} from './dates'
import {foldPattern} from './fold'
import {compile, findAll, findFirst, matches, NEVER} from './regex'
import {takeAll, takeFirst, type Sentence} from './sentence'
import {type Vocabulary} from './vocabulary'

type MentionKind = 'weekday' | 'date' | 'range' | 'relative'

/** Days somebody wrote, and where. */
interface Mention {
  readonly kind: MentionKind
  readonly start: number
  readonly end: number
  readonly days: readonly number[]
}

export interface DayReading {
  /** Offsets from today, sorted. Empty when nothing is certain. */
  readonly days: readonly number[]
  readonly saidDays: boolean
  /** Some day was meant that we cannot tell for sure. */
  readonly unclear: boolean
  readonly hasExceptions: boolean
  /** Days alone in a longer sentence are usually small talk. */
  readonly couldBeChatter: boolean
  readonly weekdayCount: number
}

export interface DayRules {
  readonly dates: DateRules
  readonly later: RegExp
  readonly dayAfterTomorrow: RegExp
  readonly exceptBefore: RegExp
  readonly notBefore: RegExp
  readonly exceptAfter: RegExp
  readonly exceptLeft: RegExp
  readonly nextWeekDays: RegExp
  readonly nextWeek: RegExp
  readonly rangeAfter: RegExp
  readonly unclear: RegExp
  readonly weekend: RegExp
  readonly range: RegExp
  readonly shortRange: RegExp
  readonly shortList: RegExp
  readonly shortBeforeTime: RegExp
  readonly day: RegExp
  readonly anyDay: RegExp
  readonly today: RegExp
  readonly tomorrow: RegExp
  readonly any: RegExp
  readonly thisWeek: RegExp
  readonly weekdays: RegExp
  readonly separator: RegExp
  readonly weekdayIndex: (found: string) => number
  readonly shortIndex: (found: string) => number
  /** "Friday not" says the same as "all but Friday" in these languages. */
  readonly exceptAfterMeansOthers: boolean
  readonly dense: boolean
}

export function createDayRules(vocabulary: Vocabulary): DayRules {
  const {pack, dense, raw, word, whole, gap, prep, day} = vocabulary
  const short = pack.short?.map(foldPattern) ?? []
  const shortDay = short.length > 0 ? whole(short.join('|')) : NEVER
  const anyDay = `(?:${day}|${shortDay})`
  const and = `(?:[,/&+、]|${raw('and')})`
  const list = `${day}(?: ?${and}? ?${prep}${day})*`
  const near = `(?:${day}|${word('today')}|${word('tomorrow')})`
  const to = `(?:-|${word('to')})`
  const between = `(?:${raw('between')} ?${prep}(?<first>${day}) ?${raw('and')} ?${prep}(?<second>${day}))`
  const isExcept = `(?:${word('except')})${gap}${prep}`

  return {
    dates: createDateRules(vocabulary),
    later: compile(word('later')),
    dayAfterTomorrow: compile(word('dayAfterTomorrow')),
    exceptBefore: compile(
      `${isExcept}(?:${list}|${shortDay})(?:${gap}${word('exceptAfter')})?`
    ),
    notBefore: compile(
      `${whole(`${raw('not')}|${raw('maybeNot')}`)}${gap}${prep}${day}`
    ),
    exceptAfter: compile(`${list} ?,? ?${word('exceptAfter')}`),
    exceptLeft: compile(word('except')),
    nextWeekDays: compile(
      `${word('nextWeek')} ?,? ?${prep}${list}|${dense ? raw('nextDay') : word('nextDay')}${gap}${list}|${list} ?${prep}${word('nextWeek')}`
    ),
    nextWeek: compile(word('nextWeek')),
    rangeAfter: compile(`^ ?${to} ?${prep}${anyDay}`),
    unclear: compile(
      [
        `${whole([raw('after'), raw('before'), raw('unclearBefore')].join('|'))} ?${prep}${near}`,
        `${whole(`${raw('unclearBefore')}|${raw('nextDay')}`)} ?${prep}${word('weekend')}`,
        // "El jueves 7 a las 18": the 7 is a date.
        `${day} \\d{1,2} (?=${raw('at')} ?\\d)`,
        `(?:${day}|${word('weekend')}) ?${whole([raw('unclearAfter'), raw('afterPost'), raw('beforePost')].join('|'))}`,
      ].join('|')
    ),
    weekend: compile(word('weekend')),
    range: compile(
      `${between}|(?<from>${near}) ?${to} ?${prep}(?<to>${day}|${word('tomorrow')})(?! ?${raw('exceptAfter')})`
    ),
    shortRange: compile(`(?<from>${shortDay}) ?${to} ?(?<to>${shortDay})`),
    shortList: compile(
      short.length > 0 ? `${anyDay}(?: ?${and} ?${prep}${anyDay})+` : NEVER
    ),
    // "Do um 17 Uhr": likely the day, but the German "so" is "so" as well.
    shortBeforeTime: compile(
      `(?!(?:so|${raw('after')}|${raw('before')}) )${shortDay} (?=${word('at')}|\\d{1,2}(?::\\d| ?${raw('hour')}))`
    ),
    day: compile(day),
    anyDay: compile(anyDay),
    today: compile(word('today')),
    tomorrow: compile(word('tomorrow')),
    any: compile(word('any')),
    thisWeek: compile(word('thisWeek')),
    weekdays: compile(word('weekdays')),
    separator: compile(
      `^ ?(?:${and} ?)*(?:(?:${raw('prep')}|${raw('and')}|${raw('at')}) ?)*$`
    ),
    weekdayIndex: vocabulary.weekdayIndex,
    shortIndex: (found) => short.indexOf(found.trim()),
    dense,
    exceptAfterMeansOthers: dense,
  }
}

const byStart = Order.mapInput(Order.number, ({start}: Mention) => start)

function contains(outer: Mention, inner: Mention): boolean {
  return inner.days.every((day) => outer.days.includes(day))
}

/** "The weekend, Saturday or Sunday": the more exact words count. */
function dropRepeated(mentions: readonly Mention[]): readonly Mention[] {
  const wide = mentions.find(
    (mention) =>
      mention.days.length > 1 &&
      mentions.some((other) => other !== mention) &&
      mentions.every((other) => contains(mention, other))
  )
  return wide ? mentions.filter((mention) => mention !== wide) : mentions
}

/** "Tuesday 12.1.": the date says which Tuesday, if it is one. */
function mergeWeekdaysOfDates(
  mentions: readonly Mention[],
  original: string,
  calendar: Calendar
): readonly Mention[] {
  const merged: Mention[] = []
  for (const mention of mentions) {
    const previous = merged.at(-1)
    const isSameDay =
      previous !== undefined &&
      previous.kind !== mention.kind &&
      [previous, mention].every(
        ({kind, days}) =>
          (kind === 'weekday' || kind === 'date') && days.length === 1
      ) &&
      /^[ ,.(]{1,3}$/.test(original.slice(previous.end, mention.start)) &&
      calendar.weekdayOf(previous.days[0] ?? 0) ===
        calendar.weekdayOf(mention.days[0] ?? 0)
    if (isSameDay) {
      const date = previous.kind === 'date' ? previous : mention
      merged.pop()
      merged.push({...date, start: previous.start, end: mention.end})
    } else merged.push(mention)
  }
  return merged
}

/** Two days with anything but a plain "and" or "or" in between are unclear. */
function areJoined(
  mentions: readonly Mention[],
  original: string,
  separator: RegExp
): boolean {
  return mentions.every((mention, index) => {
    const next = mentions[index + 1]
    if (!next) return true
    const between = original.slice(mention.end, next.start)
    const areSame = contains(mention, next) && contains(next, mention)
    return areSame || (/\S/.test(between) && matches(separator, between))
  })
}

export function readDays(
  sentence: Sentence,
  rules: DayRules,
  calendar: Calendar,
  textLength: number
): DayReading {
  const original = sentence.rest
  const mentions: Mention[] = []
  const excluded = new Set<number>()
  let unclear = false
  let meansOthers = false

  const takeMentions = (
    regex: RegExp,
    kind: MentionKind,
    toDays: (match: RegExpExecArray) => readonly number[]
  ): boolean => {
    const found = takeAll(sentence, regex)
    found.forEach((match) => {
      const start = match.index
      const end = start + match[0].length
      mentions.push({kind, start, end, days: toDays(match)})
    })
    return found.length > 0
  }
  const weekdayOf = (found: string): number => {
    const index = rules.weekdayIndex(found)
    return index >= 0 ? index : rules.shortIndex(found)
  }
  const weekdaysIn = (text: string, regex: RegExp): readonly number[] =>
    findAll(regex, text).map(([found]) => weekdayOf(found))
  const exclude = (regex: RegExp, others: boolean): void => {
    takeAll(sentence, regex).forEach(([found]) => {
      weekdaysIn(found, others ? rules.anyDay : rules.day).forEach((weekday) =>
        excluded.add(weekday)
      )
      meansOthers ||= others
    })
  }
  const offsetOf = (found: string): number => {
    if (matches(rules.tomorrow, found)) return 1
    if (matches(rules.today, found)) return 0
    return calendar.upcoming(weekdayOf(found))
  }
  const rangeOf = ({groups = {}}: RegExpExecArray): readonly number[] => {
    const from = offsetOf(groups.from ?? groups.first ?? '')
    const to = offsetOf(groups.to ?? groups.second ?? '')
    return offsetsBetween(from, to < from ? to + 7 : to)
  }

  for (const {start, end, offset} of takeDates(
    sentence,
    rules.dates,
    calendar
  )) {
    if (offset === undefined) unclear = true
    else mentions.push({kind: 'date', start, end, days: [offset]})
  }
  unclear = takeAll(sentence, rules.later).length > 0 || unclear
  takeMentions(rules.dayAfterTomorrow, 'relative', () => [2])

  exclude(rules.exceptBefore, true)
  exclude(rules.notBefore, false)
  exclude(rules.exceptAfter, rules.exceptAfterMeansOthers)

  const nextWeekMatch = findFirst(rules.nextWeekDays, sentence.rest)
  if (nextWeekMatch) {
    const end = nextWeekMatch.index + nextWeekMatch[0].length
    unclear ||= matches(rules.rangeAfter, sentence.rest.slice(end))
    takeMentions(rules.nextWeekDays, 'weekday', ([found]) =>
      weekdaysIn(found, rules.day).map(calendar.inNextWeek)
    )
  }
  const saysNextWeek = takeMentions(
    rules.nextWeek,
    'range',
    () => calendar.nextWeek
  )

  const ranged = takeMentions(rules.range, 'range', rangeOf)
  const shortRanged = takeMentions(rules.shortRange, 'range', rangeOf)
  unclear = takeAll(sentence, rules.unclear).length > 0 || unclear
  const saysWeekend = takeMentions(rules.weekend, 'range', () =>
    calendar.restOfWeek.filter((day) => isWeekend(calendar.weekdayOf(day)))
  )
  // On a Sunday it is not clear which weekend is meant.
  if (saysWeekend && calendar.weekdayOf(0) === 0) unclear = true

  takeMentions(rules.shortList, 'weekday', ([found]) =>
    weekdaysIn(found, rules.anyDay).map(calendar.upcoming)
  )
  takeMentions(rules.day, 'weekday', ([found]) => [
    calendar.upcoming(weekdayOf(found)),
  ])
  unclear = takeAll(sentence, rules.shortBeforeTime).length > 0 || unclear
  takeMentions(rules.today, 'relative', () => [0])
  takeMentions(rules.tomorrow, 'relative', () => [1])

  const saysAny = takeFirst(sentence, rules.any) !== undefined
  const saysThisWeek = takeFirst(sentence, rules.thisWeek) !== undefined
  const saysWeekdays = takeFirst(sentence, rules.weekdays) !== undefined
  if (saysThisWeek && saysNextWeek) unclear = true

  const clear = dropRepeated(
    mergeWeekdaysOfDates(Array.sort(mentions, byStart), original, calendar)
  )
  const wide =
    saysWeekdays || saysAny || saysThisWeek || meansOthers
      ? calendar.restOfWeek
      : []
  const named = clear.flatMap(({days}) => days)
  const isIncluded = (day: number): boolean => {
    const weekday = calendar.weekdayOf(day)
    return !excluded.has(weekday) && !(saysWeekdays && isWeekend(weekday))
  }
  const days = pipe(
    named.length > 0 ? named : wide,
    Array.dedupe,
    Array.filter(isIncluded),
    Array.sort(Order.number)
  )
  const joined = areJoined(clear, original, rules.separator)
  const weekdays = clear.filter(({kind}) => kind === 'weekday')
  const isCertain =
    !unclear && joined && !matches(rules.exceptLeft, sentence.rest)

  return {
    days: isCertain ? days : [],
    saidDays: named.length > 0 || wide.length > 0 || excluded.size > 0,
    unclear,
    hasExceptions: excluded.size > 0,
    couldBeChatter:
      textLength > (rules.dense ? 12 : 25) &&
      excluded.size === 0 &&
      !ranged &&
      !shortRanged &&
      !saysWeekend &&
      !clear.some(({kind}) => kind === 'date') &&
      (days.length === 1 ||
        weekdays.length === 0 ||
        weekdays.every(({start, end}) => end - start <= 3)),
    weekdayCount: weekdays.length,
  }
}
