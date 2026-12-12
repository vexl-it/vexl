import {useNavigation} from '@react-navigation/native'
import {
  generateChatId,
  generateChatMessageId,
} from '@vexl-next/domain/src/general/messaging'
import {
  AmountChatMessage,
  type AmountData,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {Array, Option, Schema} from 'effect'
import {atom, createStore, Provider} from 'jotai'
import React, {act, type ReactNode} from 'react'
import {type createRoot, type Root} from 'react-dom/client'
import {type TradeChecklistStackScreenProps} from '../../../../navigationTypes'
import messagingStateAtom from '../../../../state/chat/atoms/messagingStateAtom'
import {
  dummyChatWithMessages,
  type ChatMessageWithState,
} from '../../../../state/chat/domain'
import {
  checklistChatIdsAtom,
  setParentChatActionAtom,
  tradeChecklistAmountDataAtom,
} from '../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {updatesToBeSentAtom} from '../../../../state/tradeChecklist/atoms/updatesToBeSentAtom'
import TradeChecklistAmountSuggestionView from '../../../ChatDetailScreen/components/VexlbotMessageItem/components/TradeChecklistAmountSuggestionView'
import TradeChecklistAmountView from '../../../ChatDetailScreen/components/VexlbotMessageItem/components/TradeChecklistAmountView'
import {askAreYouSureAndClearUpdatesToBeSentActionAtom} from '../../atoms/updatesToBeSentAtom'
import CalculateAmountCell from '../AgreeOnTradeDetailsScreen/components/CalculateAmountCell'
import ConfirmAmountScreen from './components/ConfirmAmountScreen'

const mockNavigate = jest.fn()
const mockExit = jest.fn()

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: mockNavigate}),
}))

jest.mock('@vexl-next/ui', () => {
  function Button({
    children,
    onPress,
    disabled,
  }: {
    children: ReactNode
    onPress?: () => void
    disabled?: boolean
  }): React.ReactElement {
    return (
      <button disabled={disabled} onClick={onPress}>
        {children}
      </button>
    )
  }

  function Content({children}: {children: ReactNode}): React.ReactElement {
    return <div>{children}</div>
  }

  return {
    Button,
    ChecklistCell: ({
      headline,
      onPress,
    }: {
      headline: string
      onPress: () => void
    }) => <Button onPress={onPress}>{headline}</Button>,
    tokens: {space: {2: {val: 8}}, size: {13: {val: 100}}},
    Typography: Content,
    XStack: Content,
    YStack: Content,
  }
})

jest.mock('@react-native-clipboard/clipboard', () => ({}))

jest.mock('../../../ChatDetailScreen/atoms', () => ({}))

jest.mock('bunshi/dist/react', () => ({useMolecule: () => mockChatAtoms}), {
  virtual: true,
})

jest.mock(
  '../../../ChatDetailScreen/components/VexlbotMessageItem/components/VexlbotActionCard',
  () => ({
    __esModule: true,
    default: ({
      children,
      buttonText,
      onPress,
    }: {
      children?: ReactNode
      buttonText?: string
      onPress?: () => void
    }) => (
      <section>
        {children}
        {!!buttonText && <button onClick={onPress}>{buttonText}</button>}
      </section>
    ),
  })
)

jest.mock(
  '../../../ChatDetailScreen/components/VexlbotMessageItem/components/VexlbotNextActionSuggestion',
  () => ({})
)

jest.mock('../../useTradeChecklistExitNavigation', () => ({
  useTradeChecklistExitNavigation: () => mockExit,
}))

jest.mock('../TradeChecklistItemPageLayout', () => ({
  TradeChecklistItemPageLayout: ({
    children,
    bottomButton,
  }: {
    children: ReactNode
    bottomButton: {disabled: boolean; onPress: () => void; text: string}
  }) => (
    <section>
      {children}
      <button disabled={bottomButton.disabled} onClick={bottomButton.onPress}>
        {bottomButton.text}
      </button>
    </section>
  ),
}))

jest.mock('../../../../state/chat/atoms/messagingStateAtom', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {__esModule: true, default: createAtom([])}
})

jest.mock('../../../../state/chat/atoms/createCommonConnectionsAtoms', () => ({
  createCommonConnectionsAtoms: () => ({}),
}))

jest.mock(
  '../../../../state/chat/atoms/createFriendCheckAvailableAtom',
  () => ({
    createFriendCheckAvailableAtom: () => ({}),
  })
)

jest.mock('../../../../state/marketplace/atoms/offersState', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  const offer = createAtom(undefined)
  return {offerForChatOriginAtom: () => offer}
})

jest.mock('../../../../utils/localization/formattingLocaleAtom', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {formattingLocaleAtom: createAtom('en-US')}
})

jest.mock('../../../../utils/localization/I18nProvider', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  const t = (key: string): string => key
  return {useTranslation: () => ({t}), translationAtom: createAtom({t})}
})

jest.mock('../../../ToastNotification/atom', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  return {toastNotificationAtom: createAtom(null, () => undefined)}
})

jest.mock(
  '../../../../state/chat/atoms/sendTradeChecklistUpdateActionAtom',
  () => ({})
)
jest.mock('../../../../utils/reportError', () => ({}))
jest.mock('../../../GlobalDialog', () => {
  const {atom: createAtom} = jest.requireActual('jotai')
  const {Effect} = jest.requireActual('effect')
  return {globalDialogAtom: createAtom(null, () => Effect.succeed(true))}
})
jest.mock('../../../LoadingOverlayProvider', () => ({}))
jest.mock('../DateAndTimeFlow/atoms', () => ({}))

const inbox = dummyChatWithMessages.chat.inbox
const inboxKey = inbox.privateKey.publicKeyPemBase64
const chatA = {chatId: generateChatId(), inboxKey}
const chatB = {chatId: generateChatId(), inboxKey}
const mockChatAtoms = {
  chatIdAtom: atom(chatA.chatId),
  publicKeyPemBase64Atom: atom(inboxKey),
  tradeChecklistAmountAtom: tradeChecklistAmountDataAtom,
  tradeOrOriginOfferCurrencyAtom: atom(undefined),
  btcPricePercentageDifferenceToDisplayInVexlbotMessageAtom: atom(0),
  lastTradeChecklistMessageAtom: atom(Option.none()),
}

const savedQuote = Schema.decodeUnknownSync(AmountChatMessage)({
  tradePriceType: 'frozen',
  btcPrice: 92345,
  btcAmount: 0.00012345,
  fiatAmount: 11.4,
  feeAmount: -2,
  currency: 'USD',
  timestamp: 1789470000000,
})
const queuedQuote: AmountChatMessage = {...savedQuote, btcPrice: 91000}
const receivedQuote: AmountChatMessage = {...savedQuote, tradePriceType: 'your'}
const receivedMessage: ChatMessageWithState = {
  state: 'received',
  message: {
    uuid: generateChatMessageId(),
    messageType: 'TRADE_CHECKLIST_UPDATE',
    time: receivedQuote.timestamp,
    text: 'Checklist updated',
    senderPublicKey: dummyChatWithMessages.chat.otherSide.publicKey,
    tradeChecklistUpdate: {amount: receivedQuote},
  },
}

function makeChatStore(amount: {
  sent?: AmountChatMessage
  received?: AmountChatMessage
}): ReturnType<typeof createStore> {
  const store = createStore()
  store.set(messagingStateAtom, [
    {
      inbox,
      chats: [
        {
          ...dummyChatWithMessages,
          chat: {...dummyChatWithMessages.chat, id: chatA.chatId},
          tradeChecklist: {...dummyChatWithMessages.tradeChecklist, amount},
        },
        {
          ...dummyChatWithMessages,
          chat: {...dummyChatWithMessages.chat, id: chatB.chatId},
        },
      ],
    },
  ])
  store.set(setParentChatActionAtom, chatA)
  return store
}

function ConfirmAmount({
  amountData,
}: {
  amountData: AmountData
}): React.ReactElement {
  const navigation =
    useNavigation<
      TradeChecklistStackScreenProps<'ConfirmAmount'>['navigation']
    >()
  return (
    <ConfirmAmountScreen
      navigation={navigation}
      route={{key: 'confirm', name: 'ConfirmAmount', params: {amountData}}}
    />
  )
}

let container: HTMLDivElement
let root: Root
const {JSDOM} = jest.requireActual<{
  JSDOM: new () => {window: Window}
}>('jsdom')
const {window: testWindow} = new JSDOM()
Object.assign(globalThis, {
  window: testWindow,
  document: testWindow.document,
  IS_REACT_ACT_ENVIRONMENT: true,
})
const {createRoot: createTestRoot} = jest.requireActual<{
  createRoot: typeof createRoot
}>('react-dom/client')

beforeEach(() => {
  jest.clearAllMocks()
  container = document.createElement('div')
  root = createTestRoot(container)
})

afterEach(() => {
  act(() => {
    root.unmount()
  })
  jest.restoreAllMocks()
})

afterAll(() => {
  testWindow.close()
})

function renderWithStore(
  children: ReactNode,
  store: ReturnType<typeof createStore>
): void {
  act(() => {
    root.render(<Provider store={store}>{children}</Provider>)
  })
}

function press(label: string): void {
  const button = Array.findFirst(
    container.querySelectorAll('button'),
    (element) => element.textContent === label
  ).pipe(Option.getOrUndefined)
  expect(button).toBeDefined()
  act(() => button?.click())
}

it('opens the editor with the saved or queued quote and starts empty in the next chat', () => {
  const store = makeChatStore({sent: savedQuote})
  renderWithStore(<CalculateAmountCell />, store)

  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('CalculateAmount', {
    amountData: savedQuote,
  })

  act(() => {
    store.set(updatesToBeSentAtom, {amount: queuedQuote})
  })
  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('CalculateAmount', {
    amountData: queuedQuote,
  })

  act(() => {
    store.set(setParentChatActionAtom, chatB)
  })
  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('CalculateAmount', {
    amountData: undefined,
  })
})

it('opens the chat shortcut with the settled quote and starts empty in a different chat', () => {
  const store = makeChatStore({sent: savedQuote, received: savedQuote})
  renderWithStore(<TradeChecklistAmountSuggestionView />, store)
  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('TradeChecklistFlow', {
    ...chatA,
    screen: 'CalculateAmount',
    params: {amountData: savedQuote},
  })

  act(() => {
    store.set(setParentChatActionAtom, chatB)
    store.set(mockChatAtoms.chatIdAtom, chatB.chatId)
  })
  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('TradeChecklistFlow', {
    ...chatB,
    screen: 'CalculateAmount',
    params: {amountData: undefined},
  })
})

it('forwards the pending received quote to confirmation from the checklist and the chat card', () => {
  const store = makeChatStore({received: receivedQuote})
  const amountData = {...receivedQuote, tradePriceType: 'custom'}
  renderWithStore(
    <>
      <CalculateAmountCell />
      <TradeChecklistAmountView message={receivedMessage} />
    </>,
    store
  )

  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('ConfirmAmount', {amountData})
  press('messages.confirmOrEdit')
  expect(mockNavigate).toHaveBeenLastCalledWith('TradeChecklistFlow', {
    ...chatA,
    screen: 'ConfirmAmount',
    params: {amountData},
  })

  act(() => {
    store.set(updatesToBeSentAtom, {amount: queuedQuote})
  })
  press('tradeChecklist.options.CALCULATE_AMOUNT')
  expect(mockNavigate).toHaveBeenLastCalledWith('CalculateAmount', {
    amountData: queuedQuote,
  })
  press('messages.confirmOrEdit')
  expect(mockNavigate).toHaveBeenLastCalledWith('TradeChecklistFlow', {
    ...chatA,
    screen: 'ConfirmAmount',
    params: {amountData},
  })
})

it.each<AmountData['tradePriceType']>(['frozen', 'custom', undefined])(
  'accepts the exact quote with %s price through the checklist queue',
  (tradePriceType) => {
    const store = makeChatStore({received: receivedQuote})
    const {tradePriceType: _priceType, timestamp, ...quote} = savedQuote
    const amountData = tradePriceType ? {...quote, tradePriceType} : quote
    const now = timestamp + 1000
    jest.spyOn(Date, 'now').mockReturnValue(now)
    renderWithStore(<ConfirmAmount amountData={amountData} />, store)

    press('common.accept')
    expect(store.get(updatesToBeSentAtom).amount).toStrictEqual({
      ...amountData,
      ...(tradePriceType === 'custom' ? {tradePriceType: 'your'} : {}),
      timestamp: now,
    })
    expect(mockExit).toHaveBeenCalledTimes(1)
  }
)

it('allows direct acceptance of an incoming quote above the calculator suggestion limit', () => {
  const quote: AmountChatMessage = {
    ...receivedQuote,
    currency: 'EUR',
    btcPrice: 100000,
    btcAmount: 0.12,
    fiatAmount: 12000,
    feeAmount: 0,
  }
  const store = makeChatStore({received: quote})
  renderWithStore(<ConfirmAmount amountData={quote} />, store)
  press('common.accept')
  expect(store.get(updatesToBeSentAtom).amount).toEqual({
    ...quote,
    timestamp: expect.any(Number),
  })
  expect(mockExit).toHaveBeenCalledTimes(1)
})

it.each(['unchanged', 'new edit', 'new chat'])(
  'only discards the confirmed draft after %s',
  async (change) => {
    const store = makeChatStore({})
    store.set(updatesToBeSentAtom, {amount: savedQuote})
    const discard = store.set(
      askAreYouSureAndClearUpdatesToBeSentActionAtom,
      store.get(checklistChatIdsAtom),
      store.get(updatesToBeSentAtom)
    )
    if (change === 'new chat') store.set(setParentChatActionAtom, chatB)
    if (change !== 'unchanged')
      store.set(updatesToBeSentAtom, {amount: queuedQuote})
    expect(await discard()).toBe(change === 'unchanged')
    expect(store.get(updatesToBeSentAtom).amount).toEqual(
      change === 'unchanged' ? undefined : queuedQuote
    )
  }
)

it('allows navigation after the same chat has already sent and cleared the displayed draft', async () => {
  const store = makeChatStore({})
  const draft = {amount: savedQuote}
  store.set(updatesToBeSentAtom, draft)
  const chat = store.get(checklistChatIdsAtom)
  store.set(updatesToBeSentAtom, {})
  expect(
    await store.set(
      askAreYouSureAndClearUpdatesToBeSentActionAtom,
      chat,
      draft
    )()
  ).toBe(true)
})
