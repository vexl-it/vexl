import {type AvailableDateTimeOption} from '@vexl-next/domain/src/general/tradeChecklist'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Button, Switch, Typography} from '@vexl-next/ui'
import {Array as ArrayE, pipe, Schema} from 'effect'
import {atom, useAtom, useAtomValue} from 'jotai'
import {DateTime} from 'luxon'
import React, {useEffect, useMemo, useState} from 'react'
import {Animated, Easing, TouchableOpacity} from 'react-native'
import {Stack, useTheme, XStack, YStack} from 'tamagui'
import {useTranslation} from '../../../../../../../utils/localization/I18nProvider'
import {
  formatDate,
  formatTime,
  type FormattingLocale,
} from '../../../../../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../../../../../utils/localization/formattingLocaleAtom'
import {availableDateTimesAtom, uniqueAvailableDatesAtom} from '../../../atoms'
import {createAvailableDateTimeEntry} from '../../../utils'

interface Props {
  date: UnixMilliseconds
  expanded: boolean
  onExpand: () => void
  onCollapse: () => void
}

interface SlotSection {
  title: string
  slots: UnixMilliseconds[]
}

function isSameDay(
  firstDate: UnixMilliseconds,
  secondDate: UnixMilliseconds
): boolean {
  return (
    DateTime.fromMillis(firstDate).toFormat('yyyy-MM-dd') ===
    DateTime.fromMillis(secondDate).toFormat('yyyy-MM-dd')
  )
}

function getDateHeadline(
  date: UnixMilliseconds,
  locale: FormattingLocale
): {
  weekday: string
  label: string
} {
  return {
    weekday: formatDate(date, locale, {weekday: 'long'}).toLowerCase(),
    label: formatDate(date, locale, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
  }
}

function getSlotLabel(
  slot: UnixMilliseconds,
  locale: FormattingLocale
): string {
  return formatTime(slot, locale)
}

function createSlotSections(date: UnixMilliseconds): SlotSection[] {
  const dayStart = DateTime.fromMillis(date).startOf('day')
  const now = DateTime.now()
  const allSlots = Array.from({length: 36}, (_, index) =>
    Schema.decodeSync(UnixMilliseconds)(
      dayStart
        .plus({
          hours: 6 + Math.floor(index / 2),
          minutes: index % 2 === 0 ? 0 : 30,
        })
        .toMillis()
    )
  ).filter((slot) => slot > now.toMillis())

  return [
    {
      title: 'Morning',
      slots: allSlots.filter((slot) => DateTime.fromMillis(slot).hour < 12),
    },
    {
      title: 'Afternoon',
      slots: allSlots.filter((slot) => {
        const slotHour = DateTime.fromMillis(slot).hour
        return slotHour >= 12 && slotHour < 18
      }),
    },
    {
      title: 'Evening',
      slots: allSlots.filter((slot) => DateTime.fromMillis(slot).hour >= 18),
    },
  ].filter((section) => section.slots.length > 0)
}

function createReplicatedEntries(
  targetDate: UnixMilliseconds,
  selectedSlots: UnixMilliseconds[]
): AvailableDateTimeOption[] {
  return pipe(
    selectedSlots,
    ArrayE.flatMap((selectedSlot) => {
      const localizedSelectedSlot = DateTime.fromMillis(selectedSlot)
      const nextDateTime = DateTime.fromMillis(targetDate).startOf('day').set({
        hour: localizedSelectedSlot.hour,
        minute: localizedSelectedSlot.minute,
      })

      if (nextDateTime.toMillis() <= DateTime.now().toMillis()) {
        return []
      }

      return [
        createAvailableDateTimeEntry(
          Schema.decodeSync(UnixMilliseconds)(nextDateTime.toMillis())
        ),
      ]
    })
  )
}

function replaceEntriesForDates({
  affectedDates,
  availableDateTimes,
  selectedSlots,
}: {
  affectedDates: UnixMilliseconds[]
  availableDateTimes: AvailableDateTimeOption[]
  selectedSlots: UnixMilliseconds[]
}): AvailableDateTimeOption[] {
  const unchangedEntries = pipe(
    availableDateTimes,
    ArrayE.filter(
      (entry) =>
        !pipe(
          affectedDates,
          ArrayE.some((affectedDate) => isSameDay(entry.date, affectedDate))
        )
    )
  )

  const replicatedEntries = pipe(
    affectedDates,
    ArrayE.flatMap((affectedDate) =>
      createReplicatedEntries(affectedDate, selectedSlots)
    )
  )

  return [...unchangedEntries, ...replicatedEntries].sort(
    (firstEntry, secondEntry) => firstEntry.to - secondEntry.to
  )
}

function TimeSlotChip({
  label,
  selected,
  onPress,
}: {
  label: string
  selected: boolean
  onPress: () => void
}): React.ReactElement {
  const theme = useTheme()

  return (
    <TouchableOpacity onPress={onPress} activeOpacity={0.8}>
      <Stack
        minWidth={72}
        paddingHorizontal="$5"
        paddingVertical="$4"
        borderRadius="$3"
        backgroundColor={
          selected
            ? theme.accentYellowPrimary.get()
            : theme.backgroundTertiary.get()
        }
        alignItems="center"
        justifyContent="center"
      >
        <Typography
          variant="paragraphSmall"
          color={selected ? '$black100' : '$foregroundSecondary'}
        >
          {label}
        </Typography>
      </Stack>
    </TouchableOpacity>
  )
}

function TimeOptionsPerDate({
  date,
  expanded,
  onExpand,
  onCollapse,
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const [availableDateTimes, setAvailableDateTimes] = useAtom(
    availableDateTimesAtom
  )
  const uniqueAvailableDates = useAtomValue(uniqueAvailableDatesAtom)
  const applyToAllAtom = useMemo(() => atom(false), [])
  const [applyToAllDates, setApplyToAllDates] = useAtom(applyToAllAtom)
  const [draftSlots, setDraftSlots] = useState<UnixMilliseconds[]>([])
  const [shouldRenderExpandedContent, setShouldRenderExpandedContent] =
    useState(expanded)
  const [expandedContentHeight, setExpandedContentHeight] = useState(1)
  const animationProgress = React.useRef(
    new Animated.Value(expanded ? 1 : 0)
  ).current

  const savedSlots = useMemo(
    () =>
      pipe(
        availableDateTimes,
        ArrayE.filter((entry) => isSameDay(entry.date, date)),
        ArrayE.map((entry) => entry.to)
      ).sort((firstSlot, secondSlot) => firstSlot - secondSlot),
    [availableDateTimes, date]
  )

  const slotSections = useMemo(() => createSlotSections(date), [date])
  const {weekday, label} = useMemo(
    () => getDateHeadline(date, locale),
    [date, locale]
  )

  useEffect(() => {
    if (!expanded) {
      setApplyToAllDates(false)
    } else {
      setDraftSlots(savedSlots)
    }
  }, [expanded, savedSlots, setApplyToAllDates])

  useEffect(() => {
    if (expanded) {
      setShouldRenderExpandedContent(true)
    }

    Animated.timing(animationProgress, {
      toValue: expanded ? 1 : 0,
      duration: 220,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start(({finished}) => {
      if (finished && !expanded) {
        setShouldRenderExpandedContent(false)
      }
    })
  }, [animationProgress, expanded])

  const selectedLabels = useMemo(
    () =>
      pipe(
        savedSlots,
        ArrayE.map((slot) => getSlotLabel(slot, locale))
      ),
    [locale, savedSlots]
  )

  const onSlotPress = (slot: UnixMilliseconds): void => {
    setDraftSlots((previousSlots) => {
      const nextDraftSlots = previousSlots.includes(slot)
        ? previousSlots.filter((previousSlot) => previousSlot !== slot)
        : [...previousSlots, slot].sort(
            (firstSlot, secondSlot) => firstSlot - secondSlot
          )

      setAvailableDateTimes((previousAvailableDateTimes) =>
        replaceEntriesForDates({
          affectedDates: [date],
          availableDateTimes: previousAvailableDateTimes,
          selectedSlots: nextDraftSlots,
        })
      )

      return nextDraftSlots
    })
  }

  const onSavePress = (): void => {
    const affectedDates = applyToAllDates ? uniqueAvailableDates : [date]
    setAvailableDateTimes((previousAvailableDateTimes) =>
      replaceEntriesForDates({
        affectedDates,
        availableDateTimes: previousAvailableDateTimes,
        selectedSlots: draftSlots,
      })
    )
    onCollapse()
  }

  const animatedExpandedStyle = {
    maxHeight: animationProgress.interpolate({
      inputRange: [0, 1],
      outputRange: [0, expandedContentHeight],
    }),
    opacity: animationProgress.interpolate({
      inputRange: [0, 1],
      outputRange: [0, 1],
    }),
    transform: [
      {
        translateY: animationProgress.interpolate({
          inputRange: [0, 1],
          outputRange: [-8, 0],
        }),
      },
    ],
    overflow: 'hidden' as const,
  }

  return (
    <Stack
      backgroundColor="$backgroundSecondary"
      borderRadius="$5"
      paddingHorizontal="$4"
      paddingVertical="$4"
      gap="$4"
    >
      <TouchableOpacity
        onPress={expanded ? undefined : onExpand}
        activeOpacity={expanded ? 1 : 0.85}
      >
        <XStack alignItems="center" justifyContent="space-between" gap="$3">
          <YStack gap="$3" flex={1}>
            <Typography variant="micro" color="$foregroundSecondary">
              {weekday}
            </Typography>
            <Typography variant="paragraphSmall" color="$foregroundPrimary">
              {label}
            </Typography>
          </YStack>
          {ArrayE.isNonEmptyArray(selectedLabels) && !expanded ? (
            <YStack alignItems="flex-end" gap="$2" maxWidth="45%">
              <Typography variant="micro" color="$foregroundSecondary">
                {t('tradeChecklist.dateAndTime.timeSlots', {
                  count: selectedLabels.length,
                })}
              </Typography>
              <Typography
                variant="descriptionBold"
                color="$accentHighlightSecondary"
                textAlign="right"
              >
                {selectedLabels.join(', ')}
              </Typography>
            </YStack>
          ) : (
            <TouchableOpacity
              onPress={expanded ? onCollapse : onExpand}
              activeOpacity={0.85}
            >
              <Typography
                variant="description"
                color="$accentHighlightSecondary"
              >
                {expanded
                  ? t('tradeChecklist.dateAndTime.hideTimeSlots')
                  : t('tradeChecklist.dateAndTime.addTimeSlots')}
              </Typography>
            </TouchableOpacity>
          )}
        </XStack>
      </TouchableOpacity>

      {shouldRenderExpandedContent ? (
        <Animated.View style={animatedExpandedStyle}>
          <Stack
            gap="$5"
            paddingTop="$5"
            onLayout={(event) => {
              const nextHeight = Math.ceil(event.nativeEvent.layout.height)
              if (nextHeight !== expandedContentHeight) {
                setExpandedContentHeight(nextHeight)
              }
            }}
          >
            {pipe(
              slotSections,
              ArrayE.map((section) => (
                <YStack key={section.title} gap="$3" mb="$3">
                  <Typography
                    variant="paragraphSmall"
                    color="$foregroundPrimary"
                  >
                    {section.title}
                  </Typography>
                  <XStack flexWrap="wrap" gap="$3" rowGap="$3">
                    {pipe(
                      section.slots,
                      ArrayE.map((slot) => (
                        <TimeSlotChip
                          key={slot}
                          label={getSlotLabel(slot, locale)}
                          selected={draftSlots.includes(slot)}
                          onPress={() => {
                            onSlotPress(slot)
                          }}
                        />
                      ))
                    )}
                  </XStack>
                </YStack>
              ))
            )}

            <XStack alignItems="center" justifyContent="space-between" gap="$4">
              <Typography
                variant="paragraphSmallBold"
                color="$foregroundPrimary"
              >
                Apply to all dates
              </Typography>
              <Switch valueAtom={applyToAllAtom} />
            </XStack>

            <Button size="medium" variant="primary" onPress={onSavePress}>
              {t('common.save')}
            </Button>
          </Stack>
        </Animated.View>
      ) : null}
    </Stack>
  )
}

export default TimeOptionsPerDate
