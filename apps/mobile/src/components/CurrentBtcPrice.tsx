import {type CurrencyCode} from '@vexl-next/domain/src/general/offers'
import {
  Loader,
  Typography,
  XStack,
  YStack,
  useTheme,
  type TypographyProps,
} from '@vexl-next/ui'
import {Option} from 'effect/index'
import {
  atom,
  useAtomValue,
  useSetAtom,
  type Atom,
  type PrimitiveAtom,
} from 'jotai'
import React, {useEffect, useMemo} from 'react'
import {TouchableOpacity} from 'react-native'
import {
  createBtcPriceForCurrencyAtom,
  refreshBtcPriceActionAtom,
} from '../state/currentBtcPriceAtoms'
import {useTranslation} from '../utils/localization/I18nProvider'
import {currencies} from '../utils/localization/currency'
import {formatInteger} from '../utils/localization/formatting'
import {formattingLocaleAtom} from '../utils/localization/formattingLocaleAtom'
import {localizedDateTimeActionAtom} from '../utils/localization/localizedNumbersAtoms'

interface Props extends Omit<
  TypographyProps,
  'children' | 'color' | 'variant'
> {
  customBtcPriceAtom?: PrimitiveAtom<number> | undefined
  currencyAtom: Atom<CurrencyCode | undefined>
  disabled?: boolean
  onPricePress?: () => void
  showLastUpdatedAt?: boolean
  trailingElement?: React.ReactNode
}

const emptyAtom = atom<number | undefined>(undefined)

function CurrentBtcPrice({
  customBtcPriceAtom,
  currencyAtom,
  disabled,
  onPricePress,
  showLastUpdatedAt = true,
  trailingElement,
  ...props
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const theme = useTheme()
  const currency = useAtomValue(currencyAtom) ?? currencies.USD.code
  const customBtcPrice = useAtomValue(customBtcPriceAtom ?? emptyAtom)
  const refreshBtcPrice = useSetAtom(refreshBtcPriceActionAtom)
  const btcPriceWithState = useAtomValue(
    useMemo(() => createBtcPriceForCurrencyAtom(currency), [currency])
  )
  const localizedDateTime = useSetAtom(localizedDateTimeActionAtom)

  const lastUpdatedAtFormattedValue = useMemo(() => {
    if (
      !customBtcPrice &&
      btcPriceWithState?.btcPrice?.lastUpdatedAt &&
      Option.isSome(btcPriceWithState.btcPrice.lastUpdatedAt)
    ) {
      return localizedDateTime({
        unixMilliseconds: btcPriceWithState.btcPrice.lastUpdatedAt.value,
      })
    }
    return null
  }, [
    btcPriceWithState?.btcPrice?.lastUpdatedAt,
    customBtcPrice,
    localizedDateTime,
  ])

  const currentLocale = useAtomValue(formattingLocaleAtom)

  useEffect(() => {
    if (!customBtcPrice && !btcPriceWithState) {
      void refreshBtcPrice(currency)()
    }
  }, [btcPriceWithState, currency, customBtcPrice, refreshBtcPrice])

  const price = customBtcPriceAtom
    ? customBtcPrice
    : btcPriceWithState?.btcPrice?.BTC
  const stalePrice =
    !customBtcPriceAtom &&
    btcPriceWithState?.state === 'error' &&
    price !== undefined
  const pressDisabled = Boolean(disabled) && !onPricePress

  return (
    <TouchableOpacity
      style={{flexShrink: 1}}
      disabled={pressDisabled}
      activeOpacity={pressDisabled ? 1 : 0.7}
      onPress={() => {
        if (onPricePress) {
          onPricePress()
          return
        }

        void refreshBtcPrice(currency)()
      }}
    >
      <YStack flexShrink={1}>
        <XStack
          ai="center"
          jc={props.textAlign === 'right' ? 'flex-end' : 'flex-start'}
          gap="$2"
        >
          {!customBtcPriceAtom &&
          price === undefined &&
          btcPriceWithState?.state === 'loading' ? (
            <Loader size="small" color={theme.foregroundSecondary.get()} />
          ) : (
            <Typography
              flexShrink={1}
              variant="paragraphSmall"
              color="$foregroundPrimary"
              {...props}
            >
              {`1 BTC = ${price ? formatInteger(price, currentLocale) : '-'} ${currency}`}
            </Typography>
          )}
          {trailingElement}
        </XStack>
        {!!stalePrice && (
          <Typography
            variant="paragraphSmall"
            color="$foregroundSecondary"
            {...props}
          >
            {t('tradeCalculator.stalePrice')}
          </Typography>
        )}
        {showLastUpdatedAt && lastUpdatedAtFormattedValue !== null ? (
          <Typography variant="micro" color="$foregroundTertiary">
            {t('common.lastUpdated')}: {lastUpdatedAtFormattedValue}
          </Typography>
        ) : null}
      </YStack>
    </TouchableOpacity>
  )
}

export default CurrentBtcPrice
