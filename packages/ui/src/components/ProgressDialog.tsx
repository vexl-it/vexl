import {Array} from 'effect'
import React, {useEffect, useLayoutEffect, useRef, useState} from 'react'
import {type View} from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import {styled, useTheme} from 'tamagui'
import {headingFont, typographyVariantStyles} from '../config/fonts'
import {Stack, XStack, YStack} from '../primitives'
import {Dialog} from './Dialog'
import {Loader} from './Loader'
import {Typography} from './Typography'

export type ProgressIndication =
  | {type: 'intermediate'}
  | {type: 'loader'}
  | {type: 'progress'; percentage: number}
  | {type: 'done'}
  | {type: 'hidden'}

type VisibleProgressIndication = Exclude<ProgressIndication, {type: 'hidden'}>

export interface ProgressDialogProps {
  readonly belowProgressLeft?: string
  readonly belowProgressRight?: string
  readonly bottomText?:
    | string
    | {readonly messages: readonly string[]; readonly activeIndex: number}
  readonly indicateProgress: ProgressIndication
  readonly onHidden?: () => void
  readonly title: string
  readonly visible: boolean
}

const ProgressFill = styled(Stack, {
  name: 'ProgressFill',
  position: 'absolute',
  left: 0,
  top: 0,
  bottom: 0,
  backgroundColor: '$foregroundPrimary',
  borderRadius: '$11',
})

const AnimatedProgressFill = Animated.createAnimatedComponent(ProgressFill)

const ProgressTrack = styled(XStack, {
  name: 'ProgressTrack',
  position: 'relative',
  width: '100%',
  height: 4,
  borderRadius: '$11',
  backgroundColor: '$backgroundTertiary',
  overflow: 'hidden',
})

const UNBOUNDED_WIDTH = 10_000

// Chinese and Japanese have no spaces and wrap after any character.
function oneWordPerLine(title: string): string {
  return title.replace(/\s+|([\u3040-\u9fff])/g, '$1\n')
}

function percentageFromIndicateProgress(
  indicateProgress: VisibleProgressIndication
): number {
  if (indicateProgress.type === 'intermediate') return 0
  if (indicateProgress.type === 'loader') return 0
  if (indicateProgress.type === 'done') return 100
  return indicateProgress.percentage
}

function IndeterminateProgressBar(): React.JSX.Element {
  const [trackWidth, setTrackWidth] = useState(0)
  const position = useSharedValue(0)

  useEffect(() => {
    position.value = withRepeat(
      withTiming(1, {duration: 1200, easing: Easing.linear}),
      -1
    )

    return () => {
      cancelAnimation(position)
    }
  }, [position])

  const animatedStyle = useAnimatedStyle(() => {
    const fillWidth = trackWidth * 0.35

    return {
      width: fillWidth,
      transform: [
        {
          translateX: position.value * (trackWidth + fillWidth) - fillWidth,
        },
      ],
    }
  })

  return (
    <ProgressTrack
      onLayout={(e) => {
        setTrackWidth(e.nativeEvent.layout.width)
      }}
    >
      <AnimatedProgressFill style={animatedStyle} />
    </ProgressTrack>
  )
}

function ProgressLabels({
  belowProgressLeft,
  belowProgressRight,
}: {
  readonly belowProgressLeft?: string
  readonly belowProgressRight?: string
}): React.JSX.Element {
  return (
    <XStack alignItems="center" justifyContent="space-between" gap="$2">
      <Typography
        variant="descriptionBold"
        color="$foregroundPrimary"
        flexShrink={0}
      >
        {belowProgressLeft ?? ''}
      </Typography>
      <Typography
        variant="description"
        color="$foregroundSecondary"
        ellipsizeMode="tail"
        flexShrink={1}
        minWidth={0}
        numberOfLines={2}
        textAlign="right"
      >
        {/* Blank text keeps the row height, so a late label can't move the dialog. */}
        {belowProgressRight ?? ' '}
      </Typography>
    </XStack>
  )
}

function ProgressIndicator({
  belowProgressLeft,
  belowProgressRight,
  indicateProgress,
}: Pick<ProgressDialogProps, 'belowProgressLeft' | 'belowProgressRight'> & {
  readonly indicateProgress: VisibleProgressIndication
}): React.JSX.Element {
  const theme = useTheme()
  const [trackWidth, setTrackWidth] = useState(0)
  const percentage = percentageFromIndicateProgress(indicateProgress)
  const progress = useSharedValue(percentage)
  const previousPercentage = useRef(percentage)

  useEffect(() => {
    if (percentage < previousPercentage.current) {
      progress.value = percentage
    } else {
      progress.value = withTiming(percentage)
    }
    previousPercentage.current = percentage
  }, [percentage, progress])

  const animatedStyle = useAnimatedStyle(() => ({
    width: (progress.value * trackWidth) / 100,
  }))

  if (indicateProgress.type === 'loader') {
    return (
      <YStack alignItems="center" justifyContent="center" height="$5">
        <Loader size="medium" color={theme.foregroundPrimary.get()} />
      </YStack>
    )
  }

  if (indicateProgress.type === 'intermediate') {
    return (
      <YStack gap="$3">
        <IndeterminateProgressBar />
        <ProgressLabels
          belowProgressLeft={belowProgressLeft}
          belowProgressRight={belowProgressRight}
        />
      </YStack>
    )
  }

  return (
    <YStack gap="$3">
      <ProgressTrack
        onLayout={(e) => {
          setTrackWidth(e.nativeEvent.layout.width)
        }}
      >
        <AnimatedProgressFill style={animatedStyle} />
      </ProgressTrack>
      <ProgressLabels
        belowProgressLeft={belowProgressLeft}
        belowProgressRight={belowProgressRight}
      />
    </YStack>
  )
}

/**
 * Native text splits a word that is wider than the line. Keep the heading small
 * enough for its longest word, whatever the language, font size and screen.
 */
function ProgressTitle({title}: {readonly title: string}): React.JSX.Element {
  const longestWordRef = useRef<View>(null)
  const [longestWordWidth, setLongestWordWidth] = useState(0)
  const [lineWidth, setLineWidth] = useState(0)

  // Measured before paint, because slow work can follow a title change.
  useLayoutEffect(() => {
    longestWordRef.current?.measure((_x, _y, width) => {
      setLongestWordWidth(width)
    })
  }, [title])

  // Android rounds font sizes up to whole pixels, hence the 2% reserve.
  const maxScale =
    lineWidth > 0 && longestWordWidth > 0
      ? (lineWidth * 0.98) / longestWordWidth
      : undefined
  const shrink = Math.min(1, maxScale ?? 1)

  return (
    <Stack
      onLayout={(e) => {
        setLineWidth(e.nativeEvent.layout.width)
      }}
    >
      <Stack
        aria-hidden
        position="absolute"
        width={UNBOUNDED_WIDTH}
        alignItems="flex-start"
        opacity={0}
        pointerEvents="none"
      >
        <Stack ref={longestWordRef} collapsable={false}>
          <Typography
            variant="heading2"
            fontWeight="700"
            color="$foregroundPrimary"
            allowFontScaling={false}
          >
            {oneWordPerLine(title)}
          </Typography>
        </Stack>
      </Stack>
      <Typography
        variant="heading2"
        fontWeight="700"
        color="$foregroundPrimary"
        fontSize={headingFont.size[5] * shrink}
        lineHeight={typographyVariantStyles.heading2.lineHeight * shrink}
        maxFontSizeMultiplier={
          maxScale === undefined ? undefined : Math.max(1, maxScale)
        }
      >
        {title}
      </Typography>
    </Stack>
  )
}

function ProgressMessage({
  active,
  text,
}: {
  readonly active: boolean
  readonly text: string
}): React.JSX.Element {
  const opacity = useSharedValue(active ? 1 : 0)
  useEffect(() => {
    opacity.value = withTiming(active ? 1 : 0, {duration: 300})
  }, [active, opacity])
  const style = useAnimatedStyle(() => ({opacity: opacity.value}))

  // Overlap the messages in one row. The tallest translation sets the
  // height, including when the user has increased the system font size.
  return (
    <Animated.View
      aria-hidden={!active}
      style={[{width: '100%', marginRight: '-100%'}, style]}
    >
      <Typography variant="paragraphSmall" color="$foregroundSecondary">
        {text}
      </Typography>
    </Animated.View>
  )
}

export function ProgressDialog({
  belowProgressLeft,
  belowProgressRight,
  bottomText,
  indicateProgress,
  onHidden,
  title,
  visible,
}: ProgressDialogProps): React.JSX.Element {
  return (
    <Dialog visible={visible} onHidden={onHidden}>
      <ProgressTitle title={title} />
      {indicateProgress.type === 'hidden' ? null : (
        <ProgressIndicator
          belowProgressLeft={belowProgressLeft}
          belowProgressRight={belowProgressRight}
          indicateProgress={indicateProgress}
        />
      )}
      {typeof bottomText === 'object' ? (
        <XStack>
          {Array.map(bottomText.messages, (text, index) => (
            <ProgressMessage
              key={index}
              text={text}
              active={index === bottomText.activeIndex}
            />
          ))}
        </XStack>
      ) : bottomText ? (
        <Typography variant="paragraphSmall" color="$foregroundSecondary">
          {bottomText}
        </Typography>
      ) : null}
    </Dialog>
  )
}
