import {Typography, type TypographyVariant} from '@vexl-next/ui'
import {Array, Option, pipe} from 'effect'
import React from 'react'
import openUrl from '../../utils/openUrl'
import {parseMarkdownLinks} from './parseMarkdownLinks'

/** Renders `[label](https://…)` as tappable links. Nest it in a Typography. */
function TextWithMarkdownLinks({
  text,
  variant,
}: {
  readonly text: string
  readonly variant: TypographyVariant
}): React.ReactElement {
  return (
    <>
      {pipe(
        parseMarkdownLinks(text),
        Array.map((segment, index) =>
          Option.match(segment.url, {
            onNone: () => (
              <React.Fragment key={index}>{segment.text}</React.Fragment>
            ),
            onSome: (url) => (
              <Typography
                key={index}
                color="$foregroundPrimary"
                onPress={openUrl(url)}
                textDecorationLine="underline"
                variant={variant}
              >
                {segment.text}
              </Typography>
            ),
          })
        )
      )}
    </>
  )
}

export default TextWithMarkdownLinks
