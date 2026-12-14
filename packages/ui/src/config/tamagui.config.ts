import {shorthands} from '@tamagui/shorthands'
import {Platform} from 'react-native'
import type {GenericFont} from 'tamagui'
import {createFont, createTamagui} from 'tamagui'
import {bodyFont, headingFont} from './fonts'
import {darkTheme, lightTheme} from './themes'
import {tokens} from './tokens'

const systemFont = (family: string): GenericFont =>
  createFont({
    family,
    lineHeight: {},
    letterSpacing: {},
    size: {},
    weight: {},
    face: {},
  })

export const config = createTamagui({
  defaultFont: 'body',
  tokens,
  themes: {
    light: lightTheme,
    dark: darkTheme,
  },
  fonts: {
    body: bodyFont,
    heading: headingFont,
    code: systemFont(Platform.OS === 'ios' ? 'Menlo' : 'monospace'),
    // Legacy aliases (old config compat — remove when mobile app is redesigned)
    body400: systemFont('TTSatoshi400'),
    body500: systemFont('TTSatoshi500'),
    body600: systemFont('TTSatoshi600'),
    body700: systemFont('TTSatoshi700'),
  },
  shorthands,
  settings: {
    disableSSR: true,
  },
})

export default config
