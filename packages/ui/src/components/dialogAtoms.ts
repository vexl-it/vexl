import {Effect} from 'effect'
import {atom, type Atom, type WritableAtom} from 'jotai'
import type React from 'react'
import type {ButtonVariant} from './Button'

export interface DialogAtomConfig {
  readonly title?: string
  readonly subtitle?: string
  readonly children?: React.ReactNode
  readonly positiveButtonText?: string
  readonly positiveButtonDisabledAtom?: Atom<boolean>
  readonly positiveButtonVariant?: ButtonVariant
  readonly negativeButtonText?: string
  readonly negativeButtonVariant?: ButtonVariant
  readonly dismissLabel?: string
  readonly disableClose?: boolean
  /**
   * Dialogs avoid the keyboard by default. Set to false when the dialog should
   * keep its original modal layout.
   */
  readonly avoidKeyboard?: boolean
}

type DialogChoice = 'positive' | 'negative' | 'dismissed'

export interface DialogAtomInternalState extends DialogAtomConfig {
  readonly closeWithResult: (choice: DialogChoice) => void
  readonly resolveAfterHidden: () => void
}

export type DialogAtom<Result = boolean> = WritableAtom<
  DialogAtomInternalState | null,
  [config: DialogAtomConfig | null],
  Effect.Effect<Result>
>

export function createChoiceDialogAtom(): DialogAtom<DialogChoice> {
  const stateAtom = atom<DialogAtomInternalState | null>(null)

  return atom(
    (get) => get(stateAtom),
    (
      get,
      set,
      config: DialogAtomConfig | null
    ): Effect.Effect<DialogChoice> => {
      const existing = get(stateAtom)
      existing?.closeWithResult('dismissed')

      if (config == null) {
        set(stateAtom, null)
        return Effect.succeed('dismissed')
      }

      return Effect.async<DialogChoice>((resolve) => {
        let result: DialogChoice | undefined
        let resolved = false

        function resolveAfterHidden(): void {
          if (resolved) return

          resolved = true
          resolve(Effect.succeed(result ?? 'dismissed'))
        }

        function closeWithResult(choice: DialogChoice): void {
          if (result !== undefined) return

          result = choice
          set(stateAtom, null)
        }

        set(stateAtom, {
          ...config,
          closeWithResult,
          resolveAfterHidden,
        })
      })
    }
  )
}

export function createDialogAtom(
  choiceAtom = createChoiceDialogAtom()
): DialogAtom {
  return atom(
    (get) => get(choiceAtom),
    (_get, set, config: DialogAtomConfig | null) =>
      Effect.map(set(choiceAtom, config), (choice) => choice === 'positive')
  )
}
