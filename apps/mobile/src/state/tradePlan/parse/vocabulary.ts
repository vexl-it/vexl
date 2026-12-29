import {foldPattern, LETTER} from './fold'
import {type LanguagePack} from './packs/types'
import {compile, longestFirst, matches, NEVER} from './regex'

type WordKey = {
  [Key in keyof LanguagePack]-?: LanguagePack[Key] extends string | undefined
    ? Key
    : never
}[keyof LanguagePack]

/** Folded words of one language and the ways to put them together. */
export interface Vocabulary {
  readonly pack: LanguagePack
  readonly dense: boolean
  /** The words on their own, usable inside of a longer expression. */
  readonly raw: (key: WordKey) => string
  /** The same, but only as whole words. */
  readonly word: (key: WordKey) => string
  readonly whole: (pattern: string) => string
  /** What separates two words. */
  readonly gap: string
  readonly prep: string
  readonly day: string
  readonly weekdayIndex: (found: string) => number
}

export function createVocabulary(pack: LanguagePack): Vocabulary {
  const dense = pack.dense === true
  const whole = (pattern: string): string =>
    dense
      ? `(?:${pattern})`
      : `(?<![${LETTER}\\d])(?:${pattern})(?![${LETTER}\\d])`
  const raw = (key: WordKey): string => {
    const words = pack[key]
    return words ? `(?:${longestFirst(foldPattern(words))})` : NEVER
  }
  const days = pack.days.map((day) => `(?:${longestFirst(foldPattern(day))})`)
  const exactDays = days.map((day) => compile(`^(?:${day})$`))

  return {
    pack,
    dense,
    raw,
    whole,
    word: (key) => whole(raw(key)),
    gap: dense ? '' : ' ',
    prep: `(?:${raw('prep')}${dense ? ' ?' : ' '})?`,
    day: whole(days.join('|')),
    weekdayIndex: (found) =>
      exactDays.findIndex((day) => matches(day, found.trim())),
  }
}
