'use client'

import {useMemo} from 'react'
import {RichTextPreview} from '../cms/RichTextPreview'
import {
  createLegalMarkdownExtensions,
  parseLegalMarkdown,
} from './legalMarkdown'

export function LegalDocumentPreview({markdown}: {readonly markdown: string}) {
  const content = useMemo(() => parseLegalMarkdown(markdown), [markdown])
  return (
    <RichTextPreview
      content={content}
      createExtensions={createLegalMarkdownExtensions}
    />
  )
}
