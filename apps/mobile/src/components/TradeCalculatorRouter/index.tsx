import {createNativeStackNavigator} from '@react-navigation/native-stack'
import {useSetAtom} from 'jotai'
import React, {useLayoutEffect, useState} from 'react'
import {
  type RootStackScreenProps,
  type TradeCalculatorStackParamsList,
} from '../../navigationTypes'
import {resetTradeCalculatorStateActionAtom} from './atoms'
import PremiumOrDiscountScreen from './components/PremiumOrDiscountScreen'
import TradeCalculatorScreen from './components/TradeCalculatorScreen'

const StackNavigator =
  createNativeStackNavigator<TradeCalculatorStackParamsList>()

export default function TradeCalculatorFlow({
  route,
}: RootStackScreenProps<'TradeCalculatorFlow'>): React.ReactElement | null {
  const [entryParams] = useState(route.params.params)
  const [ready, setReady] = useState(false)
  const resetTradeCalculatorState = useSetAtom(
    resetTradeCalculatorStateActionAtom
  )

  useLayoutEffect(() => {
    void resetTradeCalculatorState(entryParams)
    setReady(true)
  }, [entryParams, resetTradeCalculatorState])

  if (!ready) return null

  return (
    <StackNavigator.Navigator
      screenOptions={{headerShown: false}}
      initialRouteName="TradeCalculator"
    >
      <StackNavigator.Screen
        name="TradeCalculator"
        component={TradeCalculatorScreen}
      />
      <StackNavigator.Screen
        name="PremiumOrDiscount"
        component={PremiumOrDiscountScreen}
      />
    </StackNavigator.Navigator>
  )
}
