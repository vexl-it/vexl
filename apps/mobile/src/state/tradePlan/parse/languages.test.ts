import {Struct} from 'effect'
import {parsePlan, type ParsedPlan} from './index'

// A Monday morning.
const now = new Date(2027, 0, 4, 10, 20).getTime()
const DAY_AFTER_TOMORROW = '2027-01-06'
const NOTHING = {unsure: false}

function parse(language: string, text: string): Omit<ParsedPlan, 'saysMore'> {
  return Struct.omit(
    parsePlan(text, {
      now,
      languages: [language, 'en'],
      currency: 'CZK',
      places: [{id: 'letna', names: ['Letná']}],
    }),
    'saysMore'
  )
}

interface Sentences {
  readonly dayAfterTomorrow: string
  readonly exact18: string
  /** Every one of them says 17:00 to 19:00. */
  readonly range17To19: string
  /** Every one of them says 5000 crowns. */
  readonly amount5000: string
  readonly refusal: string
  readonly smallTalk: string
}

const LANGUAGES: Readonly<Record<string, Sentences>> = {
  bg: {
    dayAfterTomorrow: 'вдругиден в 18:00',
    exact18: 'утре в 18:00',
    range17To19: 'утре между 17 и 19',
    amount5000: 'имам 5000 крони',
    refusal: 'утре в 18 е невъзможно',
    smallTalk: 'а как да съм сигурен че парите не са фалшиви',
  },
  cs: {
    dayAfterTomorrow: 'pozítří v 18:00',
    exact18: 'zítra v 6 večer',
    range17To19: 'zítra od 17 do 19',
    amount5000: 'vezmu 5 tis v hotovosti',
    refusal: 'zítra v 18 je to nemožné',
    smallTalk: 'jj v pohodě, díky moc za info',
  },
  de: {
    dayAfterTomorrow: 'übermorgen um 18 uhr',
    exact18: 'morgen um 18 Uhr',
    range17To19: 'morgen zwischen 17 und 19 Uhr',
    amount5000: 'hätte 5.000 Kronen',
    refusal: 'morgen um 18 uhr geht leider nicht',
    smallTalk: 'alles klar, danke dir!',
  },
  en: {
    dayAfterTomorrow: 'the day after tomorrow at 6pm',
    exact18: 'tomorrow at 6',
    range17To19: 'tomorrow 5-7pm',
    amount5000: "I'll bring 5k cash",
    refusal: 'tomorrow at 18 is impossible',
    smallTalk: 'got 3 kids and a dog so im always tired',
  },
  es: {
    dayAfterTomorrow: 'pasado mañana a las 18',
    exact18: 'mañana a las 6 de la tarde',
    range17To19: 'mañana entre las 17 y las 19',
    amount5000: 'tengo 5 mil coronas',
    refusal: 'mañana a las 18 no puedo',
    smallTalk: 'vale genial, muchas gracias!',
  },
  fa: {
    dayAfterTomorrow: 'پس‌فردا ساعت ۶ عصر',
    exact18: 'فردا ساعت ۶ عصر',
    range17To19: 'فردا بین ۵ تا ۷ عصر',
    amount5000: '۵ هزار کرون دارم',
    refusal: 'فردا ساعت ۶ نمی‌تونم',
    smallTalk: 'باشه مرسی دمت گرم',
  },
  fr: {
    dayAfterTomorrow: 'après-demain à 18h',
    exact18: 'demain à 18h',
    range17To19: 'demain entre 17h et 19h',
    amount5000: 'j’ai 5 000 couronnes',
    refusal: 'demain à 18h impossible',
    smallTalk: 'ok nickel merci bcp',
  },
  it: {
    dayAfterTomorrow: 'dopodomani alle 18',
    exact18: 'domani alle 18',
    range17To19: 'domani dalle 17 alle 19',
    amount5000: 'porto 5 mila corone',
    refusal: 'domani alle 18 non posso',
    smallTalk: 'ok perfetto grazie mille',
  },
  ja: {
    dayAfterTomorrow: 'あさっての18時',
    exact18: '明日の18時',
    range17To19: '明日の17時から19時',
    amount5000: '5千コルナあります',
    refusal: '明日18時は無理',
    smallTalk: '了解です、ありがとうございます!',
  },
  nl: {
    dayAfterTomorrow: 'overmorgen om 18 uur',
    exact18: 'morgen om 18u',
    range17To19: 'morgen tussen 17 en 19u',
    amount5000: 'ik heb 5000 kronen',
    refusal: 'morgen om 18u kan ik niet',
    smallTalk: 'top, dankjewel!',
  },
  pl: {
    dayAfterTomorrow: 'pojutrze o 18',
    exact18: 'jutro o 18',
    range17To19: 'jutro między 17 a 19',
    amount5000: 'mam 5 tys koron',
    refusal: 'jutro o 18 nie dam rady',
    smallTalk: 'spoko, dzięki wielkie',
  },
  pt: {
    dayAfterTomorrow: 'depois de amanhã às 18h',
    exact18: 'amanhã às 18h',
    range17To19: 'amanhã das 17h às 19h',
    amount5000: 'levo 5 mil coroas em dinheiro',
    refusal: 'amanhã às 18h não dá',
    smallTalk: 'ta bom, mt obrigado!',
  },
  sk: {
    dayAfterTomorrow: 'pozajtra o 18',
    exact18: 'zajtra o 18:00',
    range17To19: 'zajtra od 17 do 19',
    amount5000: 'donesiem 5 tisíc korún',
    refusal: 'zajtra o 18 nemôžem',
    smallTalk: 'ok super, ďakujem pekne',
  },
  sw: {
    dayAfterTomorrow: 'keshokutwa saa kumi na mbili jioni',
    exact18: 'kesho saa kumi na mbili jioni',
    range17To19: 'kesho kuanzia 17:00 hadi 19:00',
    amount5000: 'nina elfu 5 czk',
    refusal: 'kesho saa kumi na mbili jioni siwezi',
    smallTalk: 'sawa kabisa, asante sana',
  },
  zh: {
    dayAfterTomorrow: '后天晚上6点',
    exact18: '明天晚上六点',
    range17To19: '明天下午5点到7点',
    amount5000: '我带5千克朗现金',
    refusal: '明天18点不行',
    smallTalk: '好的好的 谢谢啦',
  },
}

describe.each(Object.entries(LANGUAGES))('%s', (language, sentences) => {
  it('knows the day after tomorrow', () => {
    expect(parse(language, sentences.dayAfterTomorrow)).toEqual({
      days: [DAY_AFTER_TOMORROW],
      time: {from: 18 * 60, to: 18 * 60},
      unsure: false,
    })
  })

  it('knows an exact time', () => {
    expect(parse(language, sentences.exact18)).toEqual({
      days: ['2027-01-05'],
      time: {from: 18 * 60, to: 18 * 60},
      unsure: false,
    })
  })

  it('knows a range', () => {
    expect(parse(language, sentences.range17To19)).toEqual({
      days: ['2027-01-05'],
      time: {from: 17 * 60, to: 19 * 60},
      unsure: false,
    })
  })

  it('knows an amount', () => {
    expect(parse(language, sentences.amount5000)).toEqual({
      amount: {unit: 'fiat', value: 5000},
      unsure: false,
    })
  })

  it('takes a refusal and small talk as plain chat', () => {
    expect(parse(language, sentences.refusal)).toEqual(NOTHING)
    expect(parse(language, sentences.smallTalk)).toEqual(NOTHING)
  })
})
