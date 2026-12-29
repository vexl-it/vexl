import {type AmountData} from '@vexl-next/domain/src/general/tradeChecklist'
import {Map, MathCalculate, Typography, YStack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useRef} from 'react'
import {type ScrollView} from 'react-native'
import {
  amountDetail,
  capitalize,
  cashLabel,
  dayLabel,
  placeLabel,
  timeLabel,
} from '../../../../state/tradePlan/labels'
import {isSamePlace, type TermKey} from '../../../../state/tradePlan/plan'
import {
  daysFrom,
  restOfWeek,
  toOptions,
  type Day,
  type TimeOfDay,
} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'
import {ChipScroll, ChipWrap, PlanChip} from './PlanChip'
import {usePlanPickers} from './usePlanPickers'

const DAYS_TO_OFFER = 14
const hours = (from: number, to: number): TimeOfDay => ({
  from: from * 60,
  to: to * 60,
})
const RANGES = [hours(9, 12), hours(12, 14), hours(14, 18), hours(18, 22)]
const EXACT_TIMES = Array.makeBy(31, (index) =>
  hours(7 + index / 2, 7 + index / 2)
)
const FIRST_SHOWN_TIME = 18 * 60

function isSameTime(a: TimeOfDay | undefined, b: TimeOfDay): boolean {
  return a?.from === b.from && a.to === b.to
}

function WhenPad(): React.ReactElement {
  const {draftAtom, openNextPadActionAtom, patchDraftActionAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const {days = [], time} = useAtomValue(draftAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const openNextPad = useSetAtom(openNextPadActionAtom)
  const timesRef = useRef<React.ComponentRef<typeof ScrollView>>(null)

  const {now} = voice
  const thisWeek = restOfWeek(now)
  const isWholeWeek =
    days.length === thisWeek.length &&
    Array.every(thisWeek, (day) => days.includes(day))
  const isAhead = (one: TimeOfDay): boolean =>
    toOptions(days.length > 0 ? days : daysFrom(now, 2), one, now).length > 0

  const pickDays = (next: readonly Day[]): void => {
    patchDraft('when', {days: Array.sort(next, compareDays), time})
  }
  const pickTime = (next: TimeOfDay): void => {
    patchDraft('when', {days, time: next})
    openNextPad()
  }
  const timeChip = (one: TimeOfDay): React.ReactElement => (
    <PlanChip
      key={`${one.from}-${one.to}`}
      label={timeLabel(one, voice)}
      selected={isSameTime(time, one)}
      onPress={() => {
        pickTime(one)
      }}
      onLayout={
        one.from === FIRST_SHOWN_TIME && one.to === one.from
          ? ({nativeEvent}) => {
              timesRef.current?.scrollTo({
                x: nativeEvent.layout.x,
                animated: false,
              })
            }
          : undefined
      }
    />
  )

  return (
    <YStack gap="$3">
      <ChipScroll>
        {thisWeek.length > 2 ? (
          <PlanChip
            label={voice.t('tradePlan.anyDayThisWeek')}
            selected={isWholeWeek}
            onPress={() => {
              pickDays(isWholeWeek ? [] : thisWeek)
            }}
          />
        ) : null}
        {Array.map(daysFrom(now, DAYS_TO_OFFER), (day) => (
          <PlanChip
            key={day}
            label={capitalize(dayLabel(day, voice), voice)}
            selected={!isWholeWeek && days.includes(day)}
            onPress={() => {
              pickDays(
                isWholeWeek
                  ? [day]
                  : days.includes(day)
                    ? Array.filter(days, (one) => one !== day)
                    : [...days, day]
              )
            }}
          />
        ))}
      </ChipScroll>
      <ChipScroll>
        {Array.map(Array.filter(RANGES, isAhead), timeChip)}
      </ChipScroll>
      <ChipScroll scrollRef={timesRef}>
        {Array.map(Array.filter(EXACT_TIMES, isAhead), timeChip)}
      </ChipScroll>
    </YStack>
  )
}

function compareDays(a: Day, b: Day): -1 | 0 | 1 {
  return a < b ? -1 : a > b ? 1 : 0
}

function WherePad(): React.ReactElement {
  const {
    draftAtom,
    offeredAtom,
    offerPlacesAtom,
    openNextPadActionAtom,
    patchDraftActionAtom,
    planAtom,
    recentPlacesAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const {where} = useAtomValue(draftAtom)
  const offered = useAtomValue(offeredAtom)
  const offerPlaces = useAtomValue(offerPlacesAtom)
  const recentPlaces = useAtomValue(recentPlacesAtom)
  const isPlaceAgreed = !!useAtomValue(planAtom).where.agreed
  // The area of the offer is no news once a place is agreed
  const places = isPlaceAgreed
    ? recentPlaces
    : [...offerPlaces, ...recentPlaces]
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const openNextPad = useSetAtom(openNextPadActionAtom)
  const {openMap} = usePlanPickers()

  return (
    <ChipWrap>
      {Array.map(places, (place) => (
        <PlanChip
          key={`${place.placeId}${place.address}`}
          label={capitalize(placeLabel(place, voice), voice)}
          selected={!!where && isSamePlace(where, place)}
          onPress={() => {
            patchDraft('where', {where: place})
            openNextPad()
          }}
        />
      ))}
      <PlanChip
        icon={Map}
        label={voice.t('tradePlan.mapOrSearch')}
        onPress={() => {
          openMap(where ?? offered.where)
        }}
      />
    </ChipWrap>
  )
}

export function AmountPad(): React.ReactElement {
  const {
    amountChoicesAtom,
    draftAtom,
    isTypingPlanAtom,
    leaveOutActionAtom,
    offeredAtom,
    openNextPadActionAtom,
    patchDraftActionAtom,
    planAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const {amount} = useAtomValue(draftAtom)
  const offered = useAtomValue(offeredAtom)
  const isTyping = useAtomValue(isTypingPlanAtom)
  const {agreed} = useAtomValue(planAtom).amount
  const choices = useAtomValue(amountChoicesAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const leaveOut = useSetAtom(leaveOutActionAtom)
  const openNextPad = useSetAtom(openNextPadActionAtom)
  const {openCalculator} = usePlanPickers()
  const isPicked = (choice: AmountData): boolean =>
    choice.fiatAmount === amount?.fiatAmount &&
    choice.feeAmount === amount?.feeAmount
  const shown =
    amount && !Array.some(choices, isPicked) ? [...choices, amount] : choices

  return (
    <YStack gap="$3">
      <ChipWrap>
        {Array.map(shown, (choice) => {
          const isSelected = isPicked(choice)
          return (
            <PlanChip
              key={`${choice.fiatAmount}-${choice.feeAmount}`}
              label={cashLabel(choice, voice)}
              selected={isSelected}
              onPress={() => {
                if (!isSelected) {
                  patchDraft('amount', {amount: choice})
                  openNextPad()
                } else if (offered.amount && !isTyping) {
                  patchDraft('amount', {amount: undefined})
                } else {
                  leaveOut('amount')
                }
              }}
            />
          )
        })}
        <PlanChip
          icon={MathCalculate}
          label={voice.t('tradePlan.otherAmount')}
          onPress={() => {
            openCalculator(amount ?? offered.amount ?? agreed)
          }}
        />
      </ChipWrap>
      {amount ? (
        <Typography variant="description" color="$foregroundSecondary" px="$5">
          {amountDetail(amount, voice)}
        </Typography>
      ) : null}
    </YStack>
  )
}

export function Pad({term}: {readonly term: TermKey}): React.ReactElement {
  if (term === 'when') return <WhenPad />
  if (term === 'where') return <WherePad />
  return <AmountPad />
}
