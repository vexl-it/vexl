/** Matches nothing. Stands for words a language does not have. */
export const NEVER = '(?!)'

/**
 * Everything is compiled as global, so that the shared expressions can be used
 * with `lastIndex`. `matchAll` would compile a copy on each call.
 */
export function compile(source: string): RegExp {
  return new RegExp(source, 'g')
}

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function findFirst(
  regex: RegExp,
  text: string
): RegExpExecArray | undefined {
  regex.lastIndex = 0
  const match = regex.exec(text)
  return match && match[0] !== '' ? match : undefined
}

export function findAll(
  regex: RegExp,
  text: string
): readonly RegExpExecArray[] {
  const found: RegExpExecArray[] = []
  regex.lastIndex = 0
  let match = regex.exec(text)
  while (match) {
    if (match[0] === '') regex.lastIndex++
    else found.push(match)
    match = regex.exec(text)
  }
  return found
}

export function matches(regex: RegExp, text: string): boolean {
  regex.lastIndex = 0
  return regex.test(text)
}

function splitAlternatives(pattern: string): readonly string[] {
  const alternatives: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < pattern.length; index++) {
    const character = pattern[index]
    if (character === '\\') index++
    else if (character === '(' || character === '[') depth++
    else if (character === ')' || character === ']') depth--
    else if (character === '|' && depth === 0) {
      alternatives.push(pattern.slice(start, index))
      start = index + 1
    }
  }
  return [...alternatives, pattern.slice(start)]
}

/** Regular expressions take the first alternative, we want the longest phrase. */
export function longestFirst(pattern: string): string {
  return [...splitAlternatives(pattern)]
    .sort((left, right) => right.length - left.length)
    .join('|')
}
