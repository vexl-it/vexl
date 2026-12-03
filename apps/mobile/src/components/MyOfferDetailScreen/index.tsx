import {useFocusEffect} from '@react-navigation/native'
import {
  Button,
  NavigationBar,
  Pause,
  Play,
  PublishChangesFooter,
  Screen,
  TextTag,
  TrashBin,
  Typography,
} from '@vexl-next/ui'
import {ChevronLeft} from '@vexl-next/ui/src/icons'
import {useMolecule} from 'bunshi/dist/react'
import {Array, Effect, Option} from 'effect'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback, useLayoutEffect} from 'react'
import {BackHandler} from 'react-native'
import {XStack, YStack} from 'tamagui'
import {type RootStackScreenProps} from '../../navigationTypes'
import {useSingleOffer} from '../../state/marketplace'
import {isOfferExpired} from '../../utils/isOfferExpired'
import {useTranslation} from '../../utils/localization/I18nProvider'
import useSafeGoBack from '../../utils/useSafeGoBack'
import {offerFormMolecule} from '../CRUDOfferFlow/atoms/offerFormStateAtoms'
import {type EditableOfferField} from '../CRUDOfferFlow/offerSetupSteps'
import {globalDialogAtom} from '../GlobalDialog'
import {OfferDetailFields} from './OfferDetailFields'

type Props = RootStackScreenProps<'MyOfferDetail'>

function MyOfferDetailScreen({
  route: {
    params: {offerId},
  },
  navigation,
}: Props): React.ReactElement {
  const {t} = useTranslation()
  const safeGoBack = useSafeGoBack()
  const offerOption = useSingleOffer(offerId)

  const {
    setOfferFormActionAtom,
    offerActiveAtom,
    pauseOrResumeOfferActionAtom,
    deleteOfferWithConfirmationActionAtom,
    changedFieldsAtom,
    discardChangesActionAtom,
    editOfferActionAtom,
    showUnpublishedChangesDialogActionAtom,
    offerTitleAtom,
  } = useMolecule(offerFormMolecule)
  const setOfferForm = useSetAtom(setOfferFormActionAtom)
  const offerActive = useAtomValue(offerActiveAtom)
  const pauseOrResumeOffer = useSetAtom(pauseOrResumeOfferActionAtom)
  const deleteOfferWithConfirmation = useSetAtom(
    deleteOfferWithConfirmationActionAtom
  )
  const changedFields = useAtomValue(changedFieldsAtom)
  const hasUnsavedChanges = Array.isNonEmptyReadonlyArray(changedFields)
  const discardChanges = useSetAtom(discardChangesActionAtom)
  const showDialog = useSetAtom(globalDialogAtom)
  const publishChanges = useSetAtom(editOfferActionAtom)
  const showUnpublishedChangesDialog = useSetAtom(
    showUnpublishedChangesDialogActionAtom
  )
  const offerTitle = useAtomValue(offerTitleAtom)
  useLayoutEffect(() => {
    setOfferForm(offerId)
  }, [offerId, setOfferForm])

  const handleBackPress = useCallback((): void => {
    if (hasUnsavedChanges) {
      void Effect.runPromise(
        Effect.andThen(showUnpublishedChangesDialog(), (success) => {
          if (success) safeGoBack()
        })
      )
    } else {
      safeGoBack()
    }
  }, [hasUnsavedChanges, safeGoBack, showUnpublishedChangesDialog])

  useFocusEffect(
    useCallback(() => {
      const subscription = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          handleBackPress()
          return true
        }
      )
      return () => {
        subscription.remove()
      }
    }, [handleBackPress])
  )

  const navigateToEdit = useCallback(
    (field: EditableOfferField) => {
      navigation.navigate('EditOfferField', {offerId, field})
    },
    [navigation, offerId]
  )

  function showMyOffers(): void {
    navigation.popTo('InsideTabs', {
      screen: 'Marketplace',
      params: {
        initialTab: 'myOffers',
        tabSwitchRequestId: String(Date.now()),
      },
    })
  }

  function confirmDiscardChanges(): void {
    void Effect.runPromise(
      showDialog({
        title: t('tradeChecklist.discardChanges'),
        positiveButtonText: t('editOffer.discard'),
        positiveButtonVariant: 'destructive',
        negativeButtonText: t('common.cancel'),
      })
    ).then((confirmed) => {
      if (confirmed && navigation.isFocused()) discardChanges()
    })
  }

  if (Option.isNone(offerOption)) {
    return (
      <Screen
        navigationBar={
          <NavigationBar
            style="back"
            title={t('editOffer.offerDetail')}
            leftAction={{icon: ChevronLeft, onPress: handleBackPress}}
          />
        }
      >
        <YStack flex={1} alignItems="center" justifyContent="center" gap="$5">
          <Typography
            variant="titlesSmall"
            color="$foregroundPrimary"
            textAlign="center"
          >
            {t('offer.offerNotFound')}
          </Typography>
          <Button variant="primary" onPress={safeGoBack} width="100%">
            {t('common.back')}
          </Button>
        </YStack>
      </Screen>
    )
  }

  const isExpiredOffer = isOfferExpired(
    offerOption.value.offerInfo.publicPart.expirationDate
  )
  const offerStatusLabel =
    isExpiredOffer && !offerActive
      ? t('editOffer.expiredAndPausedOffer')
      : isExpiredOffer
        ? t('editOffer.expiredOffer')
        : offerActive
          ? t('editOffer.activeOffer')
          : t('editOffer.pausedOffer')
  const offerStatusVariant = isExpiredOffer
    ? 'warning'
    : offerActive
      ? 'approved'
      : 'waiting'

  return (
    <Screen
      scrollable
      footer={
        hasUnsavedChanges ? (
          <PublishChangesFooter
            hint={t(
              offerActive
                ? 'editOffer.unpublishedChangesHint'
                : 'editOffer.offerStaysPausedAfterPublish'
            )}
            publishLabel={t('editOffer.publishChanges', {
              count: changedFields.length,
            })}
            discardLabel={t('editOffer.discard')}
            onDiscard={confirmDiscardChanges}
            onPublish={() => {
              void Effect.runPromise(publishChanges()).then((success) => {
                if (success) safeGoBack()
              })
            }}
          />
        ) : undefined
      }
      navigationBar={
        <NavigationBar
          style="back"
          title={t('editOffer.offerDetail')}
          leftAction={{icon: ChevronLeft, onPress: handleBackPress}}
          rightActions={[
            {
              icon: offerActive ? Pause : Play,
              disabled: !offerActive && hasUnsavedChanges,
              onPress: () => {
                void Effect.runPromise(pauseOrResumeOffer()).then((success) => {
                  if (success && !hasUnsavedChanges) showMyOffers()
                })
              },
            },
            {
              icon: TrashBin,
              variant: 'destructive',
              onPress: () => {
                void Effect.runPromise(
                  Effect.andThen(deleteOfferWithConfirmation(), (result) => {
                    if (result === 'deleted') safeGoBack()
                    if (result === 'paused') showMyOffers()
                  })
                )
              },
            },
          ]}
        />
      }
    >
      <YStack gap="$5" paddingBottom="$5">
        <XStack alignItems="center" gap="$5" paddingVertical="$4">
          <Typography
            variant="paragraphDemibold"
            color="$foregroundPrimary"
            flex={1}
          >
            {offerTitle}
          </Typography>
          <TextTag variant={offerStatusVariant} label={offerStatusLabel} />
        </XStack>

        <OfferDetailFields offerId={offerId} navigateToEdit={navigateToEdit} />
      </YStack>
    </Screen>
  )
}

export default MyOfferDetailScreen
