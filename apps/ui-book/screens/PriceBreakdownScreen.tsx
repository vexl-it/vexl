import {PriceBreakdown, YStack} from '@vexl-next/ui'
import React from 'react'
import {ComponentScreenLayout} from './ComponentScreenLayout'

function Card({children}: React.PropsWithChildren): React.JSX.Element {
  return (
    <YStack px="$5" py="$4" br="$5" backgroundColor="$backgroundSecondary">
      {children}
    </YStack>
  )
}

function Demos(): React.JSX.Element {
  return (
    <>
      <Card>
        <PriceBreakdown
          variant="perBtc"
          marketPriceLabel="Market price"
          marketPrice="1 BTC ≈ 100,000 EUR"
          feeLabel="Premium +7%"
          oneBtcApprox="1 BTC ≈"
          pricePerBtc="107,000 EUR"
          feeValue={{label: 'Premium on €200 – €1,500', value: '13 – 98 EUR'}}
        />
      </Card>
      <Card>
        <PriceBreakdown
          variant="money"
          pricePerBtcLabel="Price per BTC"
          pricePerBtc="≈ 97,000 EUR"
          amounts={{
            marketValueLabel: 'Market value',
            marketValue: '1,000 EUR',
            feeLabel: 'Discount -3%',
            feeValue: '-30 EUR',
            totalLabel: 'Total',
            total: '970 EUR',
          }}
        />
      </Card>
      <Card>
        <PriceBreakdown
          variant="money"
          pricePerBtcLabel="Price per BTC"
          pricePerBtc="≈ 107,000 EUR"
        />
      </Card>
      <Card>
        <PriceBreakdown
          variant="money"
          pricePerBtcLabel="Price per BTC"
          pricePerBtc="- EUR"
        />
      </Card>
    </>
  )
}

export function PriceBreakdownScreen(): React.JSX.Element {
  return (
    <ComponentScreenLayout
      title="Price Breakdown"
      demos={Demos}
      columnWidth={343}
    />
  )
}
