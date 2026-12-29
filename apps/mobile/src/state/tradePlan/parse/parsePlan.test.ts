import {Struct} from 'effect'
import {parsePlan, type ParsedPlan, type PlanContext} from './index'

// A Monday morning, so 04 to 10 are the days of this week.
const now = new Date(2027, 0, 4, 10, 20).getTime()
const NOTHING = {unsure: false}
const places = [
  {id: 'letna', names: ['Letná', 'レトナー', '莱特纳', 'ليتنا', 'Летна']},
  {id: 'letka', names: ['Cafe Letka', 'Letka']},
  {id: 'muzeum', names: ['Muzeum']},
  {id: 'mustek', names: ['Můstek']},
  {id: 'square', names: ['Karlovo náměstí']},
]

const defaultContext = {now, currency: 'CZK', places}

function parse(
  text: string,
  languages: readonly string[] = ['en'],
  context: Partial<PlanContext> = {}
): Omit<ParsedPlan, 'saysMore'> {
  return Struct.omit(
    parsePlan(text, {...defaultContext, languages, ...context}),
    'saysMore'
  )
}

function days(text: string, ...languages: readonly string[]): string {
  const {days: found = [], unsure} = parse(
    text,
    languages.length > 0 ? languages : ['en']
  )
  const numbers = found.map((day) => day.replace('2027-01-', '')).join(' ')
  return `${numbers}${unsure ? '?' : ''}`
}

function time(text: string, ...languages: readonly string[]): string {
  const {time: found} = parse(text, languages.length > 0 ? languages : ['en'])
  return found ? `${found.from / 60}-${found.to / 60}` : ''
}

describe('days and times', () => {
  it.each([
    ['tomorrow 18:00, Cafe Letka', '05', '18-18'],
    ['Tue or Fri after 5pm', '05 08', '17-22'],
    ['weekend morning', '09 10', '8-12'],
    ['Mon-Wed 17:30-19:00', '04 05 06', '17.5-19'],
    ['tonight at Můstek', '04', '18-21'],
    ['any day but not wed and fri, between 6 and 8', '04 05 07 09 10', '18-20'],
    [
      '6-8pm any day in this week except thursday',
      '04 05 06 08 09 10',
      '18-20',
    ],
    ['tomorrow after 23:00', '05', '23-24'],
    ['tuesday, the day after tomorrow or friday at 6pm', '05 06 08', '18-18'],
    ['weekend, saturday or sunday at 11', '09 10', '11-11'],
    ['tomorrow,6pm', '05', '18-18'],
    ['tomorrow 5pm,6pm', '05?', ''],
  ])('%s', (text, expectedDays, expectedTime) => {
    expect([days(text), time(text)]).toEqual([expectedDays, expectedTime])
  })

  it.each([
    ['next Tuesday at 6pm', ['en'], '12'],
    ['next Tuesday or Friday at 6pm', ['en'], '12 15'],
    ['Tuesday next week at 6pm', ['en'], '12'],
    ['příští úterý v 18', ['cs'], '12'],
    ['v úterý příští týden v 18', ['cs'], '12'],
    ['budúci utorok o 18', ['sk'], '12'],
    ['nächsten Dienstag um 18 Uhr', ['de'], '12'],
    ['w przyszły wtorek o 18', ['pl'], '12'],
    ['el martes de la semana que viene a las 18', ['es'], '12'],
    ['来週の火曜の18時', ['ja'], '12'],
    ['下周二18点', ['zh'], '12'],
    ['next Tue-Thu at 6pm', ['en'], '?'],
    ['další úterý v 18', ['cs'], '?'],
    ['el próximo martes a las 18', ['es'], '?'],
    ['mardi prochain à 18h', ['fr'], '?'],
    ['martedì prossimo alle 18', ['it'], '?'],
    ['volgende dinsdag om 18u', ['nl'], '?'],
    ['سه شنبه آینده ساعت 18', ['fa'], '?'],
    ['次の火曜の18時', ['ja'], '?'],
    ['下下周二18点', ['zh'], '?'],
    ['大后天18点', ['zh'], '?'],
  ])('knows which week is meant: %s', (text, languages, expected) => {
    expect(days(text, ...languages)).toBe(expected)
  })

  it.each([
    ['Jan 5 at 6pm', ['en'], '05'],
    ['5th of January at 6pm', ['en'], '05'],
    ['Tuesday January 5 at 6pm', ['en'], '05'],
    ['5. ledna v 18', ['cs'], '05'],
    ['5.1. v 18:00', ['cs'], '05'],
    ['út 12.1. v 18:00', ['cs'], '12'],
    ['12.1.2027 um 18 Uhr', ['de'], '12'],
    ['le 5 janvier à 18h', ['fr'], '05'],
    ['5 de enero a las 18', ['es'], '05'],
    ['1月5日18時', ['ja'], '05'],
    ['Is January 5 fine with you or not really sure yet', ['cs', 'en'], ''],
    ['4.1', ['cs'], ''],
    ['út 5.1 v 18', ['cs'], '?'],
    ['5/1 at 6pm', ['en'], '?'],
    ['5/1 v 18', ['cs'], '?'],
    ['Wednesday January 5 at 6pm', ['en'], '?'],
    ['3.1. v 18', ['cs'], '?'],
    ['31.2. v 18', ['cs'], '?'],
    ['5.-7.1. v 18', ['cs'], '?'],
    ['January 5-7 at 6pm', ['en'], '?'],
    ['15-17 January at 6pm', ['en'], '?'],
    ['po 5.1. v 18', ['cs'], '?'],
    ['on the 5th at 6pm', ['en'], '?'],
    ['in two weeks', ['en'], '?'],
    ['3 days from now', ['en'], '?'],
    ['za týden v 18', ['cs'], '?'],
    ['za 3 dny v 18', ['cs'], '?'],
    ['in drei Tagen um 18 Uhr', ['de'], '?'],
    ['dans 3 jours à 18h', ['fr'], '?'],
    ['3日後の18時', ['ja'], '?'],
    ['3天后18点', ['zh'], '?'],
    ['po víkendu v 18', ['cs'], '?'],
    ['next weekend at 6pm', ['en'], '?'],
    ['every Tuesday at 6pm', ['en'], ''],
    ['jeden Dienstag um 18 Uhr', ['de'], '?'],
    ['pondělí 11.1. nebo út 12.1. v 18', ['cs'], '11 12'],
    ['v lednu v 18', ['cs'], '?'],
    ['what about the 12th?', ['en'], '?'],
    ['le 12 à 18h', ['fr'], '?'],
    ['el jueves 7 a las 18', ['es'], '?'],
    ['in two hours', ['en'], '?'],
    ['dans une heure', ['fr'], '?'],
    ['Do um 17 Uhr', ['de'], '?'],
    ['Friday or later at 6pm', ['en'], '?'],
    ['any day except tomorrow at 6pm', ['en'], '?'],
    ['۵ ژانویه ساعت ۱۸', ['fa'], '05'],
    ['۱۵ دی ساعت ۱۸', ['fa'], '?'],
    ['before Friday at 6pm', ['en'], '?'],
    ['do pátku v 18', ['cs'], '?'],
    ['today I work, Friday at 6pm', ['en'], '?'],
    ['Tuesday at 5 or Friday at 7', ['en'], '?'],
  ])('reads dates or asks: %s', (text, languages, expected) => {
    expect(days(text, ...languages)).toBe(expected)
  })

  it.each([
    ['tomorrow at 6 or 7', ['en']],
    ['tomorrow at 6 and 8', ['en']],
    ['zítra v 6 nebo v 7', ['cs']],
    ['morgen um 18 oder 19 Uhr', ['de']],
    ['明日の18時か19時', ['ja']],
  ])('never makes a range of two times: %s', (text, languages) => {
    expect(parse(text, languages)).toEqual({days: ['2027-01-05'], unsure: true})
  })

  it.each([
    ['tomorrow at six thirty', ['en'], '18.5-18.5'],
    ['tomorrow quarter to seven', ['en'], '18.75-18.75'],
    ['zítra ve čtvrt na šest', ['cs'], '17.25-17.25'],
    ['zítra ve dvě hodiny', ['cs'], '14-14'],
    ['ich habe morgen um 18 Uhr Zeit', ['de'], '18-18'],
    ['ساعت نه شب فردا', ['fa'], '21-21'],
    ['tomorrow from 8pm till midnight', ['en'], ''],
    ['zítra tak 2 hodiny', ['cs'], ''],
    ['zítra dopoledne nebo večer', ['cs'], ''],
    ['before 7am tomorrow', ['en'], ''],
  ])('knows the hour or asks: %s', (text, languages, expected) => {
    const {time: found, unsure} = parse(text, languages)
    expect(found ? `${found.from / 60}-${found.to / 60}` : '').toBe(expected)
    expect(unsure).toBe(expected === '')
  })

  it('knows a time in a sentence without any day', () => {
    expect(time('Can we do 5pm instead?')).toBe('17-17')
    expect(time('5pm is better for me')).toBe('17-17')
  })

  it('knows what is already over', () => {
    expect(days('today at 9:00')).toBe('?')
    expect(days('today at 6pm')).toBe('04')
  })

  it('is not confused by parts of the day that look like tomorrow', () => {
    expect(days('Dienstag Morgen um 9 Uhr', 'de')).toBe('05')
    expect(time('Freitagmorgen um 8 Uhr', 'de')).toBe('8-8')
  })
})

describe('refusals and small talk', () => {
  it.each([
    ['明日18時は無理', ['ja']],
    ['na Letku nechci', ['cs']],
    ['10 000 Kč nechci', ['de', 'cs']],
    ['včera jsem poslal 5000 Kč', ['en', 'cs']],
    ['Hi, I would like to buy some bitcoin for cash.', ['en']],
    ['Hey. Sure, how much do you need and when can you meet?', ['en']],
    ['ok sounds good', ['en']],
    ['I have 2 kids', ['en']],
    ['thanks!', ['en']],
    ['út nebo pá po 17h by šlo?', ['en']],
    ['', ['en']],
  ])('%s', (text, languages) => {
    expect(parse(text, languages)).toEqual(NOTHING)
  })

  it('does not take a word of another language for a refusal', () => {
    expect(days('no v pátek v 18', 'cs', 'en')).toBe('08')
    expect(days('tomorrow evening at 6', 'en', 'ja')).toBe('05')
  })
})

describe('languages', () => {
  it('understands the other languages of the offer', () => {
    expect(parse('übermorgen um 18 uhr', ['cs', 'de'])).toEqual({
      days: ['2027-01-06'],
      time: {from: 1080, to: 1080},
      unsure: false,
    })
  })

  it('tries only the given languages and skips unknown ones', () => {
    expect(parse('tomorrow at 18:00', ['cs']).days).toBeUndefined()
    expect(days('tomorrow at 18:00', 'xx', 'en')).toBe('05')
    expect(parse('tomorrow at 18:00', [])).toEqual(NOTHING)
  })
})

describe('places', () => {
  it.each([
    ['tomorrow at 6 at Muzeum', ['en'], 'muzeum'],
    ['Letná', ['cs'], 'letna'],
    ['zítra v 18 na Letné', ['cs'], 'letna'],
    ['zítra v 18 pod Letnou', ['cs'], 'letna'],
    ['zítra v 18 v Letce', ['cs'], 'letka'],
    ['zítra v 18 na Můstku', ['cs'], 'mustek'],
    ['zítra v 18 na Karlově náměstí', ['cs'], 'square'],
    ['明日の18時にLetnáで', ['ja'], 'letna'],
    ['明日の18時にレトナーで', ['ja'], 'letna'],
    ['明天18点在莱特纳见', ['zh'], 'letna'],
    ['zítra v 18 na Letné nebo na Můstku', ['cs'], undefined],
    ['v letní zahrádce zítra v 18', ['cs'], undefined],
    ['tomorrow at 18 near the museum', ['en'], undefined],
    ['Muzeum is so far away from the place where I live', ['en'], undefined],
  ])('%s', (text, languages, expected) => {
    expect(parse(text, languages).placeId).toBe(expected)
  })
})

describe('amounts', () => {
  const amount = (
    text: string,
    currency = 'CZK',
    languages = ['en', 'cs', 'de']
  ): string => {
    const found = parse(text, languages, {currency}).amount
    if (!found) return ''
    const premium = found.premium === undefined ? '' : ` ${found.premium}%`
    return `${found.value} ${found.unit}${premium}`
  }

  it.each([
    ['5000 czk', '5000 fiat'],
    ['8 000 Kč tomorrow at 18:00', '8000 fiat'],
    ['10.000 Kč', '10000 fiat'],
    ['5.000,00 CZK', '5000 fiat'],
    ['1,5 tis. korun', '1500 fiat'],
    ['Kč 5000', '5000 fiat'],
    ['5 000,- Kč', '5000 fiat'],
    ['5000,-', '5000 fiat'],
    ['zítra v 18:00 10 000 Kč', '10000 fiat'],
    ['tomorrow at 6pm,5000 CZK', '5000 fiat'],
    ['tomorrow at 18:00,5000 CZK', '5000 fiat'],
    ['5k on lightning', '5000 fiat'],
    ['200k sats', '0.002 btc'],
    ['200ksats', '0.002 btc'],
    ['2m sats', '0.02 btc'],
    ['200 000 sats', '0.002 btc'],
    ['0.002 btc', '0.002 btc'],
    ['٠٫٠٠٢ BTC', '0.002 btc'],
    ['0,5 BTC +2 %', '0.5 btc 2%'],
    ['5000 CZK -2,5 %', '5000 fiat -2.5%'],
    ['5000 CZK market +2%', '5000 fiat 2%'],
  ])('%s', (text, expected) => {
    expect(amount(text)).toBe(expected)
  })

  it.each([
    ['１００００コルナで−５％', 'ja', '10000 fiat -5%'],
    ['1万コルナ', 'ja', '10000 fiat'],
    ['一万克朗', 'zh', '10000 fiat'],
    ['明天，18点，5000克朗', 'zh', '5000 fiat'],
  ])('%s', (text, language, expected) => {
    expect(amount(text, 'CZK', [language])).toBe(expected)
  })

  it.each([
    ['€500', 'EUR', '500 fiat'],
    ['500 eur', 'EUR', '500 fiat'],
    ['$1,000', 'USD', '1000 fiat'],
    ['200 dollars', 'CAD', '200 fiat'],
    ['500 zł', 'PLN', '500 fiat'],
    ['20 000 Ft', 'HUF', '20000 fiat'],
    ['Rp 500.000', 'IDR', '500000 fiat'],
    ['R$ 500', 'BRL', '500 fiat'],
    ['500 лв', 'BGN', '500 fiat'],
    ['50 £', 'GBP', '50 fiat'],
    ['5000 円', 'JPY', '5000 fiat'],
  ])('%s with an offer in %s', (text, currency, expected) => {
    expect(amount(text, currency)).toBe(expected)
  })

  it.each([
    '5000',
    '0 CZK',
    '-5000 CZK',
    '5.000.00 CZK',
    '50 00 czk',
    '500 eur',
    '$5k',
    'eur 5k',
    '5-10k',
    '5000-10000 CZK',
    '5000 or 10000 CZK',
    '5000 CZK or 6000 CZK',
    '5000 CZK, 5% above',
    '5000 CZK 3-5%',
    '5000 CZK +5',
    '5000 CZK for 0.002 BTC',
    'zítra v 18 500 Kč',
    'tomorrow at 18,5000 CZK',
    'send ,5 BTC',
    '5000 CZK at market price',
    '2 400 000 CZK per BTC',
    'it did march 10k steps with me',
  ])('leaves out what is not certain: %s', (text) => {
    expect(amount(text)).toBe('')
  })

  it('does not take a bare thousand in Iran for rials', () => {
    expect(amount('۵۰۰ هزار', 'IRR', ['fa'])).toBe('')
    expect(amount('۵۰۰ هزار تومان', 'IRR', ['fa'])).toBe('')
    expect(amount('۵۰۰ هزار ریال', 'IRR', ['fa'])).toBe('500000 fiat')
  })

  it('never reads money as a time', () => {
    expect(parse('tomorrow evening, 20 eur').time).toEqual({
      from: 1080,
      to: 1260,
    })
  })
})

it.each([
  ['tomorrow 5pm, Letka, 5000 Kč', 'en', undefined],
  ['zítra v 17, 5000 Kč', 'cs', undefined],
  ['tomorrow 5pm. Bring ID', 'en', true],
  ['zítra v 17, vezmi drobné', 'cs', true],
  ['明天下午5点，请带零钱', 'zh', true],
  ['30.12. 17:00, 5000 Kč +2%', 'cs', undefined],
  ['tomorrow 5pm, 5000', 'en', true],
  ['tomorrow 5pm, 777 123 456', 'en', true],
  ['tomorrow 5pm, 4000-6000 Kč', 'en', true],
  ['tomorrow 5pm, 200 EUR', 'en', true],
  ['tomorrow 5pm, 5000 Kč (200 EUR)', 'en', true],
  ['tomorrow 5pm, Letka/Karlovo náměstí', 'en', true],
])('knows whether "%s" says more than a plan', (text, language, saysMore) => {
  const plan = parsePlan(text, {...defaultContext, languages: [language]})
  expect(plan.saysMore).toBe(saysMore)
})
