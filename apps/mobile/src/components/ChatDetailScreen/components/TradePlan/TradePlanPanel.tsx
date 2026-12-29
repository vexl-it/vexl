import {ChevronDown, ChevronLeft, IconButton, Typography} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Effect} from 'effect'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React, {useEffect, useRef} from 'react'
import {Keyboard} from 'react-native'
import {useTheme, XStack, YStack} from 'tamagui'
import {refreshBtcPriceActionAtom} from '../../../../state/currentBtcPriceAtoms'
import {
  openPadAtom,
  tappedDraftAtom,
} from '../../../../state/tradePlan/atoms/draftAtoms'
import {
  draftOptions,
  hasValues,
  isDraftEmpty,
} from '../../../../state/tradePlan/draft'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {currencies} from '../../../../utils/localization/currency'
import {chatMolecule} from '../../atoms'
import {Answer} from './Answer'
import {Builder, SendButton} from './Builder'
import {tradePlanMolecule} from './molecule'
import {Overview} from './Overview'
import {Pad} from './Pads'
import {Starters} from './Starters'

/** Sits on the message box and always shows only the one thing that is next. */
export function TradePlanPanel({
  isInputFocused,
  sendTypedText,
}: {
  readonly isInputFocused: boolean
  readonly sendTypedText: () => void
}): React.ReactElement | null {
  const {
    blankTermsAtom,
    draftAtom,
    isAnswerHiddenAtom,
    isOverviewOpenAtom,
    isSettledAtom,
    isTypingPlanAtom,
    keepAgreedActionAtom,
    offeredAtom,
    sendReplyActionAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const {tradeOrOriginOfferCurrencyAtom} = useMolecule(chatMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const draft = useAtomValue(draftAtom)
  const [isAnswerHidden, setIsAnswerHidden] = useAtom(isAnswerHiddenAtom)
  const [isOverviewOpen, setIsOverviewOpen] = useAtom(isOverviewOpenAtom)
  const isSettled = useAtomValue(isSettledAtom)
  const wasSettledRef = useRef(isSettled)
  const isTyping = useAtomValue(isTypingPlanAtom)
  const offered = useAtomValue(offeredAtom)
  const voice = useAtomValue(voiceAtom)
  const keepAgreed = useSetAtom(keepAgreedActionAtom)
  const sendReply = useSetAtom(sendReplyActionAtom)
  const [openTerm, setOpenTerm] = useAtom(openPadAtom)
  const setTappedDraft = useSetAtom(tappedDraftAtom)
  const refreshBtcPrice = useSetAtom(refreshBtcPriceActionAtom)
  const theme = useTheme()
  const {t} = voice

  useEffect(() => {
    void refreshBtcPrice(tradeOrOriginOfferCurrencyAtom)()
    void refreshBtcPrice(currencies.EUR.code)()
  }, [refreshBtcPrice, tradeOrOriginOfferCurrencyAtom])

  useEffect(() => {
    if (wasSettledRef.current === isSettled) return
    wasSettledRef.current = isSettled
    setIsOverviewOpen(isSettled)
  }, [isSettled, setIsOverviewOpen])

  const openPad = (term: TermKey): void => {
    Keyboard.dismiss()
    setOpenTerm(term)
  }
  const closePad = (): void => {
    setOpenTerm(undefined)
    // Days without a time say nothing yet
    if (!draftOptions(draft, voice.now))
      setTappedDraft(({days, time, ...rest}) => rest)
  }
  const send = (): void => {
    // The words stay in the message box until the plan is delivered
    sendReply().pipe(
      Effect.tap((sent) => {
        if (sent) sendTypedText()
      }),
      Effect.runFork
    )
  }
  const names = {
    when: t('tradePlan.otherTime'),
    where: t('tradePlan.otherPlace'),
    amount: t('tradePlan.otherAmount'),
  }

  const isAnswering = hasValues(offered) && !isTyping
  const content = ((): React.ReactElement | null => {
    if (isAnswering && openTerm)
      return (
        <YStack gap="$3">
          <XStack ai="center" gap="$2" px="$3">
            <IconButton
              backgroundColor="transparent"
              aria-label={t('common.back')}
              onPress={closePad}
            >
              <ChevronLeft size={24} color={theme.foregroundPrimary.get()} />
            </IconButton>
            <Typography
              f={1}
              variant="paragraphSmallBold"
              color="$foregroundPrimary"
            >
              {names[openTerm]}
            </Typography>
          </XStack>
          <Pad term={openTerm} />
        </YStack>
      )

    if (isAnswering && (isAnswerHidden || isInputFocused))
      return (
        <XStack
          ai="center"
          gap="$3"
          px="$5"
          role="button"
          onPress={() => {
            Keyboard.dismiss()
            setIsAnswerHidden(false)
          }}
        >
          <Typography
            f={1}
            variant="paragraphSmallBold"
            color="$foregroundPrimary"
          >
            {t('tradePlan.status.yourTurn')}
          </Typography>
          <Typography
            variant="paragraphSmallBold"
            color="$accentHighlightSecondary"
          >
            {t('tradePlan.showAnswer')}
          </Typography>
        </XStack>
      )

    if (isAnswering)
      return (
        <YStack gap="$4">
          <XStack>
            <YStack f={1}>
              <Answer
                onOpenPad={openPad}
                onKeep={() => {
                  Effect.runFork(keepAgreed())
                }}
              />
            </YStack>
            <IconButton
              position="absolute"
              top="$-3"
              right="$3"
              backgroundColor="transparent"
              aria-label={t('tradePlan.hide')}
              onPress={() => {
                setIsAnswerHidden(true)
              }}
            >
              <ChevronDown size={20} color={theme.foregroundSecondary.get()} />
            </IconButton>
          </XStack>
          <SendButton isAsking={false} onPress={send} />
        </YStack>
      )

    if (openTerm || isTyping || !isDraftEmpty(draft))
      return (
        <YStack gap="$4">
          <Builder
            isTyping={isTyping}
            openTerm={openTerm}
            onOpenPad={openPad}
          />
          <SendButton isAsking={!!openTerm} onPress={send} />
        </YStack>
      )

    if (isInputFocused) return null
    if (isOverviewOpen) return <Overview onOpenPad={openPad} />
    return blankTerms.length > 0 ? <Starters onOpenPad={openPad} /> : null
  })()

  return content ? (
    <YStack
      backgroundColor="$backgroundSecondary"
      borderTopWidth="$0.5"
      borderTopColor="$backgroundTertiary"
      pt="$4"
    >
      {content}
    </YStack>
  ) : null
}
