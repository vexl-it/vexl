import {DetailRow, InfoCircle} from '@vexl-next/ui'
import React from 'react'
import {Alert} from 'react-native'
import {ComponentScreenLayout} from './ComponentScreenLayout'

function Demos(): React.JSX.Element {
  return (
    <>
      <DetailRow label="Amount" value="100–1,000 EUR" />
      <DetailRow
        label="Premium or discount"
        value="Premium +7%"
        icon={InfoCircle}
        onPress={() => {
          Alert.alert('Premium +7%', '1 BTC ≈ 107,000 EUR')
        }}
      />
      <DetailRow label="Locations" value={['Prague', 'Brno']} />
      <DetailRow
        label="Payment method"
        value="Cash, bank transfer, Revolut"
        numberOfLines={1}
      />
    </>
  )
}

export function DetailRowScreen(): React.JSX.Element {
  return (
    <ComponentScreenLayout title="Detail Row" demos={Demos} columnWidth={343} />
  )
}
