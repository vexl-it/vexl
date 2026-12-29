import {currencies} from '../../../utils/localization/currency'
import {fold, foldPattern} from './fold'
import {escapeRegex} from './regex'

const CROWNS =
  'kr|kron~|koron~|korun~|kruunu~|крон~|crowns?|couronnes?|coronas?|corone|coroas?|coroana|کرون~|کورون~|コルナ|クローナ|クローネ|克朗|taji'
const DOLLARS =
  'dollar~|dolar~|dolár~|dólar~|доллар~|долар~|دولار~|دلار~|ドル|美元|美金|bucks?|dola'
const PESOS = 'pesos?|ペソ|比索'
const SHILLINGS = 'shilling~|shilingi|シリング|先令'

/**
 * What people call the currencies, in all app languages. Same notation as the
 * language packs, and native speakers should check it as well. Codes and symbols
 * are added for all currencies.
 */
const CURRENCY_WORDS: Readonly<Record<string, string>> = {
  AED: 'dhs?|dirham~|درهم~|ディルハム|迪拉姆',
  ARS: `ar\\$|mangos|${PESOS}`,
  BGN: 'lv|lev|leva|levů|lewa|lewów|лв|лев~|ليف|レフ|列弗',
  BRL: 'reais|reales|レアル|雷亚尔',
  CHF: 'fr|sfr|frank~|franc~|frang~|franken|франк~|فرنك|فرانک|フラン|瑞士法郎|法郎',
  CNY: 'rmb|yuan~|juan~|kuai|юан~|يوان|元|块|塊|人民币|人民元',
  CZK: `kc|kac~|(?:(?:tsjechische|tschechische|tjeckiska|tsjekkiske|czech|česk~|czesk~|чеськ~|чешк~) )?(?:${CROWNS})|捷克克朗|チェココルナ|krona ceko`,
  DKK: `(?:(?:dansk~|dänisch~|danish|deense|dánsk~|duńsk~) )?(?:${CROWNS})|丹麦克朗`,
  EUR: 'eur[au]?|euro(?!p)~|evro~|євро|евро|يورو|یورو|ユーロ|欧元|歐元',
  GBP: 'pounds?|quid|libras?(?: esterlinas)?|pfund|livres? sterling|sterlin~|funt~|фунт~|паунд~|جنيه|پوند|ポンド|英镑',
  HUF: 'ft|forint~|форинт~|فورنت|フォリント|福林',
  IDR: 'rupiah~|рупі~|ルピア|印尼盾',
  INR: 'rs|rupees?|rupie~|rupia~|rupi~|рупі~|рупи~|روبيه|روپیه|ルピー|卢比',
  IRR: 'rials?|ریال|リヤル',
  IRT: 'tomans?|تومان|تومن',
  JPY: 'yens?|jen(?:ů|ov|ów|iä|eja)|єн~|йен~|円|日元|ين|ین',
  KES: `bob|${SHILLINGS}`,
  MXN: `mx\\$|varos?|${PESOS}`,
  NGN: 'naira~|найр~|نايرا|ナイラ|奈拉',
  NOK: `(?:(?:norsk~|norweg~|norské|norw~) )?(?:${CROWNS})|挪威克朗`,
  PLN: 'zl|zlot~|zlt|złotów~|злот~|زلوتي|ズウォティ|兹罗提',
  RON: 'lei|leu~|leja~|леї|леи|лей|ليو|レイ|列伊',
  SEK: `spänn|(?:(?:svensk~|swedish|schwedisch~|švéds~|szwedzk~|zweedse) )?(?:${CROWNS})|瑞典克朗`,
  TRY: 'tl|lira~|lir~|لير~|لیر~|лір~|лир~|リラ|里拉',
  TZS: `tsh|${SHILLINGS}`,
  UAH: 'грн|гривн~|гривен~|hrn|hryvn~|hřiv~|hriv~|フリヴニャ|格里夫纳',
  USD: `us ?\\$|${DOLLARS}`,
}
/** Codes that are words as well. They need a number that is no hour. */
export const CODES_THAT_ARE_WORDS = /^(?:all|bob|cup|gel|mad|pen|ron|top|try)$/

const infoByCode: Readonly<
  Record<string, {readonly name: string; readonly symbol: string}>
> = currencies

/** "Canadian Dollar" is called a dollar, "Albanian Lek" a lek. */
function wordsFromName(name: string): string {
  const unit = fold(name).split(' ').at(-1) ?? ''
  if (unit === 'dollar') return DOLLARS
  if (unit === 'peso') return PESOS
  return `${escapeRegex(unit)}~`
}

/** The code and the symbol, the only things written in front of a number. */
export function currencySignPattern(code: string): string {
  const symbol = escapeRegex(fold(infoByCode[code]?.symbol ?? ''))
  return symbol ? `${fold(code)}|${symbol}` : fold(code)
}

export function currencyPattern(code: string): string {
  const words =
    CURRENCY_WORDS[code] ?? wordsFromName(infoByCode[code]?.name ?? code)
  return `${currencySignPattern(code)}|${foldPattern(words)}`
}

const COMMON_SIGNS = [
  '[$€£¥₴₺₹₽₩₦฿₫₪₱]',
  ...Object.keys(CURRENCY_WORDS)
    .map(fold)
    .filter((code) => !CODES_THAT_ARE_WORDS.test(code)),
].join('|')

/** Money we recognise only to know that it is not in the wanted currency. */
export const OTHER_CURRENCY_SIGNS = COMMON_SIGNS
export const OTHER_CURRENCIES = [
  COMMON_SIGNS,
  ...Object.values(CURRENCY_WORDS).map(foldPattern),
].join('|')
