/** @jest-environment jsdom */
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {htmlToLegalMarkdown} from '../components/legalDocuments/legalMarkdown'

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

  it('keeps paragraphs that start like a list or heading as paragraphs', () => {
    expect(
      htmlToLegalMarkdown(
        '<p>4. Fees</p><p>- note<br># tag</p><ol start="7"><li>Termination</li></ol>'
      )
    ).toBe('4\\. Fees\n\n\\- note\n\\# tag\n\n7. Termination')
  })
})
