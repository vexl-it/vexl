import {
  Button,
  IconButton,
  Typography,
  XmarkCancelClose,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React from 'react'
import {useTheme} from 'tamagui'
import {
  clearTradePlanDraftActionAtom,
  openPadAtom,
} from '../../../../state/tradePlan/atoms/draftAtoms'
import {hasChoices, hasValues} from '../../../../state/tradePlan/draft'
import {
  capitalize,
  daysLabel,
  detailLabel,
  timeLabel,
  valuesLabel,
} from '../../../../state/tradePlan/labels'
import {type PlanValues, type TermKey} from '../../../../state/tradePlan/plan'
import {exactOption} from '../../../../state/tradePlan/times'
import {tradePlanMolecule} from './molecule'
import {Pad} from './Pads'
import {PlanRow} from './PlanRow'

/** Says what still counts, or what will happen when they answer. */
function useFootnote(): string {
  const {planAtom, replyAtom, voiceAtom} = useMolecule(tradePlanMolecule)
  const {when, where, amount} = useAtomValue(planAtom)
  const {agreeing, suggesting} = useAtomValue(replyAtom)
  const voice = useAtomValue(voiceAtom)
  const {t} = voice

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
  if (stillCounts) return t('tradePlan.stillCounts', {items: stillCounts})
  if (hasChoices(suggesting)) return t('tradePlan.anyPickCounts')
  return hasValues(suggesting) && !hasValues(agreeing)
    ? t('tradePlan.oneTapToAgree')
    : t('tradePlan.yourAnswer')
}

/** What I am putting together, with the keyboard to fill it. */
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
    offeredAtom,
    replyAtom,
    termsAtom,
    typedAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const draft = useAtomValue(draftAtom)
  const isReplyReady = useAtomValue(isReplyReadyAtom)
  const offered = useAtomValue(offeredAtom)
  const {agreeing, suggesting} = useAtomValue(replyAtom)
  const terms = useAtomValue(termsAtom)
  const {isUnsure} = useAtomValue(typedAtom)
  const voice = useAtomValue(voiceAtom)
  const {t} = voice
  const clearDraft = useSetAtom(clearTradePlanDraftActionAtom)
  const setIsPlainText = useSetAtom(isPlainTextAtom)
  const setOpenPad = useSetAtom(openPadAtom)
  const footnote = useFootnote()
  const theme = useTheme()

  const names = {
    when: t('tradePlan.time'),
    where: t('tradePlan.place'),
    amount: t('tradePlan.amount'),
  }
  const question = {
    when: t('tradePlan.askWhen'),
    where: '',
    amount: t('tradePlan.askAmount'),
  }[openTerm ?? 'when']
  const hasDays = !!draft.days?.length
  const isSaid = {
    when: hasDays || !!draft.time || isUnsure,
    where: !!draft.where,
    amount: !!draft.amount,
  }
  const shown = Array.filter(
    terms,
    (term) => isSaid[term] || term === openTerm || blankTerms.includes(term)
  )

  const sayWhen = (): {value: string; detail?: string} => {
    const days = draft.days?.length ? daysLabel(draft.days, voice) : undefined
    const time = draft.time && timeLabel(draft.time, voice)
    if (days && time) return {value: t('tradePlan.whenLabel', {days, time})}
    if (days)
      return {value: days, detail: capitalize(t('tradePlan.blank.time'), voice)}
    if (time)
      return {value: time, detail: capitalize(t('tradePlan.blank.days'), voice)}
    return {value: names.when}
  }
  const say = (term: TermKey): {value: string; detail?: string} => {
    if (term === 'when') return sayWhen()
    const values: PlanValues =
      term === 'where' ? {where: draft.where} : {amount: draft.amount}
    return hasValues(values)
      ? {
          value: valuesLabel(values, voice),
          detail: detailLabel(values, voice),
        }
      : {value: names[term]}
  }

  return (
    <YStack>
      <XStack ai="center" gap="$3" pl="$5" pr="$3">
        <Typography f={1} variant="description" color="$foregroundSecondary">
          {isReplyReady ? footnote : question}
        </Typography>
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
      {Array.map(shown, (term) => {
        const {detail, value} = say(term)
        const insteadOf = {[term]: suggesting[term] && offered[term]}
        return (
          <YStack key={term} pb={term === openTerm ? '$3' : '$0'}>
            <PlanRow
              value={capitalize(value, voice)}
              detail={detail}
              isSet={term === 'when' ? hasDays && !!draft.time : isSaid[term]}
              isExpanded={term === openTerm}
              note={
                hasValues(agreeing) && hasValues(insteadOf)
                  ? t('tradePlan.yourSuggestion', {
                      value: valuesLabel(insteadOf, voice),
                    })
                  : undefined
              }
              onPress={() => {
                if (term === openTerm) setOpenPad(undefined)
                else onOpenPad(term)
              }}
            />
            {term === openTerm ? <Pad term={term} /> : null}
          </YStack>
        )
      })}
    </YStack>
  )
}

/** Typed plans leave with their words, only an agreement gets its own button. */
export function BuilderButton({
  isAsking,
  onSend,
}: {
  /** A question is still open above, so sending is not the main thing yet. */
  readonly isAsking: boolean
  readonly onSend: () => void
}): React.ReactElement | null {
  const {
    blankTermsAtom,
    isReplyReadyAtom,
    isSentWithWordsAtom,
    replyAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const isReplyReady = useAtomValue(isReplyReadyAtom)
  const isSentWithWords = useAtomValue(isSentWithWordsAtom)
  const {agreeing, suggesting} = useAtomValue(replyAtom)
  const {t} = useAtomValue(voiceAtom)

  if (!isReplyReady || isSentWithWords) return null

  const label = hasValues(agreeing)
    ? t(
        hasValues(suggesting)
          ? 'tradePlan.agreeAndSuggest'
          : 'tradePlan.agreeAll'
      )
    : suggesting.when && !suggesting.where && blankTerms.includes('where')
      ? t('tradePlan.sendWithoutPlace')
      : t('common.send')

  return (
    <Button
      mx="$5"
      mt="$3"
      size="medium"
      variant={isAsking ? 'secondary' : 'primary'}
      numberOfLines={2}
      onPress={onSend}
    >
      {label}
    </Button>
  )
}
