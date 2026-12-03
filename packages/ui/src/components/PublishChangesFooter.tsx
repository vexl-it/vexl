import React from 'react'
import {XStack, YStack} from '../primitives'
import {Button} from './Button'
import {InfoBox} from './InfoBox'

interface PublishChangesFooterProps {
  readonly hint: string
  readonly publishLabel: string
  readonly discardLabel: string
  readonly onPublish: () => void
  readonly onDiscard: () => void
}

export function PublishChangesFooter({
  hint,
  publishLabel,
  discardLabel,
  onPublish,
  onDiscard,
}: PublishChangesFooterProps): React.JSX.Element {
  return (
    <YStack gap="$3" paddingBottom="$3">
      <InfoBox variant="default">{hint}</InfoBox>
      <XStack gap="$3">
        <Button size="medium" variant="secondary" flex={1} onPress={onDiscard}>
          {discardLabel}
        </Button>
        <Button size="medium" variant="primary" flex={1} onPress={onPublish}>
          {publishLabel}
        </Button>
      </XStack>
    </YStack>
  )
}
