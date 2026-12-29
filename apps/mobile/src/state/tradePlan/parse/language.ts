import {createClockRules, type ClockRules} from './clock'
import {createDayRules, type DayRules} from './days'
import {foldPattern} from './fold'
import {PACKS} from './packs'
import {compile} from './regex'
import {createVocabulary, type Vocabulary} from './vocabulary'

/** One language, ready to read sentences. Compiled once. */
export interface Language {
  readonly vocabulary: Vocabulary
  /** Any word about days or times. Without one there is nothing to read. */
  readonly trigger: RegExp
  readonly refusal: RegExp
  readonly possibleRefusal: RegExp
  readonly past: RegExp
  readonly days: DayRules
  readonly clock: ClockRules
}

const languages = new Map<string, Language>()

function createTrigger({pack, word, whole, raw, day}: Vocabulary): RegExp {
  const numbers = pack.numbers.map(foldPattern).join('|')
  const months = pack.months.map(foldPattern).join('|')
  return compile(
    [
      day,
      word('today'),
      word('tomorrow'),
      word('dayAfterTomorrow'),
      word('later'),
      word('weekend'),
      word('weekdays'),
      word('thisWeek'),
      word('nextWeek'),
      word('any'),
      word('morning'),
      word('noon'),
      word('afternoon'),
      word('evening'),
      whole(months),
      whole(`${raw('at')} ?(?:\\d{1,2}|${numbers})`),
      whole(`(?:${numbers}) ?${raw('hour')}`),
      '\\d(?:am| ?pm)(?![a-z])',
    ].join('|')
  )
}

export function getLanguage(code: string): Language | undefined {
  const known = languages.get(code)
  if (known) return known
  const pack = PACKS[code]
  if (!pack) return undefined

  const vocabulary = createVocabulary(pack)
  const language: Language = {
    vocabulary,
    trigger: createTrigger(vocabulary),
    refusal: compile(vocabulary.word('not')),
    possibleRefusal: compile(vocabulary.word('maybeNot')),
    past: compile(vocabulary.word('past')),
    days: createDayRules(vocabulary),
    clock: createClockRules(vocabulary, code),
  }
  languages.set(code, language)
  return language
}
