import {findAll, findFirst} from './regex'

/** Takes the place of understood words, so that nothing reads them twice. */
export const TAKEN = '¤'

export interface Sentence {
  /** What nobody explained yet. Same length as the original. */
  rest: string
  /** How many characters were understood. */
  covered: number
  /** Something was read, but the plan has no room for it. */
  isPartlyUsed?: boolean
}

function blank(sentence: Sentence, start: number, length: number): void {
  sentence.covered += length
  sentence.rest =
    sentence.rest.slice(0, start) +
    TAKEN.repeat(length) +
    sentence.rest.slice(start + length)
}

export function takeMatch(sentence: Sentence, match: RegExpExecArray): void {
  const {length} = match[0].trimEnd()
  blank(sentence, match.index, length)
}

export function takeFirst(
  sentence: Sentence,
  regex: RegExp
): RegExpExecArray | undefined {
  const match = findFirst(regex, sentence.rest)
  if (match) takeMatch(sentence, match)
  return match
}

export function takeAll(
  sentence: Sentence,
  regex: RegExp
): readonly RegExpExecArray[] {
  const found = findAll(regex, sentence.rest)
  found.forEach((match) => {
    takeMatch(sentence, match)
  })
  return found
}
