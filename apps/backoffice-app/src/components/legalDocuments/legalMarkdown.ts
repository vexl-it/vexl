import Paragraph from '@tiptap/extension-paragraph'
import {MarkdownManager} from '@tiptap/markdown'
import {generateJSON, type JSONContent} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {isSafeLink} from '../cms/richTextExtensions'

/** Keeps a paragraph line like "4. Fees" or "- note" from turning into a list or heading. */
const escapeBlockMarkers = (text: string): string =>
  text
    .replace(/^(\d+)([.)])(?=\s|$)/gm, '$1\\$2')
    .replace(/^([-+*#])(?=\s|$)/gm, '\\$1')

const LegalParagraph = Paragraph.extend({
  renderMarkdown(node, helpers, context) {
    return escapeBlockMarkers(this.parent?.(node, helpers, context) ?? '')
  },
})

/** Markdown has no underline, and the app does not show images. */
export const createLegalMarkdownExtensions = () => [
  StarterKit.configure({
    paragraph: false,
    underline: false,
    link: {openOnClick: false, isAllowedUri: isSafeLink},
  }),
  LegalParagraph,
]

const extensions = createLegalMarkdownExtensions()
const markdown = new MarkdownManager({
  extensions,
  // The app shows every new line in a paragraph as a line break.
  markedOptions: {breaks: true},
})

export const parseLegalMarkdown = (text: string): JSONContent =>
  markdown.parse(text)

/**
 * Turns formatted text copied from Google Docs, Word or a web page into
 * Markdown. Line breaks are plain new lines, like in the rest of the documents,
 * and empty paragraphs collapse into one blank line.
 */
export const htmlToLegalMarkdown = (html: string): string =>
  markdown
    .serialize(generateJSON(html, extensions))
    .replace(/ {2}\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
