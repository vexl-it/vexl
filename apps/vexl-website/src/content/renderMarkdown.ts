import {Array, pipe} from 'effect'
import {type Nodes, type PhrasingContent} from 'mdast'
import {fromMarkdown} from 'mdast-util-from-markdown'
import {toHast} from 'mdast-util-to-hast'
import {type ReactElement} from 'react'
import {toReact} from './blogRichText'
import {sanitizeTree} from './sanitizePostHtml'

const withLineBreaks = (content: PhrasingContent[]): PhrasingContent[] =>
  Array.flatMap(content, (node): PhrasingContent[] => {
    if (node.type === 'text')
      return pipe(
        node.value.split(/[ \t]*\n[ \t]*/),
        Array.map((value): PhrasingContent => ({type: 'text', value})),
        Array.intersperse<PhrasingContent>({type: 'break'})
      )
    if ('children' in node)
      return [{...node, children: withLineBreaks(node.children)}]
    return [node]
  })

/** The app shows every new line in a paragraph as a line break, so does the website. */
function breakLines(node: Nodes): void {
  if (node.type === 'paragraph' || node.type === 'heading')
    node.children = withLineBreaks(node.children)
  else if ('children' in node)
    for (const child of node.children) breakLines(child)
}

export function renderMarkdown(markdown: string): ReactElement {
  const tree = fromMarkdown(markdown)
  breakLines(tree)
  const hast = toHast(tree)
  return toReact(
    sanitizeTree({
      type: 'root',
      children: hast.type === 'root' ? hast.children : [hast],
    })
  )
}
