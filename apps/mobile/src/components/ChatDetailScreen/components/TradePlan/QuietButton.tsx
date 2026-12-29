import {Typography} from '@vexl-next/ui'
import React from 'react'
import {XStack} from 'tamagui'

/** The rarer way out, next to the question it belongs to. */
export function QuietButton({
  children,
  onPress,
}: {
  readonly children: string
  readonly onPress: () => void
}): React.ReactElement {
  return (
    <XStack
      ai="center"
      px="$5"
      minHeight="$9.5"
      role="button"
      pressStyle={{opacity: 0.7}}
      onPress={onPress}
    >
      <Typography variant="descriptionBold" color="$foregroundSecondary">
        {children}
      </Typography>
    </XStack>
  )
}
