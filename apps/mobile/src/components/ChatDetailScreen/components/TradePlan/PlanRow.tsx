import {
  Calendar,
  ChevronDown,
  ChevronRight,
  MoneyBankNotes,
  PinGeolocation,
  Typography,
} from '@vexl-next/ui'
import React from 'react'
import {useTheme, XStack, YStack} from 'tamagui'

export const TERM_ICONS = {
  when: Calendar,
  where: PinGeolocation,
  amount: MoneyBankNotes,
}

/** One line of the plan. All of it can be tapped, what is inside opens then. */
export function PlanRow({
  detail,
  isExpanded,
  isSet = true,
  note,
  onPress,
  value,
}: {
  readonly detail?: string | undefined
  readonly isExpanded?: boolean
  /** Black is what the button below sends or what counts, the rest is grey. */
  readonly isSet?: boolean
  readonly note?: string | undefined
  readonly onPress?: (() => void) | undefined
  readonly value: string
}): React.ReactElement {
  const theme = useTheme()
  const Chevron = isExpanded ? ChevronDown : ChevronRight

  return (
    <XStack
      ai="center"
      gap="$3"
      px="$5"
      py="$4"
      minHeight="$9.5"
      {...(onPress
        ? {
            onPress,
            role: 'button',
            'aria-expanded': isExpanded,
            pressStyle: {opacity: 0.7},
          }
        : {})}
    >
      <YStack f={1} gap="$2">
        <XStack
          ai="center"
          jc="space-between"
          flexWrap="wrap"
          columnGap="$4"
          rowGap="$1"
        >
          <Typography
            variant={isSet ? 'paragraphSmallBold' : 'paragraphSmall'}
            color={isSet ? '$foregroundPrimary' : '$foregroundSecondary'}
            lineHeight="$3"
            flexShrink={1}
          >
            {value}
          </Typography>
          {detail ? (
            <Typography
              variant="description"
              color="$foregroundSecondary"
              flexShrink={1}
            >
              {detail}
            </Typography>
          ) : null}
        </XStack>
        {note ? (
          <Typography variant="description" color="$foregroundSecondary">
            {note}
          </Typography>
        ) : null}
      </YStack>
      {onPress ? (
        <Chevron size={20} color={theme.foregroundSecondary.get()} />
      ) : null}
    </XStack>
  )
}
