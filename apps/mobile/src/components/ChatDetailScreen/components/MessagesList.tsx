import {FlashList, type FlashListRef} from '@shopify/flash-list'
import {type ChatMessageId} from '@vexl-next/domain/src/general/messaging'
import {useScreenFooterHeight} from '@vexl-next/ui'
import {useMolecule} from 'bunshi/react'
import {Array, Option, pipe} from 'effect'
import {useAtomValue, useStore, type Atom} from 'jotai'
import React, {useCallback, useLayoutEffect, useMemo, useRef} from 'react'
import {
  useWindowDimensions,
  type LayoutChangeEvent,
  type ScrollViewInstance,
  type ScrollViewProps,
} from 'react-native'
import {
  KeyboardChatScrollView,
  KeyboardGestureArea,
} from 'react-native-keyboard-controller'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {getTokens} from 'tamagui'
import {createIsOtherSideTypingAtom} from '../../../state/chat/atoms/typingIndication'
import atomKeyExtractor from '../../../utils/atomUtils/atomKeyExtractor'
import {runAfterAnimationFrame} from '../../../utils/runAfterAnimationFrames'
import {chatMolecule} from '../atoms'
import findTargetMessageIndex from '../utils/findTargetMessageIndex'
import MessageItem, {type MessagesListItem} from './MessageItem'

export const CHAT_INPUT_NATIVE_ID = 'chat-detail-input'

const maintainVisibleContentPosition = {startRenderingFromBottom: true}

// FlashList types its scroll view as the component instead of its instance.
function getScrollView(
  list: FlashListRef<Atom<MessagesListItem>> | null
): ScrollViewInstance | undefined {
  return list?.getScrollResponder()
}

function renderItem({
  item,
}: {
  item: Atom<MessagesListItem>
}): React.ReactElement | null {
  return <MessageItem itemAtom={item} />
}

function MessagesList({
  targetMessageId,
}: {
  targetMessageId?: ChatMessageId | undefined
}): React.ReactElement {
  const {messagesListAtomAtoms, chatIdAtom} = useMolecule(chatMolecule)
  const dataAtoms = useAtomValue(messagesListAtomAtoms)
  const chatId = useAtomValue(chatIdAtom)
  const isOtherSideTyping = useAtomValue(
    useMemo(() => createIsOtherSideTypingAtom(chatId), [chatId])
  )
  const store = useStore()
  const insets = useSafeAreaInsets()
  const {height: windowHeight} = useWindowDimensions()
  const {footerHeightAtom} = useScreenFooterHeight()
  const footerHeight = useAtomValue(footerHeightAtom)
  const listRef = useRef<FlashListRef<Atom<MessagesListItem>>>(null)
  const isEndVisibleRef = useRef(true)
  const isFollowingEndRef = useRef(false)
  const listHeightRef = useRef(0)
  const contentHeightRef = useRef(0)

  const latestMessage = pipe(
    dataAtoms,
    Array.filterMap((itemAtom) => {
      const item = store.get(itemAtom)
      return item.type === 'message'
        ? Option.some(item.message)
        : item.type === 'tradePlan'
          ? Array.last(item.messages)
          : Option.none()
    }),
    Array.last,
    Option.getOrUndefined
  )
  const latestMessageKey = latestMessage?.message.uuid
  const isLatestMessageMine =
    !!latestMessage && latestMessage.state !== 'received'
  const previousLatestMessageKeyRef = useRef(latestMessageKey)

  // Keeps following the end until the user scrolls, because messages keep
  // growing after they are added, e.g. when an image loads.
  // FlashList's own scrollToEnd ignores the keyboard contentInset
  // added by KeyboardChatScrollView, so scroll the native view instead.
  const scrollToEndIfFollowing = useCallback(() => {
    if (!isFollowingEndRef.current) return
    runAfterAnimationFrame(() => {
      if (!isFollowingEndRef.current) return
      getScrollView(listRef.current)?.scrollToEnd({animated: true})
    })
  }, [])

  // Layout effects run before native layout reports the new content size,
  // so the decision is made while isEndVisibleRef still describes the old content.
  useLayoutEffect(() => {
    if (previousLatestMessageKeyRef.current === latestMessageKey) return
    previousLatestMessageKeyRef.current = latestMessageKey
    if (isLatestMessageMine || isEndVisibleRef.current) {
      isFollowingEndRef.current = true
      scrollToEndIfFollowing()
    }
  }, [isLatestMessageMine, latestMessageKey, scrollToEndIfFollowing])

  useLayoutEffect(() => {
    if (isOtherSideTyping && isEndVisibleRef.current) {
      isFollowingEndRef.current = true
    }
  }, [isOtherSideTyping])

  const stopFollowingEnd = useCallback(() => {
    isFollowingEndRef.current = false
  }, [])

  const onEndVisible = useCallback((visible: boolean) => {
    isEndVisibleRef.current = visible
  }, [])

  // The list ends above the footer, so a growing footer shrinks it from the bottom.
  const keepBottomEdgeWhenShrunk = useCallback((height: number) => {
    const previousHeight = listHeightRef.current
    listHeightRef.current = height
    if (height >= previousHeight) return
    const list = listRef.current
    if (!list) return
    // The last offset is outdated when the list was taller for a moment
    const lastOffset = list.getAbsoluteLastScrollOffset()
    if (
      isEndVisibleRef.current ||
      lastOffset + previousHeight >= Math.floor(contentHeightRef.current)
    ) {
      isFollowingEndRef.current = true
      getScrollView(list)?.scrollToEnd({animated: false})
      return
    }
    getScrollView(list)?.scrollTo({
      y: lastOffset + previousHeight - height,
      animated: false,
    })
  }, [])

  const getItemType = useCallback(
    (itemAtom: Atom<MessagesListItem>): string => {
      const item = store.get(itemAtom)
      return item.type === 'message'
        ? `message-${item.message.message.messageType}`
        : item.type
    },
    [store]
  )

  const onLoad = useCallback(() => {
    if (!targetMessageId) return
    const targetMessageIndex = findTargetMessageIndex({
      messagesList: Array.map(dataAtoms, (itemAtom) => store.get(itemAtom)),
      targetMessageId,
    })
    if (targetMessageIndex === undefined) return

    isFollowingEndRef.current = false
    runAfterAnimationFrame(() => {
      void listRef.current?.scrollToIndex({
        animated: false,
        index: targetMessageIndex,
        viewPosition: 0.5,
      })
    })
  }, [dataAtoms, store, targetMessageId])

  const renderScrollComponent = useCallback(
    (props: ScrollViewProps) => (
      <KeyboardChatScrollView
        {...props}
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="interactive"
        offset={insets.bottom}
        onEndVisible={onEndVisible}
        onLayout={(event: LayoutChangeEvent) => {
          props.onLayout?.(event)
          keepBottomEdgeWhenShrunk(event.nativeEvent.layout.height)
        }}
        onContentSizeChange={(width, height) => {
          props.onContentSizeChange?.(width, height)
          contentHeightRef.current = height
          scrollToEndIfFollowing()
        }}
      />
    ),
    [
      insets.bottom,
      keepBottomEdgeWhenShrunk,
      onEndVisible,
      scrollToEndIfFollowing,
    ]
  )

  return (
    <KeyboardGestureArea
      interpolator="ios"
      offset={footerHeight}
      style={{flex: 1}}
      textInputNativeID={CHAT_INPUT_NATIVE_ID}
    >
      <FlashList
        ref={listRef}
        contentContainerStyle={{paddingBottom: getTokens().space.$5.val}}
        data={dataAtoms}
        drawDistance={windowHeight}
        getItemType={getItemType}
        keyExtractor={atomKeyExtractor}
        maintainVisibleContentPosition={maintainVisibleContentPosition}
        onLoad={onLoad}
        onCommitLayoutEffect={scrollToEndIfFollowing}
        onScrollBeginDrag={stopFollowingEnd}
        renderItem={renderItem}
        renderScrollComponent={renderScrollComponent}
        // FlashList bottom-aligns short lists to its own height, so it must not reach under the footer.
        style={{marginBottom: footerHeight}}
      />
    </KeyboardGestureArea>
  )
}

export default MessagesList
