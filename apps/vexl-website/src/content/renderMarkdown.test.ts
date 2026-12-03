import {renderToStaticMarkup} from 'react-dom/server'
import {describe, expect, it} from 'vitest'
import {renderMarkdown} from './renderMarkdown'

const render = (markdown: string): string =>
  renderToStaticMarkup(renderMarkdown(markdown))

describe('renderMarkdown', () => {
  it('breaks lines where the app does', () => {
    expect(render('## 1. TITLE\nFirst line\n Second **bold\nline**')).toBe(
      '<h2>1. TITLE</h2>\n<p>First line<br/>\nSecond <strong>bold<br/>\nline</strong></p>'
    )
  })

  it('keeps only the allowlisted markup', () => {
    expect(
      render(
        '<script>alert(1)</script>\n\n[bad](javascript:alert(1)) [ext](https://example.com) ![x](https://evil.example/x.png)'
      )
    ).toBe(
      '<p><a>bad</a> <a href="https://example.com" rel="noopener noreferrer">ext</a> </p>'
    )
  })
})
