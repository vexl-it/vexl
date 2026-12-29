import {
  CODES_THAT_ARE_WORDS,
  currencyPattern,
  currencySignPattern,
  OTHER_CURRENCIES,
  OTHER_CURRENCY_SIGNS,
} from './currencies'
import {foldPattern, LETTER} from './fold'
import {type Language} from './language'
import {AFTER_COMMA, NUMBER, readNumber} from './number'
import {compile, findAll, longestFirst, matches} from './regex'
import {takeMatch, TAKEN, type Sentence} from './sentence'

export interface PlanAmount {
  readonly unit: 'fiat' | 'btc'
  readonly value: number
  readonly premium?: number
}

const SATS_IN_BTC = 1e8
const BTC =
  'btc|bitcoin~|биткоин~|биткойн~|بیتکوین|بیت کوین|ビットコイン|比特币|₿'
const SATS = 'sats?|satosh~|satoš~|сат|сатош~|سات|ساتوشی|サトシ|聪|聰'
const MILLION =
  'million~|milion~|milión~|miljoen~|millon~|milhão|milhões|mln|میلیون|млн|милион~|百万'
/** Says that a number like "5k" is money even without a currency. */
const CASH =
  'cash|on |v hotov~|hotov~|bar|in bar|en efectivo|en liquide|en cash|in contanti|em dinheiro|contant|taslimu|w gotówce|gotówk~|в брой|کاش|نقد~|現金|现金|btc|bitcoin~'

interface AmountRules {
  readonly money: RegExp
  readonly isThousand: RegExp
  readonly afterBareAmount: RegExp
  readonly atBefore: RegExp
  readonly numberBefore: RegExp
  readonly numberAfter: RegExp
  readonly perBtc: RegExp
  readonly premium: RegExp
  readonly price: RegExp
  /** In Iran a bare thousand is in tomans, ten times the rial. */
  readonly allowsBareThousand: boolean
}

/** `undefined` values were said but are not certain. */
interface Money {
  readonly unit: 'fiat' | 'btc'
  readonly value: number | undefined
}

const rulesByContext = new Map<string, AmountRules>()

function wordsOf(
  languages: readonly Language[],
  key: 'thousand' | 'thousandBefore' | 'price' | 'to' | 'and' | 'at'
): string {
  return languages.map(({vocabulary}) => vocabulary.raw(key)).join('|')
}

function createAmountRules(
  currency: string,
  languages: readonly Language[]
): AmountRules {
  const whole = (pattern: string): string =>
    `(?<![${LETTER}])(?:${longestFirst(pattern)})(?![${LETTER}])`
  const own = currencyPattern(currency)
  const thousand = `k|${wordsOf(languages, 'thousand')}|${wordsOf(languages, 'thousandBefore')}`
  const million = foldPattern(MILLION)
  const range = `-|/|${wordsOf(languages, 'to')}|${wordsOf(languages, 'and')}`
  const edge = `(?![${LETTER}])`
  const anyUnit = [
    `(?<btc>${foldPattern(BTC)})`,
    `(?<sats>(?:[km] ?)?(?:${foldPattern(SATS)}))`,
    `(?<own>${longestFirst(own)})`,
    `(?<other>${longestFirst(OTHER_CURRENCIES)})`,
  ].join('|')
  const latinLetter = 'a-z\\u00df-\\u052f'

  return {
    money: compile(
      [
        `(?:(?<![${LETTER}])(?:(?<ownBefore>${currencySignPattern(currency)})|(?<otherBefore>${OTHER_CURRENCY_SIGNS})) ?|(?<![${latinLetter}\\d.,:/'])|${AFTER_COMMA})`,
        `(?:(?<thousandBefore>${wordsOf(languages, 'thousandBefore')}) )?`,
        `(?<sign>[+-])?`,
        `(?:(?<number>${NUMBER})|(?<han>[一二两兩三四五六七八九十]{1,3})(?=[千万]))`,
        // "5000,-" is how prices are written in many countries.
        '(?<dash>,-{1,2})?',
        `(?: ?(?<scale>${longestFirst(`${thousand}|${million}`)})\\.?(?![${LETTER}]))?`,
        `(?: ?(?:${anyUnit})${edge})?`,
      ].join('')
    ),
    isThousand: compile(`^(?:${thousand})$`),
    afterBareAmount: compile(
      `^ ?(?:$|[,.?!;)+-]|${TAKEN}|(?:${foldPattern(CASH)}))`
    ),
    atBefore: compile(`(?<![${LETTER}])(?:${wordsOf(languages, 'at')}) ?$`),
    numberBefore: compile(
      `(?:^|[^\\d:.h])(?:\\d{1,3} |[\\d., ]*\\d(?: ?(?:${thousand}))? ?(?:${range}) ?)$`
    ),
    numberAfter: compile(`^ ?(?:${range}) ?\\d{3,}`),
    perBtc: compile(
      `^ ?(?:/|(?:per|za|pro|por|par|na|за) )(?:1 ?)?(?:${foldPattern(BTC)})`
    ),
    premium: compile(
      '(?<!\\d ?)(?<sign>[+-]) ?(?:(?<value>\\d+(?:[.,]\\d+)?) ?%|% ?(?<valueAfter>\\d+(?:[.,]\\d+)?))(?!\\d)'
    ),
    price: compile(
      `${whole(wordsOf(languages, 'price'))}|\\+ ?\\d|${TAKEN} ?-\\d{1,2}(?![\\d:.,h])`
    ),
    allowsBareThousand: currency !== 'IRR',
  }
}

function getAmountRules(
  currency: string,
  languages: readonly Language[],
  codes: string
): AmountRules {
  const key = `${currency} ${codes}`
  const rules =
    rulesByContext.get(key) ?? createAmountRules(currency, languages)
  rulesByContext.set(key, rules)
  return rules
}

const HAN_DIGITS = '一二三四五六七八九'

function readHanNumber(written: string): number {
  const digits = written.replace(/[两兩]/g, '二')
  const digit = (character: string): number => HAN_DIGITS.indexOf(character) + 1
  const [tens = '', ones] = digits.split('十')
  return ones === undefined
    ? digit(tens)
    : (tens ? digit(tens) : 1) * 10 + (ones ? digit(ones) : 0)
}

function scaleOf(scale: string | undefined, rules: AmountRules): number {
  if (!scale) return 1
  if (scale === '万') return 10_000
  return matches(rules.isThousand, scale) ? 1000 : 1_000_000
}

function positive(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value > 0
    ? value
    : undefined
}

function readBtc(
  groups: Readonly<Record<string, string>>,
  scale: number
): number | undefined {
  const isInSats = groups.btc === undefined
  const number = readNumber(groups.number ?? '', !isInSats)
  if (number === undefined) return undefined
  const letter = groups.sats?.[0]
  const satsScale = letter === 'm' ? 1_000_000 : letter === 'k' ? 1000 : 1
  const sats = number * scale * (isInSats ? satsScale : SATS_IN_BTC)
  if (isInSats && !Number.isInteger(sats)) return undefined
  return positive(Math.round(sats) / SATS_IN_BTC)
}

function readMoney(
  match: RegExpExecArray,
  text: string,
  rules: AmountRules
): Money | 'other' | undefined {
  const {groups = {}} = match
  const before = text.slice(0, match.index)
  const after = text.slice(match.index + match[0].length)
  const scale = groups.scale ?? groups.thousandBefore
  const isOwn = groups.own !== undefined || groups.ownBefore !== undefined
  const isBtc = groups.btc !== undefined || groups.sats !== undefined
  const isOther = groups.other !== undefined || groups.otherBefore !== undefined

  if (isOther && !isOwn && !isBtc) return 'other'
  if (!isOwn && !isBtc) {
    const isPrice = groups.dash && (readNumber(groups.number ?? '') ?? 0) >= 100
    const isBare = isPrice || (scale && matches(rules.afterBareAmount, after))
    if (!isBare || !rules.allowsBareThousand) return undefined
  }
  // "At 18 500 CZK" is a time and an amount.
  const isTimeBefore =
    /^(?:1?\d|2[0-4]) (?!000)\d{3}$/.test(groups.number ?? '') &&
    matches(rules.atBefore, before)
  const isUncertain =
    isTimeBefore ||
    groups.sign !== undefined ||
    isOther ||
    matches(rules.numberBefore, before) ||
    matches(rules.numberAfter, after) ||
    matches(rules.perBtc, after)
  const unit = isBtc ? 'btc' : 'fiat'
  if (isUncertain) return {unit, value: undefined}

  const number = groups.han
    ? readHanNumber(groups.han)
    : readNumber(groups.number ?? '')
  if (isBtc) {
    return {unit, value: readBtc(groups, scaleOf(scale, rules))}
  }
  const code = groups.own ?? groups.ownBefore ?? ''
  if (CODES_THAT_ARE_WORDS.test(code) && (number ?? 0) < 100) return undefined
  const value =
    number === undefined ? undefined : number * scaleOf(scale, rules)
  // Undoes the rounding error of "1.1k".
  return {
    unit,
    value:
      value === undefined ? value : positive(Math.round(value * 100) / 100),
  }
}

/** Undefined when a percentage or a word about the price is not understood. */
function readPremium(
  sentence: Sentence,
  rules: AmountRules
): {readonly premium?: number} | undefined {
  const [premium, ...others] = findAll(rules.premium, sentence.rest)
  if (!premium) {
    const saysPrice =
      sentence.rest.includes('%') || matches(rules.price, sentence.rest)
    return saysPrice ? undefined : {}
  }
  takeMatch(sentence, premium)
  if (others.length > 0 || sentence.rest.includes('%')) return undefined
  const {sign, value, valueAfter} = premium.groups ?? {}
  const percent = Number((value ?? valueAfter ?? '').replace(',', '.'))
  if (percent >= 100) return undefined
  return {premium: sign === '-' && percent > 0 ? -percent : percent}
}

/** Takes all money out of the sentence and returns the amount, if it is one. */
export function takeAmount(
  sentence: Sentence,
  currency: string,
  languages: readonly Language[],
  codes: string
): PlanAmount | undefined {
  if (!/\d|[千万]/.test(sentence.rest)) return undefined
  const rules = getAmountRules(currency, languages, codes)
  const text = sentence.rest
  const found: Money[] = []
  findAll(rules.money, text).forEach((match) => {
    const money = readMoney(match, text, rules)
    if (!money) return
    takeMatch(sentence, match)
    if (money === 'other') sentence.isPartlyUsed = true
    else found.push(money)
  })

  const [money] = found
  if (!money) return undefined
  const {unit, value} = money
  const isOneAmount = found.every(
    (other) => other.unit === unit && other.value === value
  )
  const premium = value === undefined ? undefined : readPremium(sentence, rules)
  if (value !== undefined && isOneAmount && premium)
    return {unit, value, ...premium}
  sentence.isPartlyUsed = true
  return undefined
}
