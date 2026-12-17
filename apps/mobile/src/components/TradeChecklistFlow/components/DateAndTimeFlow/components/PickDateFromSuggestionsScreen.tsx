import {type AvailableDateTimeOption} from '@vexl-next/domain/src/general/tradeChecklist'
import {Button, Typography, XmarkCancelClose} from '@vexl-next/ui'
import {Array, pipe} from 'effect'
import {atom, useAtomValue, type Atom} from 'jotai'
import {splitAtom} from 'jotai/utils'
import {DateTime} from 'luxon'
import React, {useCallback} from 'react'
import {TouchableOpacity} from 'react-native'
import {XStack, YStack, useTheme} from 'tamagui'
import type {TradeChecklistStackScreenProps} from '../../../../../navigationTypes'
import atomKeyExtractor from '../../../../../utils/atomUtils/atomKeyExtractor'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {
  formatDate,
  formatTime,
  type FormattingLocale,
} from '../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import unixMillisecondsToLocaleDateTime from '../../../../../utils/unixMillisecondsToLocaleDateTime'
import {useAtomValueRefreshOnFocus} from '../../../../../utils/useFocusMemo'
import {TradeChecklistItemPageLayout} from '../../TradeChecklistItemPageLayout'
import {checkIsOldDateTimeMessage, convertDateTimesToNewFormat} from '../utils'

interface DateSuggestion {
  data: AvailableDateTimeOption
  outdated: boolean
  slotLabels: string[]
}

function createOptionsFromChosenDays(
  days: AvailableDateTimeOption[],
  locale: FormattingLocale
): DateSuggestion[] {
  // TODO: remove this logic once all devices update to new checklist DateTime format
  const daysOptions = checkIsOldDateTimeMessage(days)
    ? convertDateTimesToNewFormat(days)
    : days

  return pipe(
    days,
    Array.dedupeWith((a, b) => a.date === b.date),
    Array.map((day) => ({
      data: day,
      outdated: day.date < DateTime.now().startOf('day').toMillis(),
      slotLabels: pipe(
        daysOptions,
        Array.filter((option) => option.date === day.date),
        Array.map((option) =>
          formatTime(
            unixMillisecondsToLocaleDateTime(option.to).toMillis(),
            locale
          )
        )
      ),
    }))
  )
}

type Props = TradeChecklistStackScreenProps<'PickDateFromSuggestions'>

function getDateLabels(
  date: AvailableDateTimeOption['date'],
  locale: FormattingLocale
): Readonly<{
  weekday: string
  label: string
}> {
  const localizedDate = unixMillisecondsToLocaleDateTime(date)

  return {
    weekday: formatDate(localizedDate.toMillis(), locale, {
      weekday: 'long',
    }),
    label: formatDate(localizedDate.toMillis(), locale, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }),
  }
}

function DateSuggestionCard({
  itemAtom,
  onPress,
}: {
  itemAtom: Atom<DateSuggestion>
  onPress: (item: AvailableDateTimeOption) => void
}): React.ReactElement {
  const {t} = useTranslation()
  const item = useAtomValue(itemAtom)
  const theme = useTheme()
  const locale = useAtomValue(formattingLocaleAtom)
  const {label, weekday} = getDateLabels(item.data.date, locale)
  const primaryTextColor = item.outdated
    ? theme.foregroundTertiary.get()
    : theme.foregroundPrimary.get()
  const secondaryTextColor = item.outdated
    ? theme.foregroundTertiary.get()
    : theme.foregroundSecondary.get()

  return (
    <TouchableOpacity
      disabled={item.outdated}
      activeOpacity={0.85}
      onPress={() => {
        onPress(item.data)
      }}
    >
      <XStack
        alignItems="center"
        justifyContent="space-between"
        backgroundColor={theme.backgroundSecondary.get()}
        borderRadius="$5"
        paddingHorizontal="$5"
        paddingVertical="$5"
        opacity={item.outdated ? 0.6 : 1}
      >
        <YStack flex={1} gap="$2">
          <Typography variant="micro" color={secondaryTextColor}>
            {weekday}
          </Typography>
          <Typography variant="paragraphSmall" color={primaryTextColor}>
            {label}
          </Typography>
        </YStack>
        <YStack alignItems="flex-end" gap="$2" maxWidth="45%" flexShrink={1}>
          <Typography
            variant="micro"
            color={secondaryTextColor}
            textAlign="right"
          >
            {item.outdated
              ? t('common.outdated')
              : t('tradeChecklist.dateAndTime.timeSlots', {
                  count: item.slotLabels.length,
                })}
          </Typography>
          {Array.isNonEmptyArray(item.slotLabels) && (
            <Typography
              variant="description"
              color={
                item.outdated
                  ? theme.foregroundTertiary.get()
                  : theme.accentHighlightSecondary.get()
              }
              textAlign="right"
              numberOfLines={2}
            >
              {item.slotLabels.join(', ')}
            </Typography>
          )}
        </YStack>
      </XStack>
    </TouchableOpacity>
  )
}

export default function PickDateFromSuggestionsScreen({
  navigation,
  route: {
    params: {chosenDateTimes},
  },
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const theme = useTheme()
  const locale = useAtomValue(formattingLocaleAtom)

  const itemsToShowAtoms = useAtomValueRefreshOnFocus(
    useCallback(
      () =>
        splitAtom(atom(createOptionsFromChosenDays(chosenDateTimes, locale))),
      [chosenDateTimes, locale]
    )
  )

  function onItemPress(pickedOption: AvailableDateTimeOption): void {
    navigation.navigate('PickTimeFromSuggestions', {
      pickedOption,
      chosenDateTimes,
    })
  }

  return (
    <TradeChecklistItemPageLayout
      hideLeftChevron
      header={{
        title: t('tradeChecklist.dateAndTime.chooseTheDay'),
        rightActions: [
          {
            icon: XmarkCancelClose,
            onPress: () => {
              navigation.goBack()
            },
          },
        ],
      }}
      scrollable={true}
    >
      <YStack gap="$7">
        <YStack flex={1} gap="$3">
          {itemsToShowAtoms.map((itemAtom) => (
            <DateSuggestionCard
              key={atomKeyExtractor(itemAtom)}
              itemAtom={itemAtom}
              onPress={onItemPress}
            />
          ))}
        </YStack>
        <Button
          size="medium"
          onPress={() => {
            navigation.navigate('ChooseAvailableDays', {
              chosenDateTimes,
            })
          }}
          variant="secondary"
        >
          {t('tradeChecklist.dateAndTime.addDifferentTime')}
        </Button>
      </YStack>
    </TradeChecklistItemPageLayout>
  )
}
