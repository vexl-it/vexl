import {deepEqual} from 'fast-equals'
import {applyFee} from '../../components/TradeCalculator/helpers'
import {draftOptions, type DraftPlace} from './draft'
import {type ParsedPlan} from './parse'
import {isSamePlace, type PlanValues} from './plan'

function saysAmount(
  {amount: said}: ParsedPlan,
  amount: NonNullable<PlanValues['amount']>
): boolean {
  const {btcAmount, feeAmount = 0, fiatAmount = 0, tradePriceType} = amount
  if (!said || tradePriceType !== 'live') return false
  if ((said.premium ?? feeAmount) !== feeAmount) return false
  return said.unit === 'btc'
    ? said.value === btcAmount
    : // The stored cash is without the premium and rounded
      Math.abs(said.value - applyFee(fiatAmount, feeAmount)) <= 1
}

/** What the typed words leave out or say differently. */
export function missingInWords(
  {when, where, amount}: PlanValues,
  words: ParsedPlan,
  places: readonly DraftPlace[],
  sentAt: number
): PlanValues {
  const {days, placeId, time} = words
  const saidPlace = placeId === undefined ? undefined : places[Number(placeId)]
  return {
    when: deepEqual(draftOptions({days, time}, sentAt), when)
      ? undefined
      : when,
    where:
      where && saidPlace && isSamePlace(saidPlace, where) ? undefined : where,
    amount: amount && saysAmount(words, amount) ? undefined : amount,
  }
}
