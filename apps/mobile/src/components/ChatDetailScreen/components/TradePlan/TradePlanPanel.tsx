import {useMolecule} from 'bunshi/react'
import {Effect} from 'effect'
import {useAtom, useAtomValue, useSetAtom} from 'jotai'
import React, {useEffect, useRef} from 'react'
import {Keyboard, ScrollView, useWindowDimensions} from 'react-native'
import {YStack} from 'tamagui'
import {refreshBtcPriceActionAtom} from '../../../../state/currentBtcPriceAtoms'
import {
  openPadAtom,
  tappedDraftAtom,
} from '../../../../state/tradePlan/atoms/draftAtoms'
import {draftOptions, hasValues} from '../../../../state/tradePlan/draft'
import {type TermKey} from '../../../../state/tradePlan/plan'
import {currencies} from '../../../../utils/localization/currency'
import {chatMolecule} from '../../atoms'
import {Answer, AnswerButtons} from './Answer'
import {Builder, BuilderButton} from './Builder'
import {tradePlanMolecule} from './molecule'
import {Overview} from './Overview'
import {PadScreen} from './PadScreen'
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
  onSend,
}: {
  readonly onSend: () => void
}): React.ReactElement | null {
  const {
    blankTermsAtom,
    draftAtom,
    isAnswerHiddenAtom,
    isInputFocusedAtom,
    isNetworkMissingAtom,
    isOverviewOpenAtom,
    isSettledAtom,
    isReplyReadyAtom,
    isTypingPlanAtom,
    isWhenUnfinishedAtom,
    keepAgreedActionAtom,
    offeredAtom,
    voiceAtom,
  } = useMolecule(tradePlanMolecule)
  const {tradeOrOriginOfferCurrencyAtom} = useMolecule(chatMolecule)
  const blankTerms = useAtomValue(blankTermsAtom)
  const draft = useAtomValue(draftAtom)
  const isAnswerHidden = useAtomValue(isAnswerHiddenAtom)
  const isInputFocused = useAtomValue(isInputFocusedAtom)
  const [isOverviewOpen, setIsOverviewOpen] = useAtom(isOverviewOpenAtom)
  const isSettled = useAtomValue(isSettledAtom)
  const wasSettledRef = useRef(isSettled)
  const isNetworkMissing = useAtomValue(isNetworkMissingAtom)
  const isReplyReady = useAtomValue(isReplyReadyAtom)
  const isTyping = useAtomValue(isTypingPlanAtom)
  const isWhenUnfinished = useAtomValue(isWhenUnfinishedAtom)
  const offered = useAtomValue(offeredAtom)
  const voice = useAtomValue(voiceAtom)
  const keepAgreed = useSetAtom(keepAgreedActionAtom)
  const [openTerm, setOpenTerm] = useAtom(openPadAtom)
  const setTappedDraft = useSetAtom(tappedDraftAtom)
  const refreshBtcPrice = useSetAtom(refreshBtcPriceActionAtom)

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

  const isAnswering = hasValues(offered) && !isTyping
  const content = ((): React.ReactElement | null => {
    // Changing one thing of a plan, there is nothing else to put together
    const isLooking = isAnswering || (!isTyping && !blankTerms.includes('when'))
    if (openTerm && isLooking)
      return <PadScreen key={openTerm} term={openTerm} onClose={closePad} />

    // The header line opens it again
    if (isAnswering && (isAnswerHidden || isInputFocused)) return null

    if (isAnswering)
      return (
        <>
          <PanelScroll>
            <Answer onOpenPad={openPad} />
          </PanelScroll>
          <AnswerButtons
            onKeep={() => {
              Effect.runFork(keepAgreed())
            }}
            onSend={onSend}
          />
        </>
      )

    // Words that only repeat the plan need no answer
    if (openTerm || isReplyReady || isWhenUnfinished)
      return (
        <>
          <PanelScroll>
            <Builder
              isTyping={isTyping}
              openTerm={openTerm}
              onOpenPad={openPad}
            />
          </PanelScroll>
          <BuilderButton isAsking={!!openTerm} onSend={onSend} />
        </>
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
      pt="$3"
      pb={openTerm ? '$4' : '$2'}
    >
      {content}
    </YStack>
  ) : null
}
