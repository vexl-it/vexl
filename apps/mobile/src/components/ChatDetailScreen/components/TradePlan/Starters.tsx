import {Typography, YStack} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {capitalize, dayLabel} from '../../../../state/tradePlan/labels'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {daysFrom, restOfWeek, type Day} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'
import {AmountPad} from './Pads'
import {ChipWrap, PlanChip} from './PlanChip'
import {TERM_ICONS} from './PlanRow'

/** The first tap of a plan, for whatever nobody has suggested yet. */
export function Starters({
  onOpenPad,
}: {
  readonly onOpenPad: (term: TermKey) => void
}): React.ReactElement | null {
  const {blankTermsAtom, isInPersonAtom, patchDraftActionAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const isInPerson = useAtomValue(isInPersonAtom)
  const voice = useAtomValue(voiceAtom)
  const patchDraft = useSetAtom(patchDraftActionAtom)
  const {t} = voice

  if (blankTerms.length === 0) return null

  const start = (days: readonly Day[]) => () => {
    patchDraft('when', {days, time: undefined})
    onOpenPad('when')
  }
  const names = {
    when: t('tradePlan.time'),
    where: t('tradePlan.place'),
    amount: t('tradePlan.amount'),
  }
  const isOnlyAmount = blankTerms.every((term) => term === 'amount')
  const asksWhen = blankTerms.includes('when')
  const thisWeek = restOfWeek(voice.now)

  return (
    <YStack gap="$3">
      {isInPerson ? null : (
        <Typography variant="description" color="$foregroundSecondary" px="$5">
          {t('tradeChecklist.thisDealIsFullyOnline')}
        </Typography>
      )}
      {asksWhen || isOnlyAmount ? (
        <Typography
          variant="paragraphSmallBold"
          color="$foregroundPrimary"
          px="$5"
        >
          {t(asksWhen ? 'tradePlan.askWhen' : 'tradePlan.askAmount')}
        </Typography>
      ) : null}
      {isOnlyAmount ? (
        <AmountPad />
      ) : (
        <ChipWrap>
          {asksWhen && thisWeek.length > 2 ? (
            <PlanChip
              label={t('tradePlan.anyDayThisWeek')}
              onPress={start(thisWeek)}
            />
          ) : null}
          {asksWhen
            ? Array.map(daysFrom(voice.now, 2), (day) => (
                <PlanChip
                  key={day}
                  label={capitalize(dayLabel(day, voice), voice)}
                  onPress={start([day])}
                />
              ))
            : null}
          {Array.map(
            Array.filter(blankTerms, (term) => term !== 'when'),
            (term) => (
              <PlanChip
                key={term}
                icon={TERM_ICONS[term]}
                label={names[term]}
                onPress={() => {
                  onOpenPad(term)
                }}
              />
            )
          )}
        </ChipWrap>
      )}
    </YStack>
  )
}
