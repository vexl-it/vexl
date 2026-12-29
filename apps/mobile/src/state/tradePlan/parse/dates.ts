import {type Calendar} from './calendar'
import {foldPattern} from './fold'
import {compile, findAll, matches} from './regex'
import {takeAll, type Sentence} from './sentence'
import {type Vocabulary} from './vocabulary'

export interface DateRules {
  readonly dayAndMonthName: RegExp
  readonly monthNameAndDay: RegExp
  readonly dayAndMonthNumber: RegExp
  readonly numbers: RegExp
  readonly month: RegExp
  readonly months: readonly RegExp[]
  readonly listBefore: RegExp
  readonly listAfter: RegExp
}

export interface FoundDate {
  readonly start: number
  readonly end: number
  /** Undefined when it is a date, but not clear which one. */
  readonly offset: number | undefined
}

const ORDINAL = '(?:\\.|st|nd|rd|th|er|e|º|ª)?'
const YEAR = '(?:,? (?<year>20\\d\\d))?(?!\\d)'

export function createDateRules(vocabulary: Vocabulary): DateRules {
  const {pack, dense, raw, whole, prep} = vocabulary
  const months = pack.months.map(foldPattern)
  // "12月" has to win over "2月".
  const month = `(?<month>${[...months].reverse().join('|')})`
  const connector = `(?:[-,/&]|${raw('to')}|${raw('and')})`

  return {
    dayAndMonthName: compile(
      `(?<![\\d.,:])(?<day>\\d{1,2})${ORDINAL} ?(?:of |de |d')?${whole(month)}${YEAR}`
    ),
    monthNameAndDay: compile(
      dense
        ? `(?<!\\d)${month} ?(?<day>\\d{1,2})(?!\\d)[日号號]?`
        : `${whole(month)} (?:the )?(?<day>\\d{1,2})(?:st|nd|rd|th)?(?![\\d%]|[:.,/]\\d| ?(?:am|pm|h|k)(?![a-z]))${YEAR}`
    ),
    // Only the notation with both dots, "5.1.", always starts with the day.
    dayAndMonthNumber: compile(
      '(?<![\\d.,:])(?<day>\\d{1,2})\\.(?<space> ?)(?<month>0?[1-9]|1[0-2])\\.(?: ?(?<year>20\\d\\d)|(?<shortYear>\\d\\d))?(?!\\d)'
    ),
    // "24/7" is no date. The others can be read in two ways.
    numbers: compile(
      '(?<![\\d.,:/])(?!24/7)(?:\\d{1,2}/\\d{1,2}(?:/\\d{2,4})?|\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}-\\d{1,2}-(?:\\d{4}|\\d{2}))(?![\\d/])|(?<![\\d.,:])\\d{1,2}(?:st|nd|rd|th)(?![a-z])'
    ),
    month: compile(dense ? month : whole(month)),
    months: months.map((name) => compile(`^(?:${name})$`)),
    listBefore: compile(
      `(?:\\d(?:\\.|[a-z]{2})? ?${connector}|${whole(`${raw('after')}|${raw('before')}`)}) ?${prep}$`
    ),
    listAfter: compile(
      `^(?! ?${raw('at')} ?\\d) ?(?:-|${raw('to')}|${raw('and')}) ?\\d{1,2}(?![\\d:h]|\\.\\d\\d(?!\\.))`
    ),
  }
}

/** "17.10." at the end of a sentence can be a time as well. */
function couldBeTime(groups: Readonly<Record<string, string>>): boolean {
  return (
    groups.month?.length === 2 &&
    groups.space === '' &&
    !groups.year &&
    !groups.shortYear &&
    Number(groups.day) <= 24
  )
}

export function takeDates(
  sentence: Sentence,
  rules: DateRules,
  calendar: Calendar
): readonly FoundDate[] {
  const original = sentence.rest
  const read = (
    regex: RegExp,
    toMonth: (name: string) => number
  ): readonly FoundDate[] =>
    takeAll(sentence, regex).map((match) => {
      const groups = match.groups ?? {}
      const start = match.index
      const end = start + match[0].length
      const year = groups.year ?? (groups.shortYear && `20${groups.shortYear}`)
      const isUnclear =
        couldBeTime(groups) ||
        matches(rules.listBefore, original.slice(0, start)) ||
        matches(rules.listAfter, original.slice(end))
      return {
        start,
        end,
        offset: isUnclear
          ? undefined
          : calendar.dateOffset(
              Number(groups.day),
              toMonth(groups.month ?? ''),
              year ? Number(year) : undefined
            ),
      }
    })
  const monthNumber = (name: string): number =>
    rules.months.findIndex((month) => matches(month, name)) + 1

  const dates = [
    ...read(rules.dayAndMonthNumber, Number),
    ...read(rules.dayAndMonthName, monthNumber),
    ...read(rules.monthNameAndDay, monthNumber),
    ...read(rules.numbers, () => 0),
  ]
  // "In January". Short names and "march" are other words as well.
  const onlyMonths = findAll(rules.month, sentence.rest)
    .filter(
      ([name]) => name.includes('月') || (name.length >= 5 && name !== 'march')
    )
    .map(({index, 0: name}) => ({
      start: index,
      end: index + name.length,
      offset: undefined,
    }))
  return [...dates, ...onlyMonths]
}
