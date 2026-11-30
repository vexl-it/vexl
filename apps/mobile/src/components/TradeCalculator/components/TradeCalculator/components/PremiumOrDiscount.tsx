import {ChevronRight, Switch, Typography} from '@vexl-next/ui'
import {useAtom, useAtomValue} from 'jotai'
import React from 'react'
import {TouchableOpacity} from 'react-native'
import {XStack, YStack, useTheme} from 'tamagui'
import {formattingLocaleAtom} from '../../../../../utils/localization/formattingLocaleAtom'
import {useTranslation} from '../../../../../utils/localization/I18nProvider'
import {formatSignedFeePercentage} from '../../../../../utils/offerAmountDetails'
import {feeAmountAtom, premiumOrDiscountEnabledAtom} from '../../../atoms'
import {CalculatorPriceBreakdown} from '../../CalculatorPriceBreakdown'

interface Props {
  readonly onPremiumOrDiscountPress: () => void
}

function PremiumOrDiscount({
  onPremiumOrDiscountPress,
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const locale = useAtomValue(formattingLocaleAtom)
  const theme = useTheme()
  const [premiumOrDiscountEnabled, setPremiumOrDiscountEnabled] = useAtom(
    premiumOrDiscountEnabledAtom
  )
  const feeAmount = useAtomValue(feeAmountAtom)

  return (
    <YStack gap="$4">
      <XStack ai="center" jc="space-between">
        <TouchableOpacity
          style={{flex: 1}}
          activeOpacity={0.7}
          accessibilityRole="switch"
          accessibilityState={{checked: premiumOrDiscountEnabled}}
          onPress={() => {
            setPremiumOrDiscountEnabled((value) => !value)
          }}
        >
          <Typography variant="paragraphSmall" color="$foregroundPrimary">
            {t('tradeChecklist.calculateAmount.premiumOrDiscount')}
          </Typography>
        </TouchableOpacity>
        <Switch valueAtom={premiumOrDiscountEnabledAtom} />
      </XStack>
      {!!premiumOrDiscountEnabled && (
        <YStack gap="$1">
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onPremiumOrDiscountPress}
          >
            <XStack
              minHeight="$11"
              ai="center"
              jc="space-between"
              backgroundColor="$backgroundSecondary"
              px="$5"
              py="$4"
              br="$5"
              borderBottomLeftRadius={feeAmount ? '$2' : '$5'}
              borderBottomRightRadius={feeAmount ? '$2' : '$5'}
            >
              <Typography
                variant="paragraphSmall"
                color="$accentHighlightPrimary"
              >
                {formatSignedFeePercentage(feeAmount, locale)}
              </Typography>
              <ChevronRight
                color={theme.accentHighlightPrimary.get()}
                size={24}
              />
            </XStack>
          </TouchableOpacity>
          {feeAmount !== 0 && <CalculatorPriceBreakdown />}
        </YStack>
      )}
    </YStack>
  )
}

export default PremiumOrDiscount
