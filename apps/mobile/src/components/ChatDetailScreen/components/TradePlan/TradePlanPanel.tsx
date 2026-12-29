import {ChevronLeft, IconButton, Typography} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Effect} from 'effect'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React, {useEffect, useRef} from 'react'
import {Keyboard, ScrollView, useWindowDimensions} from 'react-native'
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

/** Small screens and large text keep some of the chat and the button in sight. */
function PanelScroll({
  children,
}: {
  readonly children: React.ReactNode
}): React.ReactElement {
  const {height} = useWindowDimensions()
  return (
    <ScrollView
      bounces={false}
      keyboardShouldPersistTaps="handled"
      style={{flexGrow: 0, maxHeight: height * 0.4}}
    >
      {children}
    </ScrollView>
  )
}

/** Sits on the message box and always shows only the one thing that is next. */
export function TradePlanPanel({
  onSent,
}: {
  /** The plan came from the typed words, which are not sent yet. */
  readonly onSent: (areWordsOutdated: boolean) => void
}): React.ReactElement | null {
  const {
    areWordsOutdatedAtom,
    blankTermsAtom,
    draftAtom,
    isAnswerHiddenAtom,
    isInputFocusedAtom,
    isNetworkMissingAtom,
    isOverviewOpenAtom,
    isSettledAtom,
    isTypingPlanAtom,
    keepAgreedActionAtom,
    offeredAtom,
    sendReplyActionAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const {tradeOrOriginOfferCurrencyAtom} = useMolecule(chatMolecule)
  const areWordsOutdated = useAtomValue(areWordsOutdatedAtom)
  const blankTerms = useAtomValue(blankTermsAtom)
  const draft = useAtomValue(draftAtom)
  const [isAnswerHidden, setIsAnswerHidden] = useAtom(isAnswerHiddenAtom)
  const isInputFocused = useAtomValue(isInputFocusedAtom)
  const [isOverviewOpen, setIsOverviewOpen] = useAtom(isOverviewOpenAtom)
  const isSettled = useAtomValue(isSettledAtom)
  const wasSettledRef = useRef(isSettled)
  const isNetworkMissing = useAtomValue(isNetworkMissingAtom)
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
    setIsOverviewOpen(isSettled && isNetworkMissing)
  }, [isNetworkMissing, isSettled, setIsOverviewOpen])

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
    Keyboard.dismiss()
    // The words stay in the message box until the plan is delivered
    sendReply().pipe(
      Effect.tap((sent) => {
        if (sent && isTyping) onSent(areWordsOutdated)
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
          minHeight="$9"
          role="button"
          pressStyle={{opacity: 0.7}}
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
            color="$accentHighlightPrimary"
          >
            {t('tradePlan.showAnswer')}
          </Typography>
        </XStack>
      )

    if (isAnswering)
      return (
        <YStack gap="$4">
          <PanelScroll>
            <Answer
              onHide={() => {
                setIsAnswerHidden(true)
              }}
              onOpenPad={openPad}
              onKeep={() => {
                Effect.runFork(keepAgreed())
              }}
            />
          </PanelScroll>
          <SendButton isAsking={false} onPress={send} />
        </YStack>
      )

    if (openTerm || isTyping || !isDraftEmpty(draft))
      return (
        <YStack gap="$4">
          <PanelScroll>
            <Builder
              isTyping={isTyping}
              openTerm={openTerm}
              onOpenPad={openPad}
            />
          </PanelScroll>
          <SendButton isAsking={!!openTerm} onPress={send} />
        </YStack>
      )

    if (isInputFocused) return null
    if (isOverviewOpen)
      return (
        <PanelScroll>
          <Overview onOpenPad={openPad} />
        </PanelScroll>
      )
    return blankTerms.length > 0 ? <Starters onOpenPad={openPad} /> : null
  })()

  return content ? (
    <YStack
      backgroundColor="$backgroundSecondary"
      borderTopWidth="$0.5"
      borderTopColor="$backgroundTertiary"
      pt="$4"
      pb={openTerm ? '$4' : '$0'}
    >
      {content}
    </YStack>
  ) : null
}
