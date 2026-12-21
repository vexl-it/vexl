import {
  CLUB_CODE_ALPHABET,
  CLUB_CODE_LENGTH,
  ClubCode,
} from '@vexl-next/domain/src/general/clubs'
import {
  ArrowLeft,
  Button,
  Input,
  NavigationBar,
  Screen,
  Typography,
  useTheme,
  YStack,
} from '@vexl-next/ui'
import {Effect, Schema} from 'effect'
import {useSetAtom} from 'jotai'
import React, {useCallback, useEffect, useRef, useState} from 'react'
import {type JoinClubFlowStackScreenProps} from '../../../../navigationTypes'
import {validateCodeToJoinClubActionAtom} from '../../../../state/clubs/atom/submitCodeToJoinClubActionAtom'
import {dismissKeyboardAndResolveOnLayoutUpdate} from '../../../../utils/dismissKeyboardPromise'
import {useTranslation} from '../../../../utils/localization/I18nProvider'
import {clubToJoinAtom} from '../../atoms'

type Props = JoinClubFlowStackScreenProps<'FillClubAccessCodeScreen'>

const invalidCharacters = new RegExp(`[^${CLUB_CODE_ALPHABET}]`, 'g')

function FillClubAccessCodeScreen({
  navigation,
  route,
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const theme = useTheme()
  const submitInProgressRef = useRef(false)
  const [submitInProgress, setSubmitInProgress] = useState(false)
  const [accessCode, setAccessCode] = useState<string>(route.params?.code ?? '')
  const [isCodeInvalid, setIsCodeInvalid] = useState(false)
  const setClubToJoin = useSetAtom(clubToJoinAtom)
  const isCodeFilled = Schema.is(ClubCode)(accessCode)
  const validateCodeToJoinClub = useSetAtom(validateCodeToJoinClubActionAtom)
  const autoSubmitted = useRef(false)

  const submitCode = useCallback((): void => {
    if (!isCodeFilled || submitInProgressRef.current) return

    submitInProgressRef.current = true
    setSubmitInProgress(true)
    setIsCodeInvalid(false)

    void Effect.runPromise(
      Effect.gen(function* (_) {
        const success = yield* _(
          validateCodeToJoinClub({
            code: accessCode,
            onCodeNotFound: () => {
              setIsCodeInvalid(true)
            },
          })
        )

        if (success) {
          yield* _(Effect.promise(dismissKeyboardAndResolveOnLayoutUpdate))
          navigation.navigate('MakingSureScreen', {code: accessCode})
        }
      })
    ).finally(() => {
      submitInProgressRef.current = false
      setSubmitInProgress(false)
    })
  }, [accessCode, isCodeFilled, navigation, validateCodeToJoinClub])

  useEffect(() => {
    if (!route.params?.autoSubmit || !isCodeFilled || autoSubmitted.current) {
      return
    }

    autoSubmitted.current = true
    submitCode()
  }, [isCodeFilled, route.params?.autoSubmit, submitCode])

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
          onPress={submitCode}
        >
          {t('clubs.joinClub')}
        </Button>
      }
    >
      <YStack flex={1} jc="center" gap="$7">
        <Typography
          variant="heading3"
          color="$foregroundPrimary"
          textAlign="center"
        >
          {t('clubs.enterYourClubCode')}
        </Typography>
        <YStack gap="$3">
          <Input
            unstyled
            autoFocus
            accessibilityLabel={t('clubs.enterYourClubCode')}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            editable={!submitInProgress}
            backgroundColor="$backgroundSecondary"
            borderColor={isCodeInvalid ? '$redForeground' : 'transparent'}
            borderWidth={1}
            borderRadius="$5"
            height="$11"
            px="$5"
            color="$foregroundPrimary"
            fontFamily="$body"
            fontSize="$5"
            fontWeight="500"
            textAlign="center"
            placeholder={t('clubs.moderator.inviteCodeLabel')}
            placeholderTextColor={theme.foregroundTertiary.get()}
            selectionColor={theme.accentYellowPrimary.get()}
            value={accessCode}
            onChangeText={(value) => {
              setIsCodeInvalid(false)
              setClubToJoin(null)
              setAccessCode(
                value
                  .toLowerCase()
                  .replace(invalidCharacters, '')
                  .slice(0, CLUB_CODE_LENGTH)
              )
            }}
            returnKeyType="go"
            submitBehavior="submit"
            onSubmitEditing={submitCode}
          />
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
      </YStack>
    </Screen>
  )
}

export default FillClubAccessCodeScreen
