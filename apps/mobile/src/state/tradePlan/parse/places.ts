import {fold, LETTER} from './fold'
import {compile, escapeRegex, findAll, matches} from './regex'
import {takeMatch, type Sentence} from './sentence'

export interface PlanPlace {
  readonly id: string
  readonly names: readonly string[]
}

interface PlaceRules {
  readonly any: RegExp
  readonly places: ReadonlyArray<{
    readonly id: string
    readonly pattern: RegExp
  }>
}

const CACHE_SIZE = 20
const ARABIC = /[\u0620-\u06ff]/
const WITHOUT_SPACES = /[\u3040-\u30ff\u3400-\u9fff]/
const ALPHABET = 'a-z\\u00df-\\u052f'
const NOT_IN_WORDS = new RegExp(
  `[^\\d${LETTER}\\u3040-\\u30ff\\u3400-\\u9fff]+`
)

const rulesByPlaces = new Map<string, PlaceRules>()

/** Endings change the last consonant: Letka, v Letce. Můstek, na Můstku. */
function bendStem(stem: string): string {
  const escaped = escapeRegex(stem.slice(0, -1))
  if (/e[kc]$/.test(stem)) return `${escapeRegex(stem.slice(0, -2))}e?[kc]`
  if (stem.endsWith('k')) return `${escaped}[kc]`
  if (stem.endsWith('h')) return `${escaped}[hz]`
  return escapeRegex(stem)
}

/** A word of a name with a short ending: Letná, na Letné, z Letnou. */
function wordPattern(word: string): string {
  if (WITHOUT_SPACES.test(word) || ARABIC.test(word) || /\d/.test(word)) {
    return escapeRegex(word)
  }
  const stem = word.replace(/(?:um|[aeiouyаеиоуя])$/, '')
  if (stem.length < 4) return escapeRegex(word)
  const finnish = `${escapeRegex(word)}(?:ss|st|ll|lt)[ae]|${escapeRegex(word)}lle`
  // "Letní" is no form of Letná, it means summer.
  const ending = word.endsWith('a')
    ? `(?!i)[${ALPHABET}]{0,3}`
    : `[${ALPHABET}]{0,3}`
  return `(?:${finnish}|${bendStem(stem)}${ending})`
}

function namePattern(name: string): string | undefined {
  const folded = fold(name)
  const words = folded.split(NOT_IN_WORDS).filter((word) => word !== '')
  const letters = words.join('')
  if (letters.length < (WITHOUT_SPACES.test(letters) ? 2 : 3)) return undefined

  const pattern = words.map(wordPattern).join("[ .,'-]{0,2}")
  if (WITHOUT_SPACES.test(letters)) return pattern
  return ARABIC.test(letters)
    ? `(?<![${LETTER}])(?:[وبلف]?(?:ال)?)?(?:${pattern})(?![${LETTER}])`
    : `(?<![${ALPHABET}\\d])(?:${pattern})(?![${ALPHABET}\\d])`
}

function createPlaceRules(places: readonly PlanPlace[]): PlaceRules {
  const patterns = places.map(({id, names}) => ({
    id,
    names: names.flatMap((name) => namePattern(name) ?? []),
  }))
  const longestNames = patterns
    .flatMap(({names}) => names)
    .sort((left, right) => right.length - left.length)
  return {
    any: compile(longestNames.join('|') || '(?!)'),
    places: patterns.map(({id, names}) => ({
      id,
      pattern: compile(`^(?:${names.join('|') || '(?!)'})$`),
    })),
  }
}

function getPlaceRules(places: readonly PlanPlace[]): PlaceRules {
  const key = places
    .map(({id, names}) => [id, ...names].join('\n'))
    .join('\n\n')
  const known = rulesByPlaces.get(key)
  if (known) return known
  if (rulesByPlaces.size >= CACHE_SIZE) rulesByPlaces.clear()
  const rules = createPlaceRules(places)
  rulesByPlaces.set(key, rules)
  return rules
}

/** Takes all names out of the sentence. Two different places are no place. */
export function takePlace(
  sentence: Sentence,
  places: readonly PlanPlace[]
): string | undefined {
  if (places.length === 0) return undefined
  const rules = getPlaceRules(places)
  const ids = findAll(rules.any, sentence.rest).flatMap((match) => {
    takeMatch(sentence, match)
    return rules.places
      .filter(({pattern}) => matches(pattern, match[0]))
      .map(({id}) => id)
  })
  return ids.every((id) => id === ids[0]) ? ids[0] : undefined
}
