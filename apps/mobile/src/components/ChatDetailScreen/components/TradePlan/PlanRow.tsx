import {
  Calendar,
  CheckboxFilled,
  IconButton,
  Map,
  MoneyBankNotes,
  PencilWriteEdit,
  PinGeolocation,
  SquareOutline,
  Typography,
  XmarkCancelClose,
} from '@vexl-next/ui'
import React from 'react'
import {useTheme, XStack, YStack} from 'tamagui'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {useTranslation} from '../../../../utils/localization/I18nProvider'

export const TERM_ICONS = {
  when: Calendar,
  where: PinGeolocation,
  amount: MoneyBankNotes,
} as const

export function PlanRow({
  checked,
  detail,
  onChange,
  onPress,
  onRemove,
  onShowMap,
  term,
  value,
}: {
  /** Set when the row can be left out of the answer. */
  readonly checked?: boolean
  readonly detail?: string | undefined
  readonly onChange?: () => void
  readonly onPress?: () => void
  readonly onRemove?: () => void
  readonly onShowMap?: (() => void) | undefined
  readonly term: TermKey
  readonly value: string
}): React.ReactElement {
  const {t} = useTranslation()
  const theme = useTheme()
  const Icon =
    checked === undefined
      ? TERM_ICONS[term]
      : checked
        ? CheckboxFilled
        : SquareOutline

  return (
    <XStack ai="center" gap="$3" px="$5">
      <XStack
        f={1}
        ai="center"
        gap="$4"
        onPress={onPress}
        role={checked === undefined ? undefined : 'checkbox'}
        aria-checked={checked}
      >
        <Icon size={24} color={theme.foregroundPrimary.get()} />
        <YStack f={1} gap="$1">
          <Typography
            variant="paragraphSmallBold"
            color={
              checked === false ? '$foregroundSecondary' : '$foregroundPrimary'
            }
          >
            {value}
          </Typography>
          {detail ? (
            <Typography variant="description" color="$foregroundSecondary">
              {detail}
            </Typography>
          ) : null}
        </YStack>
      </XStack>
      {onShowMap ? (
        <IconButton
          backgroundColor="transparent"
          aria-label={t('marketplace.showOnMap')}
          onPress={onShowMap}
        >
          <Map size={20} color={theme.foregroundSecondary.get()} />
        </IconButton>
      ) : null}
      {onChange ? (
        <IconButton
          backgroundColor="transparent"
          aria-label={`${t('common.change')}: ${value}`}
          onPress={onChange}
        >
          <PencilWriteEdit size={20} color={theme.foregroundSecondary.get()} />
        </IconButton>
      ) : null}
      {onRemove ? (
        <IconButton
          backgroundColor="transparent"
          aria-label={t('tradePlan.remove')}
          onPress={onRemove}
        >
          <XmarkCancelClose size={20} color={theme.foregroundSecondary.get()} />
        </IconButton>
      ) : null}
    </XStack>
  )
}
