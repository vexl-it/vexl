import {
  generateChatMessageId,
  type ChatMessage,
} from '@vexl-next/domain/src/general/messaging'
import {unixMillisecondsNow} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {type UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {
  PlusAdd,
  Send,
  Stack,
  Typography,
  IconButton as UiIconButton,
  XmarkCancelClose,
  XStack,
  YStack,
} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, Effect} from 'effect'
import {useAtom, useAtomValue, useSetAtom, useStore} from 'jotai'
import truncate from 'just-truncate'
import React, {useCallback, useEffect, useRef, useState} from 'react'
import {
  Keyboard,
  Platform,
  TextInput as RNTextInput,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native'
import Animated, {
  SlideInDown,
  SlideOutDown,
  ZoomIn,
} from 'react-native-reanimated'
import {useTheme} from 'tamagui'
import {useSessionAssumeLoggedIn} from '../../../state/session'
import {
  clearTradePlanDraftActionAtom,
  openPadAtom,
} from '../../../state/tradePlan/atoms/draftAtoms'
import {version} from '../../../utils/environment'
import {useTranslation} from '../../../utils/localization/I18nProvider'
import {checkNotificationPermissionsAndAskIfPossibleTEActionAtom} from '../../../utils/notifications/checkAndAskForPermissionsActionAtom'
import {toastNotificationAtom} from '../../ToastNotification/atom'
import {chatMolecule, MAX_SELECTED_IMAGES} from '../atoms'
import ChatImage from './ChatImage'
import {CHAT_INPUT_NATIVE_ID} from './MessagesList'
import SelectedImagesTray from './SelectedImagesTray'
import {tradePlanMolecule} from './TradePlan/molecule'
import {TradePlanPanel} from './TradePlan/TradePlanPanel'
import {usePeriodicTypingIndication} from './usePeriodicTypingIndication'

const iosAutocorrectCommitDelayMs = 50

function ChatTextInput(): React.ReactElement | null {
  const theme = useTheme()
  const [value, setValue] = useState('')
  const {
    sendMessagesAtom,
    replyToMessageAtom,
    selectedImagesAtom,
    attachImageMenuAnchorAtom,
  } = useMolecule(chatMolecule)
  const [replyToMessage, setReplyToMessage] = useAtom(replyToMessageAtom)
  const [selectedImages, setSelectedImages] = useAtom(selectedImagesAtom)
  const setAttachImageMenuAnchor = useSetAtom(attachImageMenuAnchorAtom)
  const setToastNotification = useSetAtom(toastNotificationAtom)
  const sendMessages = useSetAtom(sendMessagesAtom)
  const store = useStore()
  const session = useSessionAssumeLoggedIn()
  const {t} = useTranslation()
  const textInputRef = useRef<TextInputInstance>(null)
  const attachButtonRef = useRef<ViewInstance>(null)
  const latestValueRef = useRef('')
  const pendingIosSendRef = useRef(false)
  const pendingIosSendTimeoutRef = useRef<
    ReturnType<typeof setTimeout> | undefined
  >(undefined)
  const checkNotificationsAndAskIfPossible = useSetAtom(
    checkNotificationPermissionsAndAskIfPossibleTEActionAtom
  )

  const {
    areWordsOutdatedAtom,
    isActiveAtom,
    isInputFocusedAtom,
    isPlainTextAtom,
    isSentWithWordsAtom,
    isTypedPlanReadyAtom,
    isTypingPlanAtom,
    isWhenUnfinishedAtom,
    sendReplyActionAtom,
    setTypedTextActionAtom,
    typedAtom,
  } = useMolecule(tradePlanMolecule)
  const isTradePlanActive = useAtomValue(isActiveAtom)
  const isTypedPlanReady = useAtomValue(isTypedPlanReadyAtom)
  const isSentWithWords = useAtomValue(isSentWithWordsAtom)
  const sendReply = useSetAtom(sendReplyActionAtom)
  const openPad = useAtomValue(openPadAtom)
  const setOpenPad = useSetAtom(openPadAtom)
  const setTypedText = useSetAtom(setTypedTextActionAtom)
  const clearTradePlanDraft = useSetAtom(clearTradePlanDraftActionAtom)
  const setIsFocused = useSetAtom(isInputFocusedAtom)

  useEffect(() => {
    setTypedText(value)
  }, [setTypedText, value])

  // Leaving the chat forgets typed words, so tapped parts must not stay alone
  useEffect(() => clearTradePlanDraft, [clearTradePlanDraft])

  usePeriodicTypingIndication(!!value.trim())
  const hasDraft =
    !!value.trim() || Array.isNonEmptyReadonlyArray(selectedImages)

  useEffect(() => {
    if (!replyToMessage) return
    textInputRef.current?.focus()
  }, [replyToMessage])

  const clearTextInput = useCallback(() => {
    textInputRef.current?.clear()
    latestValueRef.current = ''
    setValue('')
  }, [])

  const clearPendingIosSendTimeout = useCallback(() => {
    if (pendingIosSendTimeoutRef.current) {
      clearTimeout(pendingIosSendTimeoutRef.current)
      pendingIosSendTimeoutRef.current = undefined
    }
  }, [])

  const sendChatMessages = useCallback(
    (
      contents: Array.NonEmptyReadonlyArray<{text: string; image?: UriString}>
    ) => {
      const time = unixMillisecondsNow()
      const messages = Array.map(
        contents,
        ({text, image}, index): ChatMessage => ({
          text,
          image,
          myVersion: version,
          time,
          uuid: generateChatMessageId(),
          repliedTo:
            replyToMessage && index === 0
              ? {
                  text: truncate(replyToMessage.message.text, 100, '...'),
                  messageAuthor:
                    replyToMessage.state === 'received' ? 'them' : 'me',
                  imageAttachment: replyToMessage.message.imageAttachment,
                }
              : undefined,
          messageType: 'MESSAGE',
          senderPublicKey: session.privateKey.publicKeyPemBase64,
        })
      )
      setReplyToMessage(undefined)

      sendMessages(messages)
      void checkNotificationsAndAskIfPossible()()
    },
    [
      replyToMessage,
      session.privateKey.publicKeyPemBase64,
      setReplyToMessage,
      sendMessages,
      checkNotificationsAndAskIfPossible,
    ]
  )

  const hasDraftToSend = useCallback(
    (): boolean =>
      !!latestValueRef.current.trim() ||
      Array.isNonEmptyReadonlyArray(store.get(selectedImagesAtom)),
    [selectedImagesAtom, store]
  )

  const sendDraftImmediately = useCallback(() => {
    const text = latestValueRef.current
    const contents = Array.appendAll(
      Array.map(store.get(selectedImagesAtom), ({uri}) => ({
        text: '',
        image: uri,
      })),
      text.trim() ? [{text}] : []
    )
    if (!Array.isNonEmptyReadonlyArray(contents)) return

    clearTextInput()
    store.set(selectedImagesAtom, [])
    sendChatMessages(contents)
  }, [clearTextInput, selectedImagesAtom, sendChatMessages, store])

  const openAttachImageMenu = useCallback(() => {
    if (store.get(selectedImagesAtom).length >= MAX_SELECTED_IMAGES) {
      setToastNotification(
        t('messages.imagesLimit', {count: MAX_SELECTED_IMAGES})
      )
      return
    }
    attachButtonRef.current?.measureInWindow((x, y, width, height) => {
      setAttachImageMenuAnchor({x, y, width, height})
    })
  }, [
    selectedImagesAtom,
    setAttachImageMenuAnchor,
    setToastNotification,
    store,
    t,
  ])

  const sendLatestText = useCallback(() => {
    clearPendingIosSendTimeout()
    pendingIosSendRef.current = false
    sendDraftImmediately()
  }, [clearPendingIosSendTimeout, sendDraftImmediately])

  const scheduleIosSend = useCallback(
    (delayMs: number) => {
      clearPendingIosSendTimeout()
      pendingIosSendTimeoutRef.current = setTimeout(sendLatestText, delayMs)
    },
    [clearPendingIosSendTimeout, sendLatestText]
  )

  const handleChangeText = useCallback(
    (text: string) => {
      latestValueRef.current = text
      setValue(text)

      if (pendingIosSendRef.current) {
        scheduleIosSend(0)
      }
    },
    [scheduleIosSend]
  )

  const sendDraft = useCallback(() => {
    if (!hasDraftToSend() || pendingIosSendRef.current) return

    if (Platform.OS === 'ios') {
      pendingIosSendRef.current = true
      scheduleIosSend(iosAutocorrectCommitDelayMs)
      return
    }

    sendDraftImmediately()
  }, [hasDraftToSend, scheduleIosSend, sendDraftImmediately])

  useEffect(() => clearPendingIosSendTimeout, [clearPendingIosSendTimeout])

  const sendPlan = useCallback(() => {
    const isTypingPlan = store.get(isTypingPlanAtom)
    const areWordsOutdated = store.get(areWordsOutdatedAtom)
    const saysMore =
      store.get(typedAtom).saysMore || store.get(isWhenUnfinishedAtom)
    Keyboard.dismiss()
    // The words stay in the message box until the plan is delivered
    sendReply().pipe(
      Effect.tap((sent) => {
        if (!sent || !isTypingPlan) return
        // The plan was changed by tapping, so what else they say is up to them
        if (areWordsOutdated && saysMore) {
          store.set(isPlainTextAtom, true)
          return
        }
        if (areWordsOutdated) clearTextInput()
        sendDraftImmediately()
      }),
      Effect.runFork
    )
  }, [
    areWordsOutdatedAtom,
    clearTextInput,
    isPlainTextAtom,
    isTypingPlanAtom,
    isWhenUnfinishedAtom,
    sendDraftImmediately,
    sendReply,
    store,
    typedAtom,
  ])

  const inputStyles = {
    minHeight: 21,
    maxHeight: 110,
    paddingVertical: 0,
    paddingHorizontal: 0,
    color: theme.foregroundPrimary.get(),
    fontFamily: 'TTSatoshi500',
    fontSize: 16,
  }

  return (
    <YStack>
      {isTradePlanActive ? <TradePlanPanel onSend={sendPlan} /> : null}
      {!!replyToMessage && (
        <Animated.View
          entering={SlideInDown.duration(180)}
          exiting={SlideOutDown.duration(180)}
          style={{overflow: 'hidden'}}
        >
          <XStack
            backgroundColor="$backgroundSecondary"
            pt="$3"
            pb="$3"
            px="$6"
            justifyContent="space-between"
            alignItems="center"
            gap="$2"
          >
            <YStack flex={1} gap="$2">
              <ChatImage
                variant="thumbnail"
                image={replyToMessage.message.image}
                imageAttachment={replyToMessage.message.imageAttachment}
              />
              <Typography color="$foregroundSecondary" variant="micro">
                {t('common.replyTo')}
              </Typography>
              <Typography
                color="$foregroundPrimary"
                variant="description"
                marginTop="$1"
              >
                {truncate(replyToMessage.message.text, 100, '...')}
              </Typography>
            </YStack>
            <UiIconButton
              width="$9"
              height="$9"
              borderRadius="$3"
              backgroundColor="transparent"
              onPress={() => {
                setReplyToMessage(undefined)
              }}
            >
              <XmarkCancelClose
                size={20}
                color={theme.foregroundSecondary.get()}
              />
            </UiIconButton>
          </XStack>
        </Animated.View>
      )}
      <XStack
        backgroundColor="$backgroundSecondary"
        gap="$3"
        alignItems="flex-end"
        display={openPad && !hasDraft ? 'none' : 'flex'}
      >
        <YStack
          flex={1}
          my="$3"
          mx="$4"
          borderRadius="$9"
          backgroundColor="$backgroundOnBar"
        >
          {Array.isNonEmptyReadonlyArray(selectedImages) && (
            <SelectedImagesTray
              images={selectedImages}
              onRemove={(image) => {
                setSelectedImages(Array.filter((one) => one !== image))
              }}
            />
          )}
          <XStack alignItems="center" gap="$2" p="$3">
            <View ref={attachButtonRef} collapsable={false}>
              <UiIconButton
                backgroundColor="transparent"
                aria-label={t('messages.attachImages')}
                onPress={openAttachImageMenu}
              >
                <PlusAdd size={24} color={theme.foregroundSecondary.get()} />
              </UiIconButton>
            </View>
            <Stack flex={1} justifyContent="center" pr={hasDraft ? 0 : '$4'}>
              <RNTextInput
                ref={textInputRef}
                nativeID={CHAT_INPUT_NATIVE_ID}
                multiline
                value={value}
                onChangeText={handleChangeText}
                onFocus={() => {
                  setIsFocused(true)
                  setOpenPad(undefined)
                }}
                onBlur={() => {
                  setIsFocused(false)
                }}
                style={inputStyles}
                placeholder={t('messages.typeSomething')}
                placeholderTextColor={theme.foregroundTertiary.get()}
                selectionColor={theme.accentHighlightPrimary.get()}
              />
            </Stack>
            {/* Otherwise the panel has the button that sends */}
            {hasDraft && (!isTypedPlanReady || isSentWithWords) ? (
              <Animated.View entering={ZoomIn}>
                <UiIconButton
                  backgroundColor={
                    isSentWithWords
                      ? '$accentYellowPrimary'
                      : '$accentYellowSecondary'
                  }
                  aria-label={t('common.send')}
                  onPress={isSentWithWords ? sendPlan : sendDraft}
                >
                  <Send
                    size={20}
                    color={
                      isSentWithWords
                        ? theme.black100.get()
                        : theme.accentHighlightPrimary.get()
                    }
                  />
                </UiIconButton>
              </Animated.View>
            ) : null}
          </XStack>
        </YStack>
      </XStack>
    </YStack>
  )
}

export default ChatTextInput
