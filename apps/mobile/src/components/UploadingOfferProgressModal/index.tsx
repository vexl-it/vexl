import {ProgressDialog} from '@vexl-next/ui'
import {useAtomValue, useSetAtom} from 'jotai'
import React, {useCallback, useEffect, useState} from 'react'
import {Theme, useThemeName} from 'tamagui'
import {
  progressModalNativeModalUpAtom,
  uploadingProgressModalDataAtom,
} from './atoms'
import {startProgressMessages, type ProgressMessage} from './progressMessages'

function UploadingOfferProgressModal(): React.JSX.Element {
  const data = useAtomValue(uploadingProgressModalDataAtom)
  const setNativeModalUp = useSetAtom(progressModalNativeModalUpAtom)
  const shown = data.mode === 'shown'
  const themeName = useThemeName()
  const [appearance, setAppearance] = useState({shown, themeName})

  // Clearing account preferences must not change a dialog already on screen.
  if (appearance.shown !== shown) {
    setAppearance({
      shown,
      themeName: shown ? themeName : appearance.themeName,
    })
  }

  useEffect(() => {
    if (shown) setNativeModalUp(true)
  }, [shown, setNativeModalUp])

  const handleHidden = useCallback(() => {
    setNativeModalUp(false)
  }, [setNativeModalUp])
  const dialogData = data.mode === 'shown' ? data : undefined
  const bottomText = dialogData?.bottomText
  const messages = typeof bottomText === 'object' ? bottomText : undefined
  const [message, setMessage] = useState<ProgressMessage>()

  useEffect(() => {
    if (messages) return startProgressMessages(messages, setMessage)
    setMessage(undefined)
    return undefined
  }, [messages])

  return (
    <Theme name={appearance.themeName}>
      <ProgressDialog
        title={dialogData?.title ?? ''}
        bottomText={
          typeof bottomText === 'object'
            ? {messages: bottomText, activeIndex: message?.activeIndex ?? 0}
            : bottomText
        }
        belowProgressLeft={dialogData?.belowProgressLeft}
        belowProgressRight={
          messages ? message?.elapsed : dialogData?.belowProgressRight
        }
        indicateProgress={dialogData?.indicateProgress ?? {type: 'done'}}
        visible={shown}
        onHidden={handleHidden}
      />
    </Theme>
  )
}

export default UploadingOfferProgressModal
