import {FilterTag} from '@vexl-next/ui'
import React from 'react'
import {ScrollView} from 'react-native'
import {XStack} from 'tamagui'

/** The panel has the color of an ordinary filter tag, so tags stand out in white. */
export function PlanChip({
  selected = false,
  ...props
}: React.ComponentProps<typeof FilterTag>): React.ReactElement {
  return (
    <FilterTag
      selected={selected}
      aria-selected={selected}
      {...(selected ? {} : {backgroundColor: '$backgroundOnBar'})}
      {...props}
    />
  )
}

export function ChipScroll({
  children,
  scrollRef,
}: {
  readonly children: React.ReactNode
  readonly scrollRef?: React.Ref<React.ComponentRef<typeof ScrollView>>
}): React.ReactElement {
  return (
    <ScrollView
      ref={scrollRef}
      horizontal
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
    >
      <XStack gap="$3" px="$5">
        {children}
      </XStack>
    </ScrollView>
  )
}

export function ChipWrap({
  children,
}: {
  readonly children: React.ReactNode
}): React.ReactElement {
  return (
    <XStack flexWrap="wrap" gap="$3" px="$5">
      {children}
    </XStack>
  )
}
