import {Theme, Typography, XStack, YStack} from '@vexl-next/ui'
import React from 'react'
import {ScrollView} from 'react-native'

interface ComponentScreenLayoutProps {
  readonly columnWidth?: number
  readonly title: string
  readonly demos: React.ComponentType
}

function ThemeSection({
  themeName,
  demos,
  width,
}: {
  readonly width?: number
  readonly themeName: 'light' | 'dark'
  readonly demos: React.ComponentType
}): React.JSX.Element {
  const Demos = demos

  return (
    <Theme name={themeName}>
      <YStack
        width={width}
        gap="$4"
        padding="$5"
        borderRadius="$5"
        backgroundColor="$backgroundPrimary"
      >
        <Typography variant="titlesSmall" color="$foregroundPrimary">
          {themeName === 'light' ? 'Light' : 'Dark'}
        </Typography>
        <Demos />
      </YStack>
    </Theme>
  )
}

export function ComponentScreenLayout({
  title,
  demos,
  columnWidth,
}: ComponentScreenLayoutProps): React.JSX.Element {
  const sections = (
    <>
      <ThemeSection themeName="light" demos={demos} width={columnWidth} />
      <ThemeSection themeName="dark" demos={demos} width={columnWidth} />
    </>
  )

  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <YStack padding="$5" gap="$5" backgroundColor="$backgroundPrimary">
        <Typography variant="tabLargeBold" color="$foregroundPrimary">
          {title}
        </Typography>
        {columnWidth ? (
          <ScrollView horizontal>
            <XStack gap="$5">{sections}</XStack>
          </ScrollView>
        ) : (
          sections
        )}
      </YStack>
    </ScrollView>
  )
}
