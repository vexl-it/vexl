import {Array, Option, pipe} from 'effect'

export interface TextSegment {
  readonly text: string
  readonly url: Option.Option<string>
}

// The capture groups make `split` interleave plain text, link label and url.
const MARKDOWN_LINK = /\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/

export const parseMarkdownLinks = (text: string): readonly TextSegment[] =>
  pipe(
    text.split(MARKDOWN_LINK),
    Array.chunksOf(3),
    Array.flatMap(([plain, label, url]) => [
      {text: plain, url: Option.none()},
      ...(label !== undefined && url !== undefined
        ? [{text: label, url: Option.some(url)}]
        : []),
    ]),
    Array.filter(({text}) => text !== '')
  )
