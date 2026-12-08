import {MarkdownManager} from '@tiptap/markdown'
import {generateJSON, type JSONContent} from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import {isSafeLink} from '../cms/richTextExtensions'

/** Markdown has no underline, and the app does not show images. */
export const createLegalMarkdownExtensions = () => [
  StarterKit.configure({
    underline: false,
    link: {openOnClick: false, isAllowedUri: isSafeLink},
  }),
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
