import {useFocusEffect} from '@react-navigation/native'
import {
  CLUB_CODE_ALPHABET,
  CLUB_CODE_LENGTH,
  ClubCode,
} from '@vexl-next/domain/src/general/clubs'
import {
  ArrowLeft,
  Button,
  NavigationBar,
  Screen,
  Typography,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {Array, Effect, Schema} from 'effect'
import {useSetAtom} from 'jotai'
import React, {useCallback, useEffect, useRef, useState} from 'react'
import {Keyboard, TextInput, TouchableOpacity} from 'react-native'
import {type JoinClubFlowStackScreenProps} from '../../../../navigationTypes'
import {validateCodeToJoinClubActionAtom} from '../../../../state/clubs/atom/submitCodeToJoinClubActionAtom'
import {dismissKeyboardAndResolveOnLayoutUpdate} from '../../../../utils/dismissKeyboardPromise'
import {useTranslation} from '../../../../utils/localization/I18nProvider'
import {clubToJoinAtom} from '../../atoms'

type Props = JoinClubFlowStackScreenProps<'FillClubAccessCodeScreen'>

const codeBoxHeight = 48
const invalidCharacters = new RegExp(`[^${CLUB_CODE_ALPHABET}]`, 'g')

function CodeBox({
  disabled,
  invalid,
  value,
}: {
  readonly disabled: boolean
  readonly invalid: boolean
  readonly value: string | undefined
}): React.ReactElement {
  return (
    <YStack
      alignItems="center"
      backgroundColor={disabled ? '$backgroundTertiary' : '$backgroundPrimary'}
      borderColor={invalid ? '$redForeground' : '$backgroundHighlight'}
      borderRadius="$3"
      borderWidth={1}
      height={codeBoxHeight}
      justifyContent="center"
      flex={1}
      maxWidth="$10"
    >
      <Typography
        color={disabled ? '$foregroundSecondary' : '$foregroundPrimary'}
        variant="paragraph"
      >
        {value ?? ''}
      </Typography>
    </YStack>
  )
}

function FillClubAccessCodeScreen({
  navigation,
  route,
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const inputRef = useRef<TextInput>(null)
  const submitInProgressRef = useRef(false)
  const [submitInProgress, setSubmitInProgress] = useState(false)
  const [accessCode, setAccessCode] = useState<string>(route.params?.code ?? '')
  const [isCodeInvalid, setIsCodeInvalid] = useState(false)
  const setClubToJoin = useSetAtom(clubToJoinAtom)
  const isCodeFilled = Schema.is(ClubCode)(accessCode)
  const validateCodeToJoinClub = useSetAtom(validateCodeToJoinClubActionAtom)
  const autoSubmitted = useRef(false)

  const submitCode = useCallback(
    (clubCode: ClubCode): void => {
      if (submitInProgressRef.current) return

      submitInProgressRef.current = true
      setSubmitInProgress(true)
      setIsCodeInvalid(false)

      void Effect.runPromise(
        Effect.gen(function* (_) {
          const success = yield* _(
            validateCodeToJoinClub({
              code: clubCode,
              onCodeNotFound: () => {
                setIsCodeInvalid(true)
              },
            })
          )

          if (success) {
            yield* _(Effect.promise(dismissKeyboardAndResolveOnLayoutUpdate))
            navigation.navigate('MakingSureScreen', {code: clubCode})
          }
        })
      ).finally(() => {
        submitInProgressRef.current = false
        setSubmitInProgress(false)
      })
    },
    [navigation, validateCodeToJoinClub]
  )

  useEffect(() => {
    if (!route.params?.autoSubmit || !isCodeFilled || autoSubmitted.current) {
      return
    }

    autoSubmitted.current = true
    submitCode(accessCode)
  }, [accessCode, isCodeFilled, route.params?.autoSubmit, submitCode])

  useFocusEffect(
    useCallback(() => {
      let refocusTimeout: ReturnType<typeof setTimeout> | undefined

      autoSubmitted.current = false

      const focusInput = (): void => {
        if (!submitInProgressRef.current) inputRef.current?.focus()
      }

      const scheduleFocus = (): void => {
        if (refocusTimeout !== undefined) clearTimeout(refocusTimeout)
        refocusTimeout = setTimeout(focusInput, 50)
      }

      scheduleFocus()

      const keyboardDidHideSubscription = Keyboard.addListener(
        'keyboardDidHide',
        scheduleFocus
      )

      return () => {
        if (refocusTimeout !== undefined) clearTimeout(refocusTimeout)
        keyboardDidHideSubscription.remove()
      }
    }, [])
  )

  return (
    <Screen
      scrollable
      navigationBar={
        <NavigationBar
          style="back"
          leftAction={{
            icon: ArrowLeft,
            onPress: navigation.goBack,
          }}
        />
      }
      footer={
        <Button
          disabled={!isCodeFilled || submitInProgress}
          variant="primary"
          onPress={() => {
            if (isCodeFilled) submitCode(accessCode)
          }}
        >
          {t('clubs.joinClub')}
        </Button>
      }
    >
      <YStack flex={1} justifyContent="center" gap="$10">
        <YStack alignItems="center" gap="$4">
          <Typography
            variant="heading3"
            color="$foregroundPrimary"
            textAlign="center"
          >
            {t('clubs.enterYourClubCode')}
          </Typography>
        </YStack>
        <TouchableOpacity
          activeOpacity={1}
          disabled={submitInProgress}
          onPress={() => {
            inputRef.current?.focus()
          }}
        >
          <YStack gap="$3">
            <TextInput
              autoFocus
              caretHidden
              editable={!submitInProgress}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              maxLength={CLUB_CODE_LENGTH}
              onChangeText={(value) => {
                setIsCodeInvalid(false)
                setClubToJoin(null)
                setAccessCode(
                  value.toLowerCase().replace(invalidCharacters, '')
                )
              }}
              ref={inputRef}
              style={{
                height: codeBoxHeight,
                opacity: 0,
                position: 'absolute',
                width: '100%',
              }}
              value={accessCode}
            />
            <XStack gap="$2" justifyContent="center">
              {Array.makeBy(CLUB_CODE_LENGTH, (index) => (
                <CodeBox
                  key={index}
                  disabled={submitInProgress}
                  invalid={isCodeInvalid}
                  value={accessCode[index]}
                />
              ))}
            </XStack>
            {!!submitInProgress && (
              <Typography
                color="$foregroundPrimary"
                textAlign="center"
                variant="paragraphSmall"
              >
                {t('clubs.verifying')}
              </Typography>
            )}
            {!!isCodeInvalid && !submitInProgress && (
              <Typography
                color="$redForeground"
                textAlign="center"
                variant="paragraphSmall"
              >
                {t('clubs.codeDidNotWorkDoubleCheckAndTryAgain')}
              </Typography>
            )}
          </YStack>
        </TouchableOpacity>
        <YStack />
      </YStack>
    </Screen>
  )
}

export default FillClubAccessCodeScreen
