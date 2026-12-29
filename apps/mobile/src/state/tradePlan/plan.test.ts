import {
  ChatMessage,
  generateChatMessageId,
} from '@vexl-next/domain/src/general/messaging'
import {TradeChecklistUpdate} from '@vexl-next/domain/src/general/tradeChecklist'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {Array, Schema} from 'effect'
import {DateTime} from 'luxon'
import {type ChatMessageWithState} from '../chat/domain'
import {
  composeReply,
  isReplyEmpty,
  keepAgreedUpdate,
  offeredToMe,
  replyToUpdate,
  type Draft,
  type DraftPlace,
} from './draft'
import {foldTradePlan, withoutPastMeeting, type TradePlan} from './plan'
import {
  dayOf,
  exactTimeOf,
  exactTimeOn,
  momentOf,
  restOfWeek,
  timesToPick,
  toOptions,
} from './times'

const ms = Schema.decodeSync(UnixMilliseconds)
// Thursday
const now = DateTime.local(2027, 1, 7, 10, 10).toMillis()
const friday = '2027-01-08'
const saturday = '2027-01-09'
const evening = {from: 18 * 60, to: 20 * 60}
const at = (hour: number): {from: number; to: number} => ({
  from: hour * 60,
  to: hour * 60,
})

const update = (value: unknown): TradeChecklistUpdate =>
  Schema.decodeUnknownSync(TradeChecklistUpdate)(value)

const dateAndTime = (value: object): TradeChecklistUpdate =>
  update({dateAndTime: {timestamp: 1, ...value}})

let time = 0
const message = (
  state: 'sent' | 'received',
  tradeChecklistUpdate: TradeChecklistUpdate
): ChatMessageWithState => ({
  state,
  message: Schema.decodeUnknownSync(ChatMessage)({
    uuid: generateChatMessageId(),
    text: 'Checklist updated',
    messageType: 'TRADE_CHECKLIST_UPDATE',
    time: ms(++time),
    senderPublicKey: 'key',
    myVersion: '26.9.0',
    tradeChecklistUpdate,
  }),
})

type Step = readonly ['me' | 'them', TradeChecklistUpdate]
/** The same conversation as each of the two phones sees it. */
const bothPhones = (
  steps: readonly Step[]
): {me: TradePlan; them: TradePlan} => {
  const planOf = (viewer: 'me' | 'them'): TradePlan =>
    foldTradePlan(
      Array.map(steps, ([by, one]) =>
        message(by === viewer ? 'sent' : 'received', one)
      )
    ).plan
  return {me: planOf('me'), them: planOf('them')}
}

const place = (
  latitude: number,
  longitude: number,
  more: {note?: string; area?: {name: string; radius: number}} = {}
): DraftPlace => {
  const location = update({
    location: {
      timestamp: 1,
      data: {
        placeId: 'place',
        address: 'Letná, Praha',
        latitude,
        longitude,
        viewport: {
          northeast: {latitude, longitude},
          southwest: {latitude, longitude},
        },
        ...more,
      },
    },
  }).location
  if (!location) throw new Error('No location')
  return location.data
}
const letna = place(50.1, 14.42)
const aroundLetna = place(50.1, 14.42, {area: {name: 'Letná', radius: 0.02}})
const nearLetna = place(50.101, 14.43)
const brno = place(49.19, 16.6)

const amount = update({
  amount: {
    timestamp: 1,
    tradePriceType: 'live',
    btcPrice: 2_000_000,
    btcAmount: 0.005,
    fiatAmount: 10_000,
    feeAmount: 0,
    currency: 'CZK',
  },
}).amount

const answer = (
  plan: TradePlan,
  draft: Draft,
  takesOffered = true,
  standing = offeredToMe(plan, now)
): TradeChecklistUpdate => {
  const offered = offeredToMe(plan, now)
  return replyToUpdate(
    composeReply({draft, now, offered, plan, standing, takesOffered}),
    standing,
    ms(now)
  )
}
const suggest = (draft: Draft): TradeChecklistUpdate =>
  answer({when: {}, where: {}, amount: {}}, draft)

describe('trade plan', () => {
  test('a pick from the suggested times and area is agreed on both phones', () => {
    const suggestion = suggest({
      days: [friday, saturday],
      time: evening,
      where: aroundLetna,
      amount,
    })
    const {them} = bothPhones([['me', suggestion]])
    expect(them.when.open?.by).toBe('them')

    const reply = answer(them, {
      days: [saturday],
      time: at(19),
      where: nearLetna,
    })
    const plans = bothPhones([
      ['me', suggestion],
      ['them', reply],
    ])
    for (const plan of [plans.me, plans.them]) {
      expect(plan.when).toEqual({agreed: momentOf(saturday, 19 * 60)})
      expect(plan.where.agreed?.data).toEqual(nearLetna)
      expect(plan.where.open).toBeUndefined()
      expect(plan.amount.agreed?.fiatAmount).toBe(10_000)
      expect(plan.amount.open).toBeUndefined()
    }
  })

  test('a place outside of the suggested area is a new suggestion', () => {
    const suggestion = suggest({where: aroundLetna})
    const reply = answer(bothPhones([['me', suggestion]]).them, {where: brno})
    const {me} = bothPhones([
      ['me', suggestion],
      ['them', reply],
    ])
    expect(me.where.agreed).toBeUndefined()
    expect(me.where.open?.by).toBe('them')
  })

  test('a place an older app picks inside the area needs an answer', () => {
    const {me} = bothPhones([
      ['me', suggest({where: aroundLetna})],
      ['them', update({location: {timestamp: 2, data: nearLetna}})],
    ])
    expect(me.where.agreed).toBeUndefined()
    expect(me.where.open?.by).toBe('them')
  })

  test('the agreed time counts until a change is agreed or turned down', () => {
    const agreed: readonly Step[] = [
      ['me', suggest({days: [friday], time: at(18)})],
      [
        'them',
        update({
          dateAndTime: {
            timestamp: 2,
            picks: {dateTime: momentOf(friday, 18 * 60)},
          },
        }),
      ],
      ['them', suggest({days: [saturday], time: at(18)})],
    ]
    const changing = bothPhones(agreed)
    expect(changing.me.when.agreed).toBe(momentOf(friday, 18 * 60))
    expect(changing.me.when.open?.by).toBe('them')

    const kept = bothPhones([
      ...agreed,
      ['me', keepAgreedUpdate(changing.me, ms(now))],
    ])
    expect(kept.me.when).toEqual({agreed: momentOf(friday, 18 * 60)})
    expect(kept.them.when).toEqual(kept.me.when)
  })

  test('an area around the agreed place does not replace it', () => {
    const steps: readonly Step[] = [
      ['me', suggest({where: aroundLetna})],
      [
        'them',
        answer(bothPhones([['me', suggest({where: aroundLetna})]]).them, {
          where: letna,
        }),
      ],
    ]
    const {me} = bothPhones(steps)
    expect(answer(me, {where: aroundLetna})).toEqual({})

    const after = bothPhones([...steps, ['me', suggest({where: aroundLetna})]])
    expect(after.me.where.agreed?.data).toEqual(letna)
    expect(after.them.where.agreed?.data).toEqual(letna)
  })

  test('a pick nobody suggested is ignored', () => {
    const {me} = bothPhones([
      ['me', suggest({days: [friday], time: at(18)})],
      [
        'them',
        update({
          dateAndTime: {
            timestamp: 2,
            picks: {dateTime: momentOf(saturday, 18 * 60)},
          },
        }),
      ],
    ])
    expect(me.when.agreed).toBeUndefined()
    expect(me.when.open?.by).toBe('me')
  })

  test('an exact time from an older app is agreed only as it is', () => {
    const quarterTo7 = momentOf(friday, 18 * 60 + 45)
    const suggestion = dateAndTime({
      suggestions: [
        {
          date: momentOf(friday, 0),
          from: momentOf(friday, 18 * 60),
          to: quarterTo7,
        },
      ],
    })
    const pick = (dateTime: number): TradePlan =>
      bothPhones([
        ['them', suggestion],
        ['me', dateAndTime({picks: {dateTime}})],
      ]).me
    expect(pick(momentOf(friday, 18 * 60 + 15)).when.agreed).toBeUndefined()
    expect(pick(quarterTo7).when.agreed).toBe(quarterTo7)

    const early = answer(bothPhones([['them', suggestion]]).me, {
      days: [friday],
      time: {from: 18 * 60 + 15, to: 18 * 60 + 15},
    })
    expect(early.dateAndTime?.suggestions).toHaveLength(1)
  })

  test('times that cannot be shown are ignored', () => {
    const {me} = bothPhones([
      [
        'them',
        dateAndTime({
          suggestions: [
            {date: 0, from: 0, to: Number.MAX_SAFE_INTEGER},
            {
              date: Number.MAX_SAFE_INTEGER,
              from: Number.MAX_SAFE_INTEGER,
              to: Number.MAX_SAFE_INTEGER,
            },
          ],
        }),
      ],
      ['me', dateAndTime({picks: {dateTime: Number.MAX_SAFE_INTEGER}})],
    ])
    expect(me.when).toEqual({})
  })

  test('midnight that ends the offered day can be agreed', () => {
    const suggestion = suggest({
      days: [friday],
      time: {from: 20 * 60, to: 24 * 60},
    })
    const midnight = momentOf(saturday, 0)
    const {dateAndTime: reply} = answer(bothPhones([['me', suggestion]]).them, {
      days: [friday],
      time: exactTimeOn(friday, midnight),
    })
    expect(reply?.picks?.dateTime).toBe(midnight)
  })

  test('repeating the suggested area does not agree on a place', () => {
    const suggestion = suggest({where: aroundLetna})
    const {them} = bothPhones([['me', suggestion]])
    expect(answer(them, {where: aroundLetna})).toEqual({})

    const {me} = bothPhones([
      ['me', suggestion],
      ['them', suggestion],
    ])
    expect(me.where.agreed).toBeUndefined()
  })

  test('another place in the area cannot replace the agreed one alone', () => {
    const pick = (where: DraftPlace): TradeChecklistUpdate =>
      update({location: {timestamp: 2, data: where, pickedFromArea: true}})
    const {me, them} = bothPhones([
      ['me', suggest({where: aroundLetna})],
      ['them', pick(nearLetna)],
      ['them', suggest({where: letna})],
    ])
    expect(me.where.agreed?.data).toEqual(nearLetna)
    expect(me.where.open?.by).toBe('them')
    expect(them.where.open?.by).toBe('me')
  })

  test('the pin of an area accepted by an older app is an exact place', () => {
    const {me} = bothPhones([
      ['me', suggest({where: aroundLetna})],
      ['them', update({location: {timestamp: 2, data: letna}})],
    ])
    expect(me.where.agreed?.data.area).toBeUndefined()
  })

  test('taking what I turned down before is an answer, not a suggestion', () => {
    if (!amount) throw new Error('No amount')
    const more = {...amount, btcAmount: 0.01, fiatAmount: 20_000}
    const {me} = bothPhones([
      ['me', suggest({amount})],
      ['them', suggest({amount})],
      ['them', suggest({amount: more})],
      ['me', suggest({amount})],
    ])
    expect(me.amount.agreed?.fiatAmount).toBe(10_000)
    const reply = composeReply({
      draft: {amount: more},
      now,
      offered: offeredToMe(me, now),
      plan: me,
      standing: {amount: more},
      takesOffered: true,
    })
    expect(reply.agreeing.amount?.fiatAmount).toBe(20_000)
    expect(reply.suggesting.amount).toBeUndefined()
  })

  test('the same cash is the same amount, other bitcoin is not', () => {
    if (!amount) throw new Error('No amount')
    const {them} = bothPhones([['me', suggest({amount})]])
    const more = answer(them, {amount: {...amount, fiatAmount: 11_000}})
    expect(more.amount?.fiatAmount).toBe(11_000)
    const later = {
      ...amount,
      btcPrice: 2_100_000,
      btcAmount: 0.0047619,
      isCash: true,
    }
    expect(answer(them, {amount: later}).amount?.btcAmount).toBe(0.005)
    const typed = {...amount, btcAmount: 0.00500001}
    expect(answer(them, {amount: typed}).amount?.btcAmount).toBe(0.00500001)
    const fraction = {...amount, btcAmount: 0.0050001, isCash: true}
    expect(answer(them, {amount: fraction}).amount?.btcAmount).toBe(0.0050001)
  })

  test('an own price accepted by an older app is agreed', () => {
    const own = {...amount, tradePriceType: 'your', timestamp: 1}
    const {me, them} = bothPhones([
      ['me', update({amount: own})],
      ['them', update({amount: {...own, tradePriceType: 'custom'}})],
    ])
    expect(me.amount.agreed?.fiatAmount).toBe(10_000)
    expect(them.amount.open).toBeUndefined()
  })

  test('repeating what is agreed says nothing', () => {
    const steps: readonly Step[] = [
      ['me', suggest({amount, where: letna})],
      ['them', suggest({amount, where: letna})],
    ]
    const {me} = bothPhones(steps)
    expect(me.where.agreed).toBeDefined()
    const reply = composeReply({
      draft: {amount, where: letna},
      now,
      offered: offeredToMe(me, now),
      plan: me,
      standing: {where: letna, amount},
      takesOffered: true,
    })
    expect(isReplyEmpty(reply)).toBe(true)
  })

  test('typed words answer only what they say', () => {
    const {them} = bothPhones([
      ['me', suggest({days: [friday], time: at(18), amount})],
    ])
    expect(answer(them, {}).amount).toBeDefined()
    const typed = answer(them, {days: [friday], time: at(18)}, false)
    expect(typed.dateAndTime?.picks?.dateTime).toBe(momentOf(friday, 18 * 60))
    expect(typed.amount).toBeUndefined()
  })

  it('does not offer to keep a meeting that is over', () => {
    const missed = suggest({days: [friday], time: at(18)})
    const {me} = bothPhones([
      ['me', missed],
      ['them', answer(bothPhones([['me', missed]]).them, {})],
      ['them', suggest({days: [saturday], time: at(18)})],
    ])
    const plan = withoutPastMeeting(me, momentOf(saturday, 9 * 60))
    expect(me.when.agreed).toBe(momentOf(friday, 18 * 60))
    expect(plan.when.agreed).toBeUndefined()
    expect(plan.when.open?.by).toBe('them')
  })
})

describe('times', () => {
  it('sends the exact times of a range older apps would not see as one', () => {
    const options = toOptions([friday], {from: 18 * 60, to: 18 * 60 + 30}, now)
    expect(Array.map(options, ({from, to}) => [from, to])).toEqual(
      Array.map([18 * 60, 18 * 60 + 30], (minutes) => [
        momentOf(friday, minutes),
        momentOf(friday, minutes),
      ])
    )
  })

  test('what is left of today stays a range next to a longer one', () => {
    const today = dayOf(now)
    const lateNow = momentOf(today, 21 * 60 + 10)
    const time = {from: 18 * 60, to: 22 * 60}
    expect(toOptions([today, friday], time, lateNow)).toHaveLength(2)
    // Older apps show no time at all for a range without a length
    const laterNow = momentOf(today, 21 * 60 + 40)
    expect(toOptions([today, friday], time, laterNow)).toHaveLength(1)
  })

  test('exact times from the time picker of older checklists stay exact', () => {
    const options =
      update({
        dateAndTime: {
          timestamp: 1,
          suggestions: [
            {
              date: momentOf(friday, 0),
              from: momentOf(friday, 18 * 60),
              to: momentOf(friday, 18 * 60 + 45),
            },
          ],
        },
      }).dateAndTime?.suggestions ?? []
    expect(exactTimeOf(options)).toBe(momentOf(friday, 18 * 60 + 45))
    expect(timesToPick(options, friday, now)).toEqual([
      momentOf(friday, 18 * 60 + 45),
    ])
  })

  test('the part of today that is over is not suggested', () => {
    const today = dayOf(now)
    const [option] = toOptions([today], {from: 9 * 60, to: 12 * 60}, now)
    expect(option?.from).toBe(momentOf(today, 10 * 60 + 30))
    expect(toOptions([today], at(9), now)).toEqual([])
  })

  test('a range can end at midnight', () => {
    const [option] = toOptions([friday], {from: 20 * 60, to: 24 * 60}, now)
    expect(option?.to).toBe(momentOf(saturday, 0))
  })

  test('the week ends on Sunday', () => {
    expect(restOfWeek(now)).toEqual([
      '2027-01-07',
      '2027-01-08',
      '2027-01-09',
      '2027-01-10',
    ])
  })
})
