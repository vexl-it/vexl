import {Button, IconButton, Typography, XmarkCancelClose} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {useTheme, XStack, YStack} from 'tamagui'
import {
  clearTradePlanDraftActionAtom,
  openPadAtom,
} from '../../../../state/tradePlan/atoms/draftAtoms'
import {hasChoices, isDraftEmpty} from '../../../../state/tradePlan/draft'
import {shortValuesLabel, valuesLabel} from '../../../../state/tradePlan/labels'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {exactOption} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'
import {Pad} from './Pads'
import {PlanChip} from './PlanChip'
import {TERM_ICONS} from './PlanRow'
import {Sentence} from './Sentence'

/** Says what still counts, or what will happen when they answer. */
function Footnote(): React.ReactElement | null {
  const {planAtom, replyAtom, voiceAtom} = useMolecule(tradePlanMolecule)
  const {when, where, amount} = useAtomValue(planAtom)
  const {suggesting} = useAtomValue(replyAtom)
  const voice = useAtomValue(voiceAtom)

  const stillCounts = valuesLabel(
    {
      when:
        suggesting.when && when.agreed !== undefined
          ? [exactOption(when.agreed)]
          : undefined,
      where: suggesting.where && where.agreed?.data,
      amount: suggesting.amount && amount.agreed,
    },
    voice
  )
  const text = stillCounts
    ? voice.t('tradePlan.stillCounts', {items: stillCounts})
    : hasChoices(suggesting)
      ? voice.t('tradePlan.anyPickCounts')
      : undefined

  return text ? (
    <Typography variant="description" color="$foregroundSecondary" px="$5">
      {text}
    </Typography>
  ) : null
}

/** What I am putting together, as one sentence with the keyboard to fill it. */
export function Builder({
  isTyping,
  onOpenPad,
  openTerm,
}: {
  readonly isTyping: boolean
  readonly onOpenPad: (term: TermKey) => void
  readonly openTerm: TermKey | undefined
}): React.ReactElement {
  const {
    blankTermsAtom,
    draftAtom,
    isPlainTextAtom,
    isReplyReadyAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const draft = useAtomValue(draftAtom)
  const isReplyReady = useAtomValue(isReplyReadyAtom)
  const {t} = useAtomValue(voiceAtom)
  const clearDraft = useSetAtom(clearTradePlanDraftActionAtom)
  const setIsPlainText = useSetAtom(isPlainTextAtom)
  const setOpenPad = useSetAtom(openPadAtom)
  const theme = useTheme()

  return (
    <YStack gap="$4">
      <XStack ai="flex-start" gap="$3" px="$5">
        <YStack f={1}>
          <Sentence
            openTerm={openTerm}
            onPressTerm={(term) => {
              if (term === openTerm) setOpenPad(undefined)
              else onOpenPad(term)
            }}
          />
        </YStack>
        <IconButton
          backgroundColor="transparent"
          aria-label={t(isTyping ? 'tradePlan.hide' : 'tradePlan.startOver')}
          onPress={() => {
            clearDraft()
            setIsPlainText(isTyping)
          }}
        >
          <XmarkCancelClose size={20} color={theme.foregroundSecondary.get()} />
        </IconButton>
      </XStack>
      {openTerm ? <Pad term={openTerm} /> : null}
      {!isTyping &&
      !openTerm &&
      !draft.amount &&
      blankTerms.includes('amount') ? (
        <XStack px="$5">
          <PlanChip
            icon={TERM_ICONS.amount}
            label={t('tradePlan.amount')}
            onPress={() => {
              onOpenPad('amount')
            }}
          />
        </XStack>
      ) : null}
      {isReplyReady && !openTerm ? <Footnote /> : null}
    </YStack>
  )
}

export function SendButton({
  isAsking,
  onPress,
}: {
  /** A question is still open above, so sending is not the main thing yet. */
  readonly isAsking: boolean
  readonly onPress: () => void
}): React.ReactElement | null {
  const {
    blankTermsAtom,
    draftAtom,
    isReplyReadyAtom,
    offeredAtom,
    planAtom,
    replyAtom,
    termsAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const draft = useAtomValue(draftAtom)
  const isReplyReady = useAtomValue(isReplyReadyAtom)
  const offered = useAtomValue(offeredAtom)
  const plan = useAtomValue(planAtom)
  const {agreeing, suggesting} = useAtomValue(replyAtom)
  const terms = useAtomValue(termsAtom)
  const voice = useAtomValue(voiceAtom)
  const {t} = voice

  const agreed = shortValuesLabel(agreeing, voice)
  const suggested = shortValuesLabel(suggesting, voice)
  // The sentence above says all of a new plan, an answer has to be said here
  const isNewPlan =
    !agreed && terms.every((term) => !plan[term].open && !plan[term].agreed)
  const isHalfTime = !suggesting.when && (!!draft.days?.length || !!draft.time)
  const label =
    isNewPlan && !isHalfTime
      ? suggesting.when && !suggesting.where && blankTerms.includes('where')
        ? t('tradePlan.sendWithoutPlace')
        : t('common.send')
      : agreed && suggested
        ? t('tradePlan.agreeAndSuggest', {agreed, suggested})
        : agreed
          ? t('tradePlan.agree', {items: agreed})
          : t('tradePlan.suggest', {items: suggested})
  const isPartial =
    (!!offered.when && !agreeing.when && !suggesting.when) ||
    (!!offered.where && !agreeing.where && !suggesting.where)
  // Agreeing on the rest is no answer before they picked anything
  const hasPicked =
    !isDraftEmpty({...draft, days: undefined}) || !!draft.leftOut?.length
  if (!isReplyReady || (isPartial && !hasPicked)) return null

  return (
    <Button
      mx="$5"
      variant={isPartial || isAsking ? 'secondary' : 'primary'}
      numberOfLines={2}
      onPress={onPress}
    >
      {label}
    </Button>
  )
}
