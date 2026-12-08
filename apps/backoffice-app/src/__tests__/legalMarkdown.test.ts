/** @jest-environment jsdom */
import * as Array from 'effect/Array'
import {pipe} from 'effect/Function'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {
  htmlToLegalMarkdown,
  parseLegalMarkdown,
} from '../components/legalDocuments/legalMarkdown'

describe('htmlToLegalMarkdown', () => {
  it('keeps the formatting of text copied from Google Docs', () => {
    const html = readFileSync(
      join(__dirname, 'fixtures/googleDocsClipboard.html'),
      'utf8'
    )

    expect(htmlToLegalMarkdown(html)).toBe(
      [
        '## 1. WELCOME',
        '',
        'Plain text with **bold** and *italic* and a [link](https://vexl.it/). Price is 5 \\* 3 and 1. item',
        '',
        'Second paragraph',
        'with a soft break.',
        '',
        '- First item',
        '- **Second item**',
        '',
        '1. Numbered',
        '',
        'underlined bad',
      ].join('\n')
    )
  })

  it('keeps paragraphs that start like a list, heading or rule as paragraphs', () => {
    const lines = [
      '4. Fees',
      '\u00a04. Fees',
      '7) Termination',
      '- note',
      '# tag',
      '* star',
      '+ plus',
      '---',
      '===',
      '___',
      '```',
      '~~~',
      '## heading',
      '- - -',
      '#hashtag',
      '-5 °C',
    ]
    const html = pipe(
      lines,
      Array.map((line) => `<p>Terms<br>${line}</p>`),
      Array.join('')
    )

    expect(parseLegalMarkdown(htmlToLegalMarkdown(html)).content).toEqual(
      Array.map(lines, (line) => ({
        type: 'paragraph',
        content: [
          {type: 'text', text: 'Terms'},
          {type: 'hardBreak'},
          {type: 'text', text: line},
        ],
      }))
    )
  })

  it('keeps real ordered lists', () => {
    expect(htmlToLegalMarkdown('<ol start="7"><li>Termination</li></ol>')).toBe(
      '7. Termination'
    )
  })
})
