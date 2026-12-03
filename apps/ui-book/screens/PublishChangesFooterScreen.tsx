import {PublishChangesFooter, Theme, YStack} from '@vexl-next/ui'
import {Array} from 'effect'
import React from 'react'
import {Alert} from 'react-native'

export function PublishChangesFooterScreen(): React.JSX.Element {
  return (
    <YStack>
      {Array.map(
        ['light', 'dark'] satisfies ReadonlyArray<'light' | 'dark'>,
        (theme) => (
          <Theme key={theme} name={theme}>
            <YStack padding="$5" backgroundColor="$backgroundPrimary">
              <PublishChangesFooter
                hint="Only you can see these edits until you publish them."
                publishLabel="Publish 2 changes"
                discardLabel="Discard"
                onPublish={() => {
                  Alert.alert('Published')
                }}
                onDiscard={() => {
                  Alert.alert('Discarded')
                }}
              />
            </YStack>
          </Theme>
        )
      )}
    </YStack>
  )
}
