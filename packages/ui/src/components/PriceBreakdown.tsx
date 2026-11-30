import React from 'react'
import {styled} from 'tamagui'

import {Separator, YStack} from '../primitives'
import {DetailRow} from './DetailRow'
import {Typography} from './Typography'

interface PerBtcProps {
  readonly variant: 'perBtc'
  readonly marketPriceLabel: string
  readonly marketPrice: string
  readonly feeLabel: string
  readonly oneBtcApprox: string
  readonly pricePerBtc: string
  readonly feeValue?: {
    readonly label: string
    readonly value: string
  }
}

interface MoneyProps {
  readonly variant: 'money'
  readonly pricePerBtcLabel: string
  readonly pricePerBtc: string
  readonly amounts?: {
    readonly marketValueLabel: string
    readonly marketValue: string
    readonly feeLabel: string
    readonly feeValue: string
    readonly totalLabel: string
    readonly total: string
  }
}

export type PriceBreakdownProps = PerBtcProps | MoneyProps

const Frame = styled(YStack, {
  name: 'PriceBreakdown',
  gap: '$4',
})

export function PriceBreakdown(props: PriceBreakdownProps): React.JSX.Element {
  if (props.variant === 'perBtc') {
    return (
      <Frame>
        <DetailRow label={props.marketPriceLabel} value={props.marketPrice} />
        <YStack gap="$2">
          <Typography
            variant="descriptionBold"
            color="$accentHighlightSecondary"
          >
            {props.feeLabel}
          </Typography>
          <Typography
            variant="heading2"
            fontWeight="700"
            color="$foregroundPrimary"
          >
            {props.oneBtcApprox}
            {'\n'}
            {props.pricePerBtc}
          </Typography>
        </YStack>
        {props.feeValue ? (
          <DetailRow
            label={props.feeValue.label}
            value={props.feeValue.value}
          />
        ) : null}
      </Frame>
    )
  }

  const {amounts} = props
  return (
    <Frame>
      {amounts ? (
        <>
          <DetailRow
            label={amounts.marketValueLabel}
            value={amounts.marketValue}
          />
          <DetailRow label={amounts.feeLabel} value={amounts.feeValue} />
          <Separator borderColor="$backgroundTertiary" />
          <DetailRow label={amounts.totalLabel} value={amounts.total} />
        </>
      ) : null}
      <DetailRow label={props.pricePerBtcLabel} value={props.pricePerBtc} />
    </Frame>
  )
}
