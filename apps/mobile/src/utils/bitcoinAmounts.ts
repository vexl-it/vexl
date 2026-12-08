import {type BtcOrSat} from '@vexl-next/domain/src/general/tradeChecklist'
import {BigDecimal} from 'effect'

export const DECIMALS_FOR_BTC_VALUE = 8
export const SATOSHIS_IN_BTC = 10 ** DECIMALS_FOR_BTC_VALUE
const satoshisInBtc = BigDecimal.make(BigInt(SATOSHIS_IN_BTC), 0)

function roundSats(
  amount: BigDecimal.BigDecimal,
  unit: BtcOrSat
): number | undefined {
  const sats = BigDecimal.unsafeToNumber(
    BigDecimal.round(
      unit === 'BTC' ? BigDecimal.multiply(amount, satoshisInBtc) : amount
    )
  )
  return Number.isSafeInteger(sats) && sats >= 0 ? sats : undefined
}

export function amountToSats(
  amount: number,
  unit: BtcOrSat
): number | undefined {
  if (!Number.isFinite(amount) || amount < 0) return undefined

  return roundSats(BigDecimal.unsafeFromNumber(amount), unit)
}

export function decimalBtcFromSats(sats: number): BigDecimal.BigDecimal {
  return BigDecimal.make(BigInt(sats), DECIMALS_FOR_BTC_VALUE)
}

export function formatSats(sats: number | undefined, unit: BtcOrSat): string {
  if (sats === undefined) return ''

  return unit === 'SAT'
    ? String(sats)
    : BigDecimal.format(decimalBtcFromSats(sats))
}

export function normalizeInputString(input: string): string {
  const normalized = input.replace(/\s/g, '').replace(/,/g, '.')

  if (normalized === '') return ''
  if (normalized === '.') return '0.'

  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) {
    return '0'
  }

  return Number.isFinite(Number(normalized))
    ? normalized.replace(/^0+(?=\d)/, '')
    : '0'
}

export function parseNormalizedInput(input: string): number {
  return Number(normalizeInputString(input))
}

function normalizedInputToSats(
  normalized: string,
  unit: BtcOrSat
): number | undefined {
  const amount = /e/i.test(normalized)
    ? BigDecimal.unsafeFromNumber(Number(normalized))
    : BigDecimal.unsafeFromString(normalized)
  return roundSats(amount, unit)
}

export function amountInputToSats(
  input: string,
  unit: BtcOrSat
): number | undefined {
  const normalized = normalizeInputString(input)
  return normalized ? normalizedInputToSats(normalized, unit) : undefined
}

export function normalizeBtcInput(input: string, btcUnit: BtcOrSat): string {
  const normalized = normalizeInputString(input)
  if (!normalized) return ''

  const sats = normalizedInputToSats(normalized, btcUnit)
  const fraction = normalized.split('.')[1]
  if (
    sats !== undefined &&
    btcUnit === 'BTC' &&
    !/e/i.test(normalized) &&
    (fraction?.length ?? 0) <= DECIMALS_FOR_BTC_VALUE
  ) {
    return normalized
  }

  return formatSats(sats, btcUnit)
}

export function btcToSat(btcAmount: number): string {
  return formatSats(amountToSats(btcAmount, 'BTC'), 'SAT')
}

export function amountInputToBtc(amount: string, btcUnit: BtcOrSat): number {
  const sats = amountInputToSats(amount, btcUnit)
  return (sats ?? 0) / SATOSHIS_IN_BTC
}

export function btcToAmountInput(btcAmount: number, btcUnit: BtcOrSat): string {
  return formatSats(amountToSats(btcAmount, 'BTC'), btcUnit)
}

export function fiatToAmountInput(
  fiatAmount: number,
  pricePerBtc: number,
  btcUnit: BtcOrSat
): string {
  const fiatInSats = BigDecimal.unsafeDivide(
    BigDecimal.multiply(BigDecimal.unsafeFromNumber(fiatAmount), satoshisInBtc),
    BigDecimal.unsafeFromNumber(pricePerBtc)
  )
  return formatSats(roundSats(fiatInSats, 'SAT'), btcUnit)
}
