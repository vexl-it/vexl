import {Button, Map, PlusAdd, Typography, XStack, YStack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, pipe} from 'effect'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {isLocationAccepted} from '../../../../state/tradeChecklist/utils/location'
import {openQuestionAtom} from '../../../../state/tradePlan/atoms/draftAtoms'
import {
  agreedInsteadOfChanges,
  hasValues,
  isTaken,
} from '../../../../state/tradePlan/draft'
import {
  capitalize,
  dayLabel,
  detailLabel,
  placeName,
  shortValuesLabel,
  timeLabel,
  valuesLabel,
} from '../../../../state/tradePlan/labels'
import {
  TERM_KEYS,
  type PlanValues,
  type TermKey,
} from '../../../../state/tradePlan/plan'
import {
  dayOf,
  exactTimeOn,
  slotsOf,
  timeOfDayOf,
  timesToPick,
} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'
import {ChipScroll, ChipWrap, PlanChip} from './PlanChip'
import {PlanRow} from './PlanRow'
import {QuietButton} from './QuietButton'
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
      {offeredDays.length > 1 ? (
        <ChipScroll>
          {Array.map(offeredDays, (one) => (
            <PlanChip
              key={one}
              label={capitalize(dayLabel(one, voice), voice)}
              selected={one === day}
              onPress={() => {
                patchDraft('when', {days: [one], time: undefined})
              }}
            />
          ))}
        </ChipScroll>
      ) : null}
      <ChipScroll>
        {day
          ? pipe(
              timesToPick(options, day, voice.now),
              Array.map((moment) => {
                const one = exactTimeOn(day, moment)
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
  )
}

/** What they suggest, line by line, with one question open at a time. */
export function Answer({
  onOpenPad,
}: {
  readonly onOpenPad: (term: TermKey) => void
}): React.ReactElement {
  const {
    draftAtom,
    leaveOutActionAtom,
    offeredAtom,
    patchDraftActionAtom,
    questionAtom,
    questionsAtom,
    replacedAtom,
    replyAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const draft = useAtomValue(draftAtom)
  const offered = useAtomValue(offeredAtom)
  const question = useAtomValue(questionAtom)
  const questions = useAtomValue(questionsAtom)
  const replaced = useAtomValue(replacedAtom)
  const {agreeing, suggesting} = useAtomValue(replyAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const leaveOut = useSetAtom(leaveOutActionAtom)
  const [openQuestion, setOpenQuestion] = useAtom(openQuestionAtom)
  const {t} = voice

  const only = (values: PlanValues, term: TermKey): PlanValues => ({
    [term]: values[term],
  })
  const label = (values: PlanValues): string =>
    capitalize(valuesLabel(values, voice), voice)

  const row = (term: TermKey): React.ReactElement => {
    const isLeftOpen = !isTaken(draft, term)
    const mine = only(suggesting, term)
    const answer = hasValues(mine) ? mine : only(agreeing, term)
    const theirs = only(offered, term)
    const insteadOf =
      hasValues(mine) && hasValues(theirs) ? theirs : only(replaced, term)
    const shown = hasValues(answer) ? answer : theirs

    if (question === term)
      return (
        <YStack key={term} pb="$3">
          <XStack ai="center">
            <XStack
              f={1}
              ai="center"
              pl="$5"
              py="$3"
              minHeight="$9.5"
              {...(openQuestion
                ? {
                    role: 'button',
                    'aria-expanded': true,
                    onPress: () => {
                      setOpenQuestion(undefined)
                    },
                  }
                : {})}
            >
              <Typography
                f={1}
                variant="paragraphSmall"
                color="$foregroundSecondary"
              >
                {label(only(offered, term))}
              </Typography>
            </XStack>
            <QuietButton
              onPress={() => {
                leaveOut(term)
              }}
            >
              {t('tradePlan.leaveOpen')}
            </QuietButton>
          </XStack>
          {term === 'when' && offered.when ? (
            <WhenChoices
              options={offered.when}
              onOther={() => {
                onOpenPad('when')
              }}
            />
          ) : offered.where ? (
            <PlaceChoices area={offered.where} />
          ) : null}
        </YStack>
      )

    return (
      <PlanRow
        key={term}
        value={label(shown)}
        isSet={hasValues(answer)}
        detail={
          isLeftOpen ? t('tradePlan.leftOpen') : detailLabel(shown, voice)
        }
        note={
          !hasValues(insteadOf)
            ? undefined
            : t(
                hasValues(mine)
                  ? 'tradePlan.yourSuggestion'
                  : 'tradePlan.insteadOf',
                {value: valuesLabel(insteadOf, voice)}
              )
        }
        onPress={() => {
          if (questions.includes(term) && !hasValues(mine)) {
            patchDraft(term, {})
            setOpenQuestion(term)
          } else if (isLeftOpen) patchDraft(term, {})
          else onOpenPad(term)
        }}
      />
    )
  }

  return (
    <YStack>
      {pipe(
        TERM_KEYS,
        // Also what I add on my own, the button sends that as well
        Array.filter(
          (term) => !!offered[term] || !!agreeing[term] || !!suggesting[term]
        ),
        Array.map(row)
      )}
    </YStack>
  )
}

/** Short names next to each other, so nobody mixes up the old and the new. */
function useChangeLabels(): {agree: string | undefined; keep: string} {
  const {offeredAtom, planAtom, replyAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const {agreeing} = useAtomValue(replyAtom)
  const offered = useAtomValue(offeredAtom)
  const kept = agreedInsteadOfChanges(useAtomValue(planAtom))
  const voice = useAtomValue(voiceAtom)
  const {t} = voice

  const [term, ...others] = Array.filter(TERM_KEYS, (key) => !!offered[key])
  if (!term || others.length > 0 || term === 'where')
    return {agree: undefined, keep: t('tradePlan.keepAgreed')}

  const days = pipe(
    slotsOf([...(kept.when ?? []), ...(offered.when ?? [])]),
    Array.map(({from}) => dayOf(from)),
    Array.dedupe
  )
  const name = (values: PlanValues): string => {
    const [slot] = slotsOf(values.when ?? [])
    return slot && days.length === 1
      ? timeLabel(timeOfDayOf(slot), voice)
      : shortValuesLabel(values, voice)
  }
  return {
    agree: TERM_KEYS.every((key) => !!agreeing[key] === (key === term))
      ? t('tradePlan.agree', {items: name(agreeing)})
      : undefined,
    keep: t('tradePlan.keep', {items: name(kept)}),
  }
}

export function AnswerButtons({
  onKeep,
  onSend,
}: {
  readonly onKeep: () => void
  readonly onSend: () => void
}): React.ReactElement | null {
  const {
    agreeLabelAtom,
    isReplyReadyAtom,
    planAtom,
    questionAtom,
    replyAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const agreeLabel = useAtomValue(agreeLabelAtom)
  const isReplyReady = useAtomValue(isReplyReadyAtom)
  const plan = useAtomValue(planAtom)
  const question = useAtomValue(questionAtom)
  const {suggesting} = useAtomValue(replyAtom)
  const {t} = useAtomValue(voiceAtom)
  const changeLabels = useChangeLabels()

  const isChange = hasValues(agreedInsteadOfChanges(plan))
  const isReady = isReplyReady && !question
  if (!isReady && !isChange) return null

  const changeLabel =
    isChange && !hasValues(suggesting) ? changeLabels.agree : undefined
  const label = changeLabel ?? agreeLabel ?? t('tradePlan.suggest')

  return (
    <XStack gap="$3" px="$5" pt="$3">
      {isChange ? (
        <Button
          f={1}
          size="medium"
          height="$11"
          variant="secondary"
          numberOfLines={2}
          onPress={onKeep}
        >
          {changeLabels.keep}
        </Button>
      ) : null}
      {isReady ? (
        <Button
          f={1}
          size={isChange ? 'medium' : 'large'}
          height="$11"
          numberOfLines={2}
          onPress={onSend}
        >
          {label}
        </Button>
      ) : null}
    </XStack>
  )
}
