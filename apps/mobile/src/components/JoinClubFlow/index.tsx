import {createNativeStackNavigator} from '@react-navigation/native-stack'
import React from 'react'
import {type JoinClubFlowParamsList} from '../../navigationTypes'
import FillClubAccessCodeScreen from './components/FillClubAccessCodeScreen'
import MakingSureScreen from './components/MakingSureScreen'
import ScanClubQrCodeScreen from './components/ScanClubQrCodeScreen'

const JoinClubFlowStack = createNativeStackNavigator<JoinClubFlowParamsList>()

function JoinClubFlow(): React.ReactElement {
  return (
    <JoinClubFlowStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
      initialRouteName="ScanClubQrCodeScreen"
    >
      <JoinClubFlowStack.Screen
        name="ScanClubQrCodeScreen"
        component={ScanClubQrCodeScreen}
      />
      <JoinClubFlowStack.Screen
        name="FillClubAccessCodeScreen"
        component={FillClubAccessCodeScreen}
      />
      <JoinClubFlowStack.Screen
        name="MakingSureScreen"
        component={MakingSureScreen}
      />
    </JoinClubFlowStack.Navigator>
  )
}

export default JoinClubFlow
