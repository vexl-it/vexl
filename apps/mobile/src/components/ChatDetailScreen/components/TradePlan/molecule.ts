import {
  type BtcNetwork,
  type SpokenLanguage,
} from '@vexl-next/domain/src/general/offers'
import {type TradeChecklistUpdate} from '@vexl-next/domain/src/general/tradeChecklist'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {molecule} from 'bunshi/react'
import {Array, Effect, Option, pipe} from 'effect'
import {deepEqual} from 'fast-equals'
import {atom} from 'jotai'
import allChatsAtom from '../../../../state/chat/atoms/allChatsAtom'
import isNoteChatOrigin from '../../../../state/chat/utils/isNoteChatOrigin'
import {createMaxAmountForCurrencyAtom} from '../../../../state/currentBtcPriceAtoms'
import {parentChatAtomAtom} from '../../../../state/tradeChecklist/atoms/fromChatAtoms'
import {
  amountAtLivePrice,
  amountsToOffer,
  cashFor,
} from '../../../../state/tradePlan/amount'
import {
  clearTradePlanDraftActionAtom,
  openPadAtom,
  openQuestionAtom,
  tappedDraftAtom,
} from '../../../../state/tradePlan/atoms/draftAtoms'
import {
  composeReply,
  draftOptions,
  hasValues,
  isDraftEmpty,
  isReplyEmpty,
  isTaken,
  keepAgreedUpdate,
  offeredToMe,
  replyToUpdate,
  type Draft,
  type DraftPlace,
} from '../../../../state/tradePlan/draft'
import {
  capitalize,
  placeName,
  shortAddress,
  shortValuesLabel,
  type PlanVoice,
} from '../../../../state/tradePlan/labels'
import {parsePlan} from '../../../../state/tradePlan/parse'
import {placeAround, recentPlaces} from '../../../../state/tradePlan/places'
import {
  foldTradePlan,
  TERM_KEYS,
  withoutPastMeeting,
  type PlanValues,
  type TermKey,
} from '../../../../state/tradePlan/plan'
import {
  dayOf,
  exactOption,
  exactTimeOf,
  slotsOf,
  upcomingOptions,
  type Day,
} from '../../../../state/tradePlan/times'
import {missingInWords} from '../../../../state/tradePlan/words'
import {MAX_AMOUNT_EUR} from '../../../../utils/localization/currency'
import {formattingLocaleAtom} from '../../../../utils/localization/formattingLocaleAtom'
import {translationAtom} from '../../../../utils/localization/I18nProvider'
import {shouldShowFeeLabelForListing} from '../../../../utils/offerAmountDetails'
import {offerLocationLabelsAtom} from '../../../../utils/offerLocationLabelsAtom'
import {
  currentAppLanguageAtom,
  tradePlanEnabledAtom,
} from '../../../../utils/preferences'
import {sendTradeChecklistUpdateActionAtom} from '../../../TradeChecklistFlow/atoms/updatesToBeSentAtom'
import {chatMolecule} from '../../atoms'

const RECENT_PLACES_COUNT = 3
const MINUTE = 60_000

const SPOKEN_LANGUAGE_CODES: Record<SpokenLanguage, string> = {
  BG: 'bg',
  CZE: 'cs',
  DEU: 'de',
  ENG: 'en',
  ESP: 'es',
  FAS: 'fa',
  FRA: 'fr',
  ITA: 'it',
  PRT: 'pt',
  SVK: 'sk',
}

interface TypedPlan {
  readonly draft: Draft
  readonly isUnsure: boolean
  readonly saysMore: boolean
}

const nowAtom = atom(Date.now())
nowAtom.onMount = (setNow) => {
  setNow(Date.now())
  const interval = setInterval(() => {
    setNow(Date.now())
  }, MINUTE)
  return () => {
    clearInterval(interval)
  }
}

export const tradePlanMolecule = molecule((getMolecule) => {
  const {
    btcPriceForTradeCurrencyAtom,
    chatAtom,
    listingTypeIsOtherAtom,
    messagesAtom,
    offerForChatAtom,
    otherSideSupportsTradingChecklistAtom,
    shouldHideNetworkCellForTradeChecklistAtom,
    tradeOrOriginOfferCurrencyAtom,
  } = getMolecule(chatMolecule)

  const isChatAboutTradeAtom = atom(
    (get) =>
      !!get(otherSideSupportsTradingChecklistAtom) &&
      !isNoteChatOrigin(get(chatAtom).origin)
  )
  const isActiveAtom = atom(
    (get) => get(tradePlanEnabledAtom) && get(isChatAboutTradeAtom)
  )

  const offerAtom = atom((get) => get(offerForChatAtom)?.offerInfo.publicPart)

  const isInPersonAtom = atom(
    (get) => get(offerAtom)?.locationState.includes('IN_PERSON') ?? true
  )

  const termsAtom = atom((get): readonly TermKey[] =>
    Array.filter(TERM_KEYS, (key) =>
      key === 'amount' ? !get(listingTypeIsOtherAtom) : get(isInPersonAtom)
    )
  )

  const foldAtom = atom((get) => foldTradePlan(get(messagesAtom)))
  const planAtom = atom((get) =>
    withoutPastMeeting(get(foldAtom).plan, get(nowAtom))
  )
  const eventsAtom = atom((get) => get(foldAtom).events)

  const offerFeeAtom = atom((get) => {
    const offer = get(offerAtom)
    return offer && shouldShowFeeLabelForListing(offer.listingType)
      ? offer.feeAmount
      : 0
  })

  const voiceAtom = atom(
    (get): PlanVoice => ({
      t: get(translationAtom).t,
      locale: get(formattingLocaleAtom),
      now: get(nowAtom),
      offerFee: get(offerFeeAtom),
    })
  )

  const offerPlacesAtom = atom((get): readonly DraftPlace[] => {
    const voice = get(voiceAtom)
    const {getCompactLabelForLocations} = get(offerLocationLabelsAtom)
    return Array.map(get(offerAtom)?.location ?? [], (location) => {
      const place = shortAddress(
        getCompactLabelForLocations([location]) ?? location.address
      )
      return placeAround(
        location,
        place,
        capitalize(voice.t('tradePlan.place.around', {place}), voice)
      )
    })
  })

  const recentPlacesAtom = atom((get) =>
    recentPlaces(Array.flatten(get(allChatsAtom)), RECENT_PLACES_COUNT)
  )

  const createAmountAtom = atom((get) => {
    const btcPrice = get(btcPriceForTradeCurrencyAtom)?.btcPrice?.BTC
    const currency = get(tradeOrOriginOfferCurrencyAtom)
    const maxAmount = get(createMaxAmountForCurrencyAtom(currency))
    const offerFee = get(offerFeeAtom)

    return (
      value: {readonly unit: 'fiat' | 'btc'; readonly value: number},
      feeAmount = offerFee
    ): Draft['amount'] => {
      if (!btcPrice || value.value <= 0) return undefined
      return cashFor(value, btcPrice, feeAmount) > (maxAmount ?? MAX_AMOUNT_EUR)
        ? undefined
        : amountAtLivePrice({btcPrice, currency, feeAmount, value})
    }
  })

  const amountChoicesAtom = atom((get) => {
    const offer = get(offerAtom)
    if (!offer) return []
    return pipe(
      amountsToOffer(offer.amountBottomLimit, offer.amountTopLimit),
      Array.filterMap((value) =>
        Option.fromNullable(get(createAmountAtom)({unit: 'fiat', value}))
      )
    )
  })

  const offeredAtom = atom((get) => offeredToMe(get(planAtom), get(nowAtom)))

  const standingAtom = atom((get): PlanValues => {
    const {where, amount} = get(offeredAtom)
    const {theirLast} = get(foldAtom)
    return {
      where: where ?? (theirLast.where?.area ? undefined : theirLast.where),
      amount: amount ?? theirLast.amount,
    }
  })

  /** A typed time without a day belongs to the only day in question. */
  const knownDayAtom = atom((get): Day | undefined => {
    const {when} = get(offeredAtom)
    const days = pipe(
      slotsOf(when ?? []),
      Array.map(({from}) => dayOf(from)),
      Array.dedupe
    )
    if (days.length > 0) return days.length === 1 ? days[0] : undefined
    const {agreed} = get(planAtom).when
    return agreed !== undefined && agreed > get(nowAtom)
      ? dayOf(agreed)
      : undefined
  })

  const typedTextAtom = atom('')
  /** They want to send these words without the plan we found in them. */
  const isPlainTextAtom = atom(false)

  const planPlacesAtom = atom((get) => [
    ...get(offerPlacesAtom),
    ...get(recentPlacesAtom),
  ])

  const readWordsAtom = atom((get) => {
    const context = {
      languages: Array.dedupe([
        get(currentAppLanguageAtom),
        ...Array.map(
          get(offerAtom)?.spokenLanguages ?? [],
          (language) => SPOKEN_LANGUAGE_CODES[language]
        ),
        'en',
      ]),
      currency: get(tradeOrOriginOfferCurrencyAtom),
      places: Array.map(get(planPlacesAtom), (place, index) => ({
        id: String(index),
        names: [placeName(place)],
      })),
    }
    return (text: string, now: number) => parsePlan(text, {...context, now})
  })

  const missingInWordsAtom = atom((get) => {
    const readWords = get(readWordsAtom)
    const places = get(planPlacesAtom)
    return (values: PlanValues, words: string, sentAt: number) =>
      missingInWords(values, readWords(words, sentAt), places, sentAt)
  })

  const typedAtom = atom((get): TypedPlan => {
    const text = get(typedTextAtom)
    if (!text.trim() || get(isPlainTextAtom) || !get(isActiveAtom))
      return {draft: {}, isUnsure: false, saysMore: false}

    const parsed = get(readWordsAtom)(text, get(nowAtom))
    const terms = get(termsAtom)
    const knownDay = get(knownDayAtom)
    const days =
      parsed.days ??
      (parsed.time && knownDay && !parsed.unsure ? [knownDay] : undefined)

    const hasWhen = terms.includes('when')
    const amount =
      terms.includes('amount') && parsed.amount
        ? get(createAmountAtom)(parsed.amount, parsed.amount.premium)
        : undefined
    const saysMeeting =
      !!parsed.days || !!parsed.time || parsed.placeId !== undefined

    return {
      isUnsure: parsed.unsure && hasWhen,
      saysMore:
        !!parsed.saysMore ||
        (saysMeeting && !hasWhen) ||
        (!!parsed.amount && !amount),
      draft: {
        ...(hasWhen
          ? {
              days,
              time: parsed.time,
              where:
                parsed.placeId === undefined
                  ? undefined
                  : get(planPlacesAtom)[Number(parsed.placeId)],
            }
          : {}),
        ...(amount && {amount}),
      },
    }
  })

  const isTypingPlanAtom = atom((get) => {
    const {draft, isUnsure} = get(typedAtom)
    return isUnsure || !isDraftEmpty(draft)
  })

  /** What was tapped after typing corrects the typed words. */
  const draftAtom = atom((get): Draft => {
    const {draft: typed} = get(typedAtom)
    const tapped = get(tappedDraftAtom)
    const typedWhen =
      tapped.days || tapped.time || !tapped.leftOut?.includes('when')
    return {
      days: tapped.days ?? (typedWhen ? typed.days : undefined),
      time: tapped.time ?? (typedWhen ? typed.time : undefined),
      where:
        tapped.where ??
        (tapped.leftOut?.includes('where') ? undefined : typed.where),
      amount:
        tapped.amount ??
        (tapped.leftOut?.includes('amount') ? undefined : typed.amount),
      leftOut: tapped.leftOut,
    }
  })

  /** The typed words no longer say what the plan says. */
  const areWordsOutdatedAtom = atom((get) => {
    const {draft: typed} = get(typedAtom)
    const draft = get(draftAtom)
    const keys: ReadonlyArray<'days' | 'time' | 'where' | 'amount'> = [
      'days',
      'time',
      'where',
      'amount',
    ]
    return Array.some(
      keys,
      (key) => typed[key] !== undefined && !deepEqual(typed[key], draft[key])
    )
  })

  const replyAtom = atom((get) =>
    composeReply({
      draft: get(draftAtom),
      now: get(nowAtom),
      offered: get(offeredAtom),
      plan: get(planAtom),
      standing: get(standingAtom),
      takesOffered: !get(isTypingPlanAtom),
    })
  )

  /** What they leave up to me: a range of times or an area. */
  const questionsAtom = atom((get): readonly TermKey[] => {
    const {when, where} = get(offeredAtom)
    return Array.filter(TERM_KEYS, (key) =>
      key === 'when'
        ? !!when && exactTimeOf(when) === undefined
        : key === 'where' && !!where?.area
    )
  })

  /** One at a time: the one I opened, otherwise the first without an answer. */
  const questionAtom = atom((get): TermKey | undefined => {
    const draft = get(draftAtom)
    const questions = get(questionsAtom)
    const openQuestion = get(openQuestionAtom)
    if (openQuestion && questions.includes(openQuestion)) return openQuestion
    return Array.findFirst(
      questions,
      (key) =>
        isTaken(draft, key) &&
        !(key === 'when' ? draftOptions(draft, get(nowAtom)) : draft.where)
    ).pipe(Option.getOrUndefined)
  })

  const agreedAtom = atom((get): PlanValues => {
    const {when, where, amount} = get(planAtom)
    return {
      when: when.agreed === undefined ? undefined : [exactOption(when.agreed)],
      where: where.agreed?.data,
      amount: amount.agreed,
    }
  })

  /** What their suggestions would replace: the agreed plan or my last words. */
  const replacedAtom = atom((get): PlanValues => {
    const {myLast} = get(foldAtom)
    const agreed = get(agreedAtom)
    const myTimes = upcomingOptions(myLast.when ?? [], get(nowAtom))
    return {
      when:
        agreed.when ??
        (Array.isNonEmptyReadonlyArray(myTimes) ? myTimes : undefined),
      where: agreed.where ?? myLast.where,
      amount: agreed.amount ?? myLast.amount,
    }
  })

  /** Names the items unless they are exactly what the other side asks for. */
  const agreeLabelAtom = atom((get): string | undefined => {
    const {agreeing, suggesting} = get(replyAtom)
    const offered = get(offeredAtom)
    const voice = get(voiceAtom)
    if (!hasValues(agreeing)) return undefined
    if (hasValues(suggesting)) return voice.t('tradePlan.agreeAndSuggest')
    return Array.some(TERM_KEYS, (key) => !offered[key] !== !agreeing[key])
      ? voice.t('tradePlan.agree', {items: shortValuesLabel(agreeing, voice)})
      : voice.t('tradePlan.agreeAll')
  })

  /** Terms nobody has agreed on or suggested something that is still possible. */
  const blankTermsAtom = atom((get) => {
    const plan = get(planAtom)
    const now = get(nowAtom)
    return Array.filter(get(termsAtom), (key) => {
      if (plan[key].agreed !== undefined) return false
      if (key !== 'when') return !plan[key].open
      return !Array.isNonEmptyReadonlyArray(
        upcomingOptions(plan.when.open?.value ?? [], now)
      )
    })
  })

  const patchDraftActionAtom = atom(
    null,
    (get, set, key: TermKey, patch: Draft) => {
      set(tappedDraftAtom, (tapped) => ({
        ...tapped,
        ...patch,
        leftOut: Array.filter(tapped.leftOut ?? [], (one) => one !== key),
      }))
      if (patch.time || patch.where) set(openQuestionAtom, undefined)
    }
  )

  /** Like a good keyboard: an answered question opens the next one. */
  const openNextPadActionAtom = atom(null, (get, set) => {
    const draft = get(draftAtom)
    const isAnswering = hasValues(get(offeredAtom))
    const next = isAnswering
      ? undefined
      : Array.findFirst(
          get(blankTermsAtom),
          (key) =>
            (key === 'when' && !draftOptions(draft, get(nowAtom))) ||
            (key === 'where' && !draft.where)
        ).pipe(Option.getOrUndefined)
    set(openPadAtom, next)
  })

  const leaveOutActionAtom = atom(null, (get, set, key: TermKey) => {
    set(tappedDraftAtom, ({amount, days, leftOut = [], time, where}) => ({
      ...(key === 'when' ? {} : {days, time}),
      ...(key === 'where' ? {} : {where}),
      ...(key === 'amount' ? {} : {amount}),
      leftOut: Array.dedupe([...leftOut, key]),
    }))
    set(openQuestionAtom, undefined)
  })

  const isSettledAtom = atom((get) => {
    const plan = get(planAtom)
    return Array.every(
      get(termsAtom),
      (key) => plan[key].agreed !== undefined && !plan[key].open
    )
  })

  /** Hidden until the other side says something new. */
  const answerHiddenAtEventAtom = atom<number | undefined>(undefined)
  const isAnswerHiddenAtom = atom(
    (get) => get(answerHiddenAtEventAtom) === get(eventsAtom).size,
    (get, set, isHidden: boolean) => {
      set(answerHiddenAtEventAtom, isHidden ? get(eventsAtom).size : undefined)
    }
  )

  const isOverviewOpenAtom = atom(false)

  /** While writing, the panel makes room for the keyboard. */
  const isInputFocusedAtom = atom(false)

  const setTypedTextActionAtom = atom(null, (get, set, text: string) => {
    const before = get(typedAtom).draft
    set(typedTextAtom, text)
    if (!text.trim()) set(isPlainTextAtom, false)
    const after = get(typedAtom).draft
    const isNew = (value: unknown, previous: unknown): boolean =>
      value !== undefined && !deepEqual(value, previous)
    const isNewWhen =
      isNew(after.days, before.days) || isNew(after.time, before.time)
    const isNewWhere = isNew(after.where, before.where)
    const isNewAmount = isNew(after.amount, before.amount)
    if (!isNewWhen && !isNewWhere && !isNewAmount) return

    // Words typed after tapping are the newer answer
    set(tappedDraftAtom, ({amount, days, leftOut, time, where}) => ({
      ...(isNewWhen ? {} : {days, time}),
      ...(isNewWhere ? {} : {where}),
      ...(isNewAmount ? {} : {amount}),
      leftOut: Array.filter(
        leftOut ?? [],
        (key) =>
          !(
            (key === 'when' && isNewWhen) ||
            (key === 'where' && isNewWhere) ||
            (key === 'amount' && isNewAmount)
          )
      ),
    }))
  })

  const sendUpdateActionAtom = atom(
    null,
    (get, set, update: TradeChecklistUpdate) => {
      const parentChatAtom = get(parentChatAtomAtom)
      return set(sendTradeChecklistUpdateActionAtom, update).pipe(
        Effect.tap((sent) => {
          if (sent && get(parentChatAtomAtom) === parentChatAtom)
            set(clearTradePlanDraftActionAtom)
        })
      )
    }
  )

  const sendReplyActionAtom = atom(null, (get, set) =>
    set(
      sendUpdateActionAtom,
      replyToUpdate(get(replyAtom), get(standingAtom), unixMillisecondsNow())
    )
  )

  const keepAgreedActionAtom = atom(null, (get, set) =>
    set(
      sendUpdateActionAtom,
      keepAgreedUpdate(get(planAtom), unixMillisecondsNow())
    )
  )

  const chooseNetworkActionAtom = atom(
    null,
    (_get, set, btcNetwork: BtcNetwork) =>
      set(sendUpdateActionAtom, {
        network: {btcNetwork, timestamp: unixMillisecondsNow()},
      })
  )

  const isReplyReadyAtom = atom((get) => !isReplyEmpty(get(replyAtom)))

  /** A day without a time, a time without a day, or a time that is over. */
  const isWhenUnfinishedAtom = atom((get) => {
    const draft = get(draftAtom)
    return (
      get(typedAtom).isUnsure ||
      ((!!draft.days?.length || !!draft.time) &&
        !draftOptions(draft, get(nowAtom)))
    )
  })

  const isTypedPlanReadyAtom = atom(
    (get) => get(isTypingPlanAtom) && get(isReplyReadyAtom)
  )

  /** Agreeing and words that say something else take a button of their own. */
  const isSentWithWordsAtom = atom(
    (get) =>
      get(isTypedPlanReadyAtom) &&
      !hasValues(get(replyAtom).agreeing) &&
      !get(areWordsOutdatedAtom)
  )

  /** The network is up to the one who receives the bitcoin. */
  const networkChoicesAtom = atom((get): readonly BtcNetwork[] => {
    const networks = get(offerAtom)?.btcNetwork ?? []
    return networks.length < 2 ||
      get(shouldHideNetworkCellForTradeChecklistAtom) ||
      get(listingTypeIsOtherAtom)
      ? []
      : networks
  })

  const isNetworkMissingAtom = atom(
    (get) =>
      get(networkChoicesAtom).length > 0 && !get(planAtom).network?.btcNetwork
  )

  return {
    agreedAtom,
    agreeLabelAtom,
    amountChoicesAtom,
    areWordsOutdatedAtom,
    blankTermsAtom,
    chooseNetworkActionAtom,
    draftAtom,
    eventsAtom,
    isActiveAtom,
    isAnswerHiddenAtom,
    isChatAboutTradeAtom,
    isInPersonAtom,
    isInputFocusedAtom,
    isNetworkMissingAtom,
    isOverviewOpenAtom,
    isPlainTextAtom,
    isReplyReadyAtom,
    isSentWithWordsAtom,
    isSettledAtom,
    isTypedPlanReadyAtom,
    isTypingPlanAtom,
    isWhenUnfinishedAtom,
    keepAgreedActionAtom,
    leaveOutActionAtom,
    missingInWordsAtom,
    networkChoicesAtom,
    offeredAtom,
    offerPlacesAtom,
    openNextPadActionAtom,
    patchDraftActionAtom,
    planAtom,
    questionAtom,
    questionsAtom,
    recentPlacesAtom,
    replacedAtom,
    replyAtom,
    sendReplyActionAtom,
    setTypedTextActionAtom,
    termsAtom,
    typedAtom,
    voiceAtom,
  }
})
