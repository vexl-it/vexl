import {Array, pipe} from 'effect'
import React from 'react'
import {getTokens, styled, useTheme} from 'tamagui'

import type {IconProps} from '../icons/types'
import {XStack, YStack} from '../primitives'
import {getButtonPressProps} from './getButtonPressProps'
import {Typography} from './Typography'

export interface DetailRowProps {
  readonly label: string
  readonly value: string | readonly string[]
  readonly numberOfLines?: number
  readonly icon?: React.ComponentType<IconProps>
  readonly onPress?: () => void
}

const Row = styled(XStack, {
  name: 'DetailRow',
  alignItems: 'flex-start',
  gap: '$5',
})

export function DetailRow({
  label,
  value,
  numberOfLines,
  icon: Icon,
  onPress,
}: DetailRowProps): React.JSX.Element {
  const theme = useTheme()
  const lines = typeof value === 'string' ? [value] : value

  return (
    <Row {...getButtonPressProps(onPress, [label, ...lines].join(', '))}>
      <XStack ai="center" gap="$2" flexShrink={0}>
        <Typography
          variant="micro"
          color="$foregroundSecondary"
          numberOfLines={1}
        >
          {label}
        </Typography>
        {Icon ? (
          <Icon
            size={getTokens().size.$5.val}
            color={theme.foregroundSecondary.get()}
          />
        ) : null}
      </XStack>
      <YStack flex={1} ai="flex-end" gap="$2">
        {pipe(
          lines,
          Array.map((line, index) => (
            <Typography
              key={index}
              variant="descriptionBold"
              color="$foregroundPrimary"
              textAlign="right"
              numberOfLines={numberOfLines}
            >
              {index < lines.length - 1 ? `${line},` : line}
            </Typography>
          ))
        )}
      </YStack>
    </Row>
  )
}
