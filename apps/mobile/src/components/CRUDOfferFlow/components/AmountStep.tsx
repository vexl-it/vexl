import {
  Button,
  EditRow,
  Loader,
  PriceRangeInput,
  Typography,
} from '@vexl-next/ui'
import type {IconProps} from '@vexl-next/ui/src/icons/types'
import {useMolecule} from 'bunshi/dist/react'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback, useMemo} from 'react'
import {Stack, XStack, YStack} from 'tamagui'
import {currencies} from '../../../utils/localization/currency'
import {formatDecimal} from '../../../utils/localization/formatting'
import {formattingLocaleAtom} from '../../../utils/localization/formattingLocaleAtom'
import {useTranslation} from '../../../utils/localization/I18nProvider'
import {getOfferFeeLabel} from '../../../utils/offerAmountDetails'
import BtcPriceInfo from '../../BtcPriceInfo'
import {useOpenChangeCurrency} from '../../ChangeCurrency'
import {offerFormMolecule} from '../atoms/offerFormStateAtoms'
import PremiumOptions from './PremiumOptions'

interface AmountStepProps {
  readonly active: boolean
  readonly onEdit: () => void
  readonly onComplete: () => void
  readonly ctaLabel?: string
  readonly icon?: React.ComponentType<IconProps>
  readonly editedLabel?: string
  readonly overline?: string
  readonly showInitialIcon?: boolean
}

function AmountStep({
  active,
  onEdit,
  onComplete,
  ctaLabel,
  icon,
  editedLabel,
  overline,
  showInitialIcon,
}: AmountStepProps): React.ReactElement | null {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const {
    currencyAtom,
    maxAmountForCurrencyAtom,
    btcPricesLoadingAtom,
    btcPricesReadyAtom,
    amountTopLimitAtom,
    amountBottomLimitAtom,
    feeAmountAtom,
    btcPriceForOfferWithCurrencyAtom,
    changePriceCurrencyActionAtom,
    retryBtcPriceForOfferCurrencyActionAtom,
  } = useMolecule(offerFormMolecule)

  const currency = useAtomValue(currencyAtom)
  const btcPriceData = useAtomValue(btcPriceForOfferWithCurrencyAtom)
  const changePriceCurrency = useSetAtom(changePriceCurrencyActionAtom)
  const retryBtcPrice = useSetAtom(retryBtcPriceForOfferCurrencyActionAtom)
  const openChangeCurrency = useOpenChangeCurrency()
  const amountMin = useAtomValue(amountBottomLimitAtom)
  const amountMax = useAtomValue(amountTopLimitAtom)
  const feeAmount = useAtomValue(feeAmountAtom)
  const maxLimit = useAtomValue(maxAmountForCurrencyAtom)
  const pricesLoading = useAtomValue(btcPricesLoadingAtom)
  const pricesReady = useAtomValue(btcPricesReadyAtom)

  const handleCurrencyPress = useCallback(() => {
    openChangeCurrency({
      selectedCurrencyCode: currency,
      onSave: changePriceCurrency,
    })
  }, [changePriceCurrency, currency, openChangeCurrency])

  const amountLabel = useMemo(() => {
    const minAmount = formatDecimal(amountMin, locale, {
      maximumFractionDigits: 0,
    })
    const maxAmount = formatDecimal(amountMax, locale, {
      maximumFractionDigits: 0,
    })
    return `${minAmount} – ${maxAmount} ${currencies[currency].code}`
  }, [amountMin, amountMax, currency, locale])

  const amountDetailsLabel = useMemo(
    () =>
      getOfferFeeLabel({
        feeAmount,
        locale,
        t,
      }),
    [feeAmount, locale, t]
  )

  if (!active) {
    return (
      <EditRow
        state="completed"
        icon={icon}
        editedLabel={editedLabel}
        overline={overline ?? t('offerForm.selectAmount')}
        headline={amountLabel}
        subheadline={amountDetailsLabel}
        onPress={onEdit}
      />
    )
  }

  return (
    <YStack>
      <EditRow
        state="initial"
        headline={t('offerForm.selectAmount')}
        showInitialIcon={showInitialIcon}
      />
      <YStack gap="$3" paddingVertical="$6">
        {pricesLoading ? (
          <XStack alignItems="center" gap="$3" paddingHorizontal="$4">
            <Loader size="small" />
            <Typography variant="description" color="$foregroundSecondary">
              {t('offerForm.loadingExchangeRate')}
            </Typography>
          </XStack>
        ) : null}
        {/* The input clamps the amounts to maxLimit, so it waits for the real one. */}
        {maxLimit !== undefined ? (
          <Stack
            opacity={pricesLoading ? 0.5 : 1}
            pointerEvents={pricesLoading ? 'none' : 'auto'}
          >
            <PriceRangeInput
              minValueAtom={amountBottomLimitAtom}
              maxValueAtom={amountTopLimitAtom}
              currency={currencies[currency].code}
              onCurrencyPress={handleCurrencyPress}
              maxLimit={maxLimit}
              locale={locale}
            />
          </Stack>
        ) : null}
        <BtcPriceInfo
          btcPriceData={btcPriceData}
          currency={currency}
          isRefreshing={pricesLoading}
          onRetry={retryBtcPrice}
          showRetry={!pricesReady && !!btcPriceData}
        />

        <PremiumOptions amountMin={amountMin} amountMax={amountMax} />

        <Button
          variant="primary"
          size="large"
          disabled={!pricesReady}
          onPress={onComplete}
        >
          {ctaLabel ?? t('offerForm.next')}
        </Button>
      </YStack>
    </YStack>
  )
}

export default AmountStep
