import {
  type AmountChatMessage,
  type AmountData,
} from '@vexl-next/domain/src/general/tradeChecklist'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Schema} from 'effect'
import {normalizeFormattingLocale} from '../../../utils/localization/formatting'
import {
  amountSettled,
  calculateBtcPricePercentageDifference,
  equalAmountQuotes,
  formatQuoteBtc,
  getAmountMessageStatus,
  getLatestAmountDataMessage,
  getQuoteTotalFiat,
} from './amount'

const quote: AmountData = {
  btcAmount: 0.001,
  btcPrice: 100_000,
  currency: 'EUR',
  feeAmount: 0,
  fiatAmount: 100,
  tradePriceType: 'live',
}

function message(time: number, overrides?: AmountData): AmountChatMessage {
  return {
    ...quote,
    ...overrides,
    timestamp: Schema.decodeSync(UnixMilliseconds)(time),
  }
}

test('requires a quote from each person to settle', () => {
  const first = message(0)

  expect(amountSettled({})).toBe(false)
  expect(amountSettled({sent: first})).toBe(false)
  expect(amountSettled({received: first})).toBe(false)
  expect(getLatestAmountDataMessage({sent: first})).toMatchObject({
    by: 'me',
    status: 'pending',
  })
  expect(getLatestAmountDataMessage({received: first})).toMatchObject({
    by: 'them',
    status: 'pending',
  })
})

test('settles matching quotes from either perspective despite legacy defaults', () => {
  const legacy = message(1, {feeAmount: undefined, tradePriceType: undefined})
  const accepted = message(2)

  expect(amountSettled({sent: legacy, received: accepted})).toBe(true)
  expect(amountSettled({sent: accepted, received: legacy})).toBe(true)
  expect(
    getLatestAmountDataMessage({sent: legacy, received: accepted})
  ).toMatchObject({by: 'them', status: 'accepted'})
  expect(
    getLatestAmountDataMessage({sent: accepted, received: legacy})
  ).toMatchObject({by: 'me', status: 'accepted'})
})

test('settles a legacy custom rate and its matching your-rate confirmation', () => {
  const proposed = message(1, {tradePriceType: 'custom'})
  const accepted = message(2, {tradePriceType: 'your'})

  expect(
    getLatestAmountDataMessage({sent: proposed, received: accepted})
  ).toMatchObject({
    amountData: {tradePriceType: 'custom'},
    status: 'accepted',
  })
  expect(
    getLatestAmountDataMessage({sent: accepted, received: proposed})
  ).toMatchObject({
    amountData: {tradePriceType: 'your'},
    status: 'accepted',
  })
})

test.each<AmountData>([
  {btcAmount: 0.00100001},
  {btcPrice: 100_000.00001},
  {currency: 'USD'},
  {feeAmount: 1},
  {fiatAmount: 100.00001},
  {tradePriceType: 'frozen'},
])('keeps a counterproposal pending when it changes %j', (change) => {
  const sent = message(1)
  const received = message(2, change)

  expect(equalAmountQuotes(sent, received)).toBe(false)
  expect(amountSettled({sent, received})).toBe(false)
  const latest = getLatestAmountDataMessage({sent, received})
  expect(latest).toMatchObject({by: 'them', status: 'pending'})
})

test('makes the received quote actionable when conflicting proposals tie', () => {
  const sent = message(1)
  const received = message(1, {btcPrice: 105_000})
  const latest = getLatestAmountDataMessage({sent, received})

  expect(latest).toMatchObject({
    by: 'them',
    status: 'pending',
    amountData: received,
  })
  expect(latest && getAmountMessageStatus(latest, sent, 'sent')).toBe(
    'outdated'
  )
  expect(latest && getAmountMessageStatus(latest, received, 'received')).toBe(
    'pending'
  )
})

test('shows tied matching messages as accepted on both cards', () => {
  const sent = message(1, {tradePriceType: 'your'})
  const received = message(1, {tradePriceType: 'custom'})
  const latest = getLatestAmountDataMessage({sent, received})

  expect(latest && getAmountMessageStatus(latest, sent, 'sent')).toBe(
    'accepted'
  )
  expect(latest && getAmountMessageStatus(latest, received, 'received')).toBe(
    'accepted'
  )
})

test('formats one satoshi without exponent notation in either locale', () => {
  const english = normalizeFormattingLocale('en')
  const czech = normalizeFormattingLocale('cs')

  expect(formatQuoteBtc(0.00000001, english)).toBe('0.00000001')
  expect(formatQuoteBtc(0.00000001, czech)).toBe('0,00000001')
  expect(formatQuoteBtc(0.001, english)).toBe('0.001')
})

test('applies the fee before rounding the displayed fiat total', () => {
  expect(getQuoteTotalFiat({...quote, fiatAmount: 101, feeAmount: 2.5})).toBe(
    104
  )
  expect(getQuoteTotalFiat({...quote, fiatAmount: 101, feeAmount: -2.5})).toBe(
    98
  )
  expect(getQuoteTotalFiat({...quote, feeAmount: undefined})).toBe(100)
})

test('compares a received fixed quote only against a valid market rate', () => {
  const received = {
    by: 'them',
    status: 'pending',
    amountData: message(1, {tradePriceType: 'frozen'}),
  } as const
  expect(calculateBtcPricePercentageDifference(received, 80_000)).toBe(25)
  expect(
    calculateBtcPricePercentageDifference(received, undefined)
  ).toBeUndefined()
  expect(calculateBtcPricePercentageDifference(received, 0)).toBeUndefined()
  expect(
    calculateBtcPricePercentageDifference(
      {...received, amountData: message(1)},
      80_000
    )
  ).toBeUndefined()
})
