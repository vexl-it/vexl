import {Typography} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, pipe} from 'effect'
import {useAtomValue} from 'jotai'
import React from 'react'
import {
  amountLabel,
  daysLabel,
  placeLabel,
  timeLabel,
} from '../../../../state/tradePlan/labels'
import {TERM_KEYS, type TermKey} from '../../../../state/tradePlan/plan'
import {tradePlanMolecule} from './molecule'

type SlotName = 'days' | 'time' | 'where' | 'amount'
const SLOT_TERMS: Readonly<Record<SlotName, TermKey>> = {
  days: 'when',
  time: 'when',
  where: 'where',
  amount: 'amount',
}
const SLOTS = {
  days: '[[days]]',
  time: '[[time]]',
  where: '[[where]]',
  amount: '[[amount]]',
}

function isSlotName(name: string | undefined): name is SlotName {
  return name !== undefined && name in SLOT_TERMS
}

/** My plan as a sentence with blanks. Tapping a part changes it. */
export function Sentence({
  onPressTerm,
  openTerm,
}: {
  readonly onPressTerm: (term: TermKey) => void
  readonly openTerm: TermKey | undefined
}): React.ReactElement {
  const {blankTermsAtom, draftAtom, typedAtom, voiceAtom} =
    useMolecule(tradePlanMolecule)
  const draft = useAtomValue(draftAtom)
  const blankTerms = useAtomValue(blankTermsAtom)
  const {isUnsure} = useAtomValue(typedAtom)
  const voice = useAtomValue(voiceAtom)
  const {t} = voice

  const isSaid: Record<TermKey, boolean> = {
    when: !!draft.days?.length || !!draft.time || isUnsure,
    where: !!draft.where,
    amount: !!draft.amount,
  }
  const isMeeting =
    isSaid.when || isSaid.where || openTerm === 'when' || openTerm === 'where'
  const terms = Array.filter(
    TERM_KEYS,
    (key) =>
      isSaid[key] ||
      openTerm === key ||
      (key !== 'amount' && isMeeting && blankTerms.includes(key))
  )
  const has = (key: TermKey): boolean => terms.includes(key)

  const template = pipe(
    [
      has('when') && has('where')
        ? t('tradePlan.sentence.meet', SLOTS)
        : has('when')
          ? t('tradePlan.sentence.when', SLOTS)
          : has('where')
            ? t('tradePlan.sentence.where', SLOTS)
            : undefined,
      has('amount') ? t('tradePlan.sentence.amount', SLOTS) : undefined,
    ],
    Array.filter((part) => part !== undefined),
    Array.join(' ')
  )
  const values: Record<SlotName, string | undefined> = {
    days: draft.days?.length ? daysLabel(draft.days, voice) : undefined,
    time: draft.time && timeLabel(draft.time, voice),
    where:
      draft.where &&
      (draft.where.area
        ? placeLabel(draft.where, voice)
        : t('tradePlan.place.at', {place: placeLabel(draft.where, voice)})),
    amount: draft.amount && amountLabel(draft.amount, voice),
  }

  return (
    <Typography variant="paragraph" color="$foregroundPrimary">
      {template.split(/\[\[(\w+)\]\]/).map((part, index) => {
        // Every second part is the name of a slot
        if (index % 2 === 0 || !isSlotName(part)) return part
        const value = values[part]
        return (
          <Typography
            key={part}
            variant="paragraph"
            role="button"
            fontWeight={value ? '600' : '500'}
            color={value ? '$accentHighlightPrimary' : '$foregroundSecondary'}
            textDecorationLine="underline"
            onPress={() => {
              onPressTerm(SLOT_TERMS[part])
            }}
          >
            {value ?? t(`tradePlan.blank.${part}`)}
          </Typography>
        )
      })}
    </Typography>
  )
}
