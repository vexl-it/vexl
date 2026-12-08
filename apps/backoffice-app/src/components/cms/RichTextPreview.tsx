'use client'

import {
  EditorContent,
  useEditor,
  type Content,
  type Extensions,
} from '@tiptap/react'
import {useEffect, useState} from 'react'
import {createRichTextExtensions} from './richTextExtensions'

const EDITOR_PROPS = {attributes: {class: 'cms-content'}}

/**
 * Renders through the editor schema instead of `dangerouslySetInnerHTML`:
 * stored HTML is untrusted and a script here could read the admin token.
 */
export function RichTextPreview({
  content,
  createExtensions = createRichTextExtensions,
}: {
  readonly content: Content
  readonly createExtensions?: () => Extensions
}) {
  const [extensions] = useState(createExtensions)
  const editor = useEditor({
    extensions,
    editable: false,
    immediatelyRender: false,
    editorProps: EDITOR_PROPS,
  })

  useEffect(() => {
    editor?.commands.setContent(content)
  }, [editor, content])

  return <EditorContent editor={editor} />
}
