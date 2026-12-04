import {Option} from 'effect'
import {parseMarkdownLinks} from './parseMarkdownLinks'

describe('parseMarkdownLinks', () => {
  it('splits text around https links', () => {
    expect(
      parseMarkdownLinks(
        'Read [the blog](https://vexl.it/blog) or [FAQ](https://vexl.it/faq).'
      )
    ).toEqual([
      {text: 'Read ', url: Option.none()},
      {text: 'the blog', url: Option.some('https://vexl.it/blog')},
      {text: ' or ', url: Option.none()},
      {text: 'FAQ', url: Option.some('https://vexl.it/faq')},
      {text: '.', url: Option.none()},
    ])
  })

  it('keeps text without links as is', () => {
    expect(parseMarkdownLinks('No links [here]')).toEqual([
      {text: 'No links [here]', url: Option.none()},
    ])
  })

  it('does not turn non-https links into links', () => {
    expect(parseMarkdownLinks('[x](http://vexl.it)')).toEqual([
      {text: '[x](http://vexl.it)', url: Option.none()},
    ])
  })
})
