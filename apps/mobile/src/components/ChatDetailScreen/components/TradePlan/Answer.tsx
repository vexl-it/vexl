import {
  Button,
  ChevronDown,
  IconButton,
  Map,
  PlusAdd,
  Typography,
  useTheme,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, pipe} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {isLocationAccepted} from '../../../../state/tradeChecklist/utils/location'
import {
  agreedInsteadOfChanges,
  hasChoices,
  hasValues,
  isTaken,
} from '../../../../state/tradePlan/draft'
import {
  amountDetail,
  capitalize,
  dayLabel,
  placeLabel,
  placeName,
  shortValuesLabel,
  timeLabel,
  valuesLabel,
} from '../../../../state/tradePlan/labels'
import {type PlanValues, type TermKey} from '../../../../state/tradePlan/plan'
import {
  dayOf,
  exactTimeOf,
  slotsOf,
  timeOfDayOf,
  timesToPick,
} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'
import {ChipScroll, ChipWrap, PlanChip} from './PlanChip'
import {PlanRow} from './PlanRow'
import {usePlanPickers} from './usePlanPickers'

function WhenChoices({
  onOther,
  options,
}: {
  readonly onOther: () => void
  readonly options: NonNullable<PlanValues['when']>
}): React.ReactElement {
  const {draftAtom, patchDraftActionAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const {days, time} = useAtomValue(draftAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)

  const offeredDays = pipe(
    slotsOf(options),
    Array.map(({from}) => dayOf(from)),
    Array.dedupe,
    Array.filter((day) => timesToPick(options, day, voice.now).length > 0)
  )
  const day =
    days?.[0] ?? (offeredDays.length === 1 ? offeredDays[0] : undefined)

  return (
    <YStack gap="$3">
      {offeredDays.length === 1 && day ? (
        <Typography
          variant="paragraphSmallBold"
          color="$foregroundPrimary"
          px="$5"
        >
          {capitalize(dayLabel(day, voice), voice)}
        </Typography>
      ) : (
        <ChipScroll>
          {Array.map(offeredDays, (one) => (
            <PlanChip
              key={one}
              label={capitalize(dayLabel(one, voice), voice)}
              selected={one === day}
              onPress={() => {
                const stillFits = pipe(
                  timesToPick(options, one, voice.now),
                  Array.some(
                    (moment) =>
                      timeOfDayOf({from: moment, to: moment}).from ===
                      time?.from
                  )
                )
                patchDraft('when', {
                  days: [one],
                  time: stillFits ? time : undefined,
                })
              }}
            />
          ))}
        </ChipScroll>
      )}
      <ChipScroll>
        {day
          ? pipe(
              timesToPick(options, day, voice.now),
              Array.map((moment) => {
                const one = timeOfDayOf({from: moment, to: moment})
                return (
                  <PlanChip
                    key={moment}
                    label={timeLabel(one, voice)}
                    selected={time?.from === one.from && time.to === one.to}
                    onPress={() => {
                      patchDraft('when', {days: [day], time: one})
                    }}
                  />
                )
              })
            )
          : null}
        <PlanChip
          icon={PlusAdd}
          label={voice.t('tradePlan.otherTime')}
          onPress={onOther}
        />
      </ChipScroll>
    </YStack>
  )
}

function PlaceChoices({
  area,
}: {
  readonly area: NonNullable<PlanValues['where']>
}): React.ReactElement {
  const {draftAtom, patchDraftActionAtom, recentPlacesAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const {where} = useAtomValue(draftAtom)
  const recentPlaces = useAtomValue(recentPlacesAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const {openMap} = usePlanPickers()

  const inside = Array.filter(recentPlaces, (place) =>
    isLocationAccepted({data: area}, {data: place, pickedFromArea: true})
  )

  return (
    <YStack gap="$3">
      <Typography
        variant="paragraphSmallBold"
        color="$foregroundPrimary"
        px="$5"
      >
        {capitalize(placeLabel(area, voice), voice)}
      </Typography>
      <ChipWrap>
        {Array.map(inside, (place) => (
          <PlanChip
            key={place.address}
            label={placeName(place)}
            selected={where?.address === place.address}
            onPress={() => {
              patchDraft('where', {where: place})
            }}
          />
        ))}
        <PlanChip
          icon={Map}
          label={voice.t('tradePlan.pickPlace')}
          onPress={() => {
            openMap(area)
          }}
        />
      </ChipWrap>
    </YStack>
  )
}

/** Answers what they suggest: a few good picks and one button that says it all. */
export function Answer({
  onHide,
  onKeep,
  onOpenPad,
}: {
  readonly onHide: () => void
  readonly onKeep: () => void
  readonly onOpenPad: (term: TermKey) => void
}): React.ReactElement {
  const {
    draftAtom,
    leaveOutActionAtom,
    offeredAtom,
    patchDraftActionAtom,
    planAtom,
    replyAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const draft = useAtomValue(draftAtom)
  const offered = useAtomValue(offeredAtom)
  const plan = useAtomValue(planAtom)
  const {suggesting} = useAtomValue(replyAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const leaveOut = useSetAtom(leaveOutActionAtom)
  const {showOnMap} = usePlanPickers()
  const theme = useTheme()
  const {t} = voice

  const isAlone =
    Array.filter(Object.values(offered), (value) => !!value).length === 1

  const mine = (values: PlanValues, term: TermKey): React.ReactElement => (
    <PlanRow
      term={term}
      value={capitalize(valuesLabel(values, voice), voice)}
      detail={values.amount ? amountDetail(values.amount, voice) : undefined}
      onChange={() => {
        onOpenPad(term)
      }}
      onRemove={() => {
        patchDraft(
          term,
          term === 'when'
            ? {days: undefined, time: undefined}
            : {[term]: undefined}
        )
      }}
    />
  )

  const theirs = (values: PlanValues, term: TermKey): React.ReactElement => (
    <PlanRow
      term={term}
      value={capitalize(valuesLabel(values, voice), voice)}
      detail={values.amount ? amountDetail(values.amount, voice) : undefined}
      {...(isAlone
        ? {}
        : {
            checked: isTaken(draft, term),
            onPress: () => {
              if (isTaken(draft, term)) leaveOut(term)
              else patchDraft(term, {})
            },
          })}
      onShowMap={
        values.where
          ? () => {
              if (values.where) showOnMap(values.where)
            }
          : undefined
      }
      onChange={() => {
        onOpenPad(term)
      }}
    />
  )

  const {when, where, amount} = offered
  const kept = agreedInsteadOfChanges(plan)

  return (
    <YStack gap="$4">
      <XStack ai="center" pl="$5" pr="$3">
        <Typography f={1} variant="description" color="$foregroundSecondary">
          {hasChoices(offered)
            ? t('tradePlan.answer.choose')
            : t('tradePlan.answer.exact')}
        </Typography>
        <IconButton
          backgroundColor="transparent"
          aria-label={t('tradePlan.hide')}
          onPress={onHide}
        >
          <ChevronDown size={20} color={theme.foregroundSecondary.get()} />
        </IconButton>
      </XStack>
      {!when ? null : suggesting.when ? (
        mine({when: suggesting.when}, 'when')
      ) : exactTimeOf(when) !== undefined ? (
        theirs({when}, 'when')
      ) : (
        <WhenChoices
          options={when}
          onOther={() => {
            onOpenPad('when')
          }}
        />
      )}
      {!where ? null : draft.where ? (
        mine({where: draft.where}, 'where')
      ) : where.area ? (
        <PlaceChoices area={where} />
      ) : (
        theirs({where}, 'where')
      )}
      {!amount
        ? null
        : draft.amount
          ? mine({amount: draft.amount}, 'amount')
          : theirs({amount}, 'amount')}
      {hasValues(kept) ? (
        <Button
          mx="$5"
          size="medium"
          variant="secondary"
          numberOfLines={2}
          onPress={onKeep}
        >
          {t('tradePlan.keep', {items: shortValuesLabel(kept, voice)})}
        </Button>
      ) : null}
    </YStack>
  )
}
