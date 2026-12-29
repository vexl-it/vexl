import {Checkmark, Send, Typography, useTheme} from '@vexl-next/ui'
import {Array} from 'effect'
import {useAtomValue} from 'jotai'
import React, {useEffect} from 'react'
import {type StyleProp, type ViewStyle} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated'
import {getTokens, Stack, XStack, YStack} from 'tamagui'
import {btcPriceDataAtom} from '../../state/currentBtcPriceAtoms'
import {
  capitalize,
  dayLabel,
  timeLabel,
  type PlanVoice,
} from '../../state/tradePlan/labels'
import {daysFrom} from '../../state/tradePlan/times'
import {
  currencies,
  formatFullCurrencyAmount,
} from '../../utils/localization/currency'
import {formattingLocaleAtom} from '../../utils/localization/formattingLocaleAtom'
import {useTranslation} from '../../utils/localization/I18nProvider'
import {defaultCurrencyAtom} from '../../utils/preferences'

const LOOP = 10_000
const FADE = 350
const FADED_OUT = LOOP - 300
/** When each part appears. One thing happens at a time. */
const SHOW = {
  messageBox: 0,
  words: [0, 500, 1000],
  sent: 2000,
  answer: 3000,
  tap: 4000,
  agree: 4500,
  agreed: 6000,
}
const DEMO_AMOUNT_IN_EUR = 200
const TIMES = Array.map([14, 15, 16], (hour) => ({
  from: hour * 60,
  to: hour * 60,
}))
const TIME_RANGE = {from: 14 * 60, to: 18 * 60}

function Appear({
  children,
  clock,
  from,
  slides = false,
  style,
  until = FADED_OUT,
}: {
  readonly children: React.ReactNode
  readonly clock: SharedValue<number>
  readonly from: number
  readonly slides?: boolean
  readonly style?: StyleProp<ViewStyle>
  readonly until?: number
}): React.JSX.Element {
  const distance = slides ? getTokens().space.$3.val : 0
  const animatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(
      clock.value,
      [from, from + FADE, until - FADE, until],
      [0, 1, 1, 0],
      'clamp'
    )
    return {
      opacity: progress,
      transform: [{translateY: (1 - progress) * distance}],
    }
  })
  return (
    <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
  )
}

function useDemoAmount(): string {
  const currency = useAtomValue(defaultCurrencyAtom)
  const prices = useAtomValue(btcPriceDataAtom)
  const locale = useAtomValue(formattingLocaleAtom)
  const price = prices[currency]?.btcPrice?.BTC
  const priceInEur = prices.EUR?.btcPrice?.BTC

  return price && priceInEur
    ? formatFullCurrencyAmount(
        currency,
        Number(((DEMO_AMOUNT_IN_EUR * price) / priceInEur).toPrecision(1)),
        locale
      )
    : formatFullCurrencyAmount(currencies.EUR.code, DEMO_AMOUNT_IN_EUR, locale)
}

const cover: ViewStyle = {position: 'absolute', bottom: 0, left: 0, right: 0}
const fill: ViewStyle = {...cover, top: 0}

function Chip({
  label,
  selected = false,
}: {
  readonly label: string
  readonly selected?: boolean
}): React.JSX.Element {
  return (
    <Stack
      px="$3"
      py="$3"
      borderRadius="$4"
      backgroundColor={
        selected ? '$accentYellowSecondary' : '$backgroundTertiary'
      }
    >
      <Typography
        variant="description"
        color={selected ? '$accentHighlightPrimary' : '$foregroundPrimary'}
      >
        {label}
      </Typography>
    </Stack>
  )
}

/** One trade in three steps: say it, they tap a time, it is agreed. */
export function TradePlanIntroAnimation(): React.JSX.Element {
  const {t} = useTranslation()
  const theme = useTheme()
  const locale = useAtomValue(formattingLocaleAtom)
  const amount = useDemoAmount()
  const isMotionReduced = useReducedMotion()
  const clock = useSharedValue(isMotionReduced ? SHOW.agreed + FADE : 0)

  useEffect(() => {
    if (isMotionReduced) return
    clock.value = withRepeat(
      withTiming(LOOP, {duration: LOOP, easing: Easing.linear}),
      -1
    )
    return () => {
      cancelAnimation(clock)
    }
  }, [clock, isMotionReduced])

  const now = Date.now()
  const voice: PlanVoice = {t, locale, now, offerFee: 0}
  const [, tomorrow = ''] = daysFrom(now, 2)
  const when = (time: (typeof TIMES)[number]): string =>
    capitalize(
      t('tradePlan.whenLabel', {
        days: dayLabel(tomorrow, voice),
        time: timeLabel(time, voice),
      }),
      voice
    )
  const place = t('tradePlan.intro.demo.place')
  const words = [when(TIME_RANGE), place, amount]
  const pickedTime = when(TIMES[1] ?? TIME_RANGE)

  return (
    <YStack
      minHeight={getTokens().size.$13.val * 3}
      jc="space-between"
      gap="$3"
      p="$4"
      borderRadius="$5"
      backgroundColor="$backgroundPrimary"
      overflow="hidden"
      tabIndex={0}
      role="img"
      aria-label={t('tradePlan.intro.demo.accessibilityLabel')}
    >
      <Appear clock={clock} from={SHOW.agreed}>
        <XStack ai="center" gap="$2">
          <Checkmark size={16} color={theme.foregroundPrimary.get()} />
          <Typography variant="paragraphSmallBold" color="$foregroundPrimary">
            {t('tradePlan.status.agreed')}
          </Typography>
        </XStack>
        <Typography
          variant="description"
          color="$foregroundSecondary"
          numberOfLines={2}
        >
          {[pickedTime, place, amount].join(' · ')}
        </Typography>
      </Appear>

      <Appear clock={clock} from={SHOW.sent} slides>
        <YStack
          alignSelf="flex-end"
          px="$4"
          py="$3"
          borderRadius="$5"
          backgroundColor="$accentYellowPrimary"
        >
          {Array.map(words, (word) => (
            <Typography key={word} variant="description" color="$black100">
              {word}
            </Typography>
          ))}
        </YStack>
      </Appear>

      <Stack>
        <Appear clock={clock} from={SHOW.answer} until={SHOW.agreed} slides>
          <YStack gap="$3">
            <XStack gap="$2" jc="center">
              {Array.map(TIMES, (time, index) => (
                <Stack key={time.from}>
                  <Chip label={timeLabel(time, voice)} />
                  {index === 1 ? (
                    <Appear clock={clock} from={SHOW.tap} style={fill}>
                      <Chip selected label={timeLabel(time, voice)} />
                    </Appear>
                  ) : null}
                </Stack>
              ))}
            </XStack>
            <Appear clock={clock} from={SHOW.agree}>
              <Stack
                ai="center"
                px="$4"
                py="$4"
                borderRadius="$5"
                backgroundColor="$accentYellowPrimary"
              >
                <Typography
                  variant="paragraphSmallBold"
                  color="$black100"
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {t('tradePlan.agree', {
                    items: timeLabel(TIMES[1] ?? TIME_RANGE, voice),
                  })}
                </Typography>
              </Stack>
            </Appear>
          </YStack>
        </Appear>

        <Appear
          clock={clock}
          from={SHOW.messageBox}
          until={SHOW.sent}
          style={cover}
        >
          <XStack
            ai="center"
            gap="$3"
            px="$4"
            py="$3"
            borderRadius="$5"
            backgroundColor="$backgroundSecondary"
          >
            <XStack f={1} flexWrap="wrap">
              {Array.map(words, (word, index) => (
                <Appear key={word} clock={clock} from={SHOW.words[index] ?? 0}>
                  <Typography variant="description" color="$foregroundPrimary">
                    {index < words.length - 1
                      ? `${word}${t('tradePlan.listSeparator')}`
                      : word}
                  </Typography>
                </Appear>
              ))}
            </XStack>
            <Send size={20} color={theme.accentHighlightPrimary.get()} />
          </XStack>
        </Appear>
      </Stack>
    </YStack>
  )
}
