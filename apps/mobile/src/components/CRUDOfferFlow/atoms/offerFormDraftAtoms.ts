import {map} from 'effect/Record'
import {atom, type Atom, type PrimitiveAtom, type WritableAtom} from 'jotai'
import {type EditableOfferField} from '../offerSetupSteps'
import {
  copyOfferFieldGroup,
  offerFieldGroupChanged,
  offerFieldGroups,
} from './offerFormFieldGroups'
import {type OfferFormState} from './offerFormState'

export interface OfferFormDraftAtoms {
  readonly commitFieldChangesActionAtom: WritableAtom<
    null,
    [EditableOfferField],
    void
  >
  readonly discardFieldChangesActionAtom: WritableAtom<
    null,
    [EditableOfferField],
    void
  >
  readonly fieldHasUnsavedChangesAtoms: Record<
    EditableOfferField,
    Atom<boolean>
  >
}

// The form components edit workingFormAtom (the draft). Saving a field copies
// just that field's values into committedFormAtom; discarding copies them back
// the other way. Publishing an edited offer reads the committed state only.
export function createOfferFormDraftAtoms({
  workingFormAtom,
  committedFormAtom,
}: {
  workingFormAtom: PrimitiveAtom<OfferFormState>
  committedFormAtom: PrimitiveAtom<OfferFormState>
}): OfferFormDraftAtoms {
  const commitFieldChangesActionAtom = atom(
    null,
    (get, set, field: EditableOfferField) => {
      set(
        committedFormAtom,
        copyOfferFieldGroup(field, get(workingFormAtom), get(committedFormAtom))
      )
    }
  )

  const discardFieldChangesActionAtom = atom(
    null,
    (get, set, field: EditableOfferField) => {
      set(
        workingFormAtom,
        copyOfferFieldGroup(field, get(committedFormAtom), get(workingFormAtom))
      )
    }
  )

  const fieldHasUnsavedChangesAtoms = map(offerFieldGroups, (_, field) =>
    atom((get) =>
      offerFieldGroupChanged(
        field,
        get(workingFormAtom),
        get(committedFormAtom)
      )
    )
  )

  return {
    commitFieldChangesActionAtom,
    discardFieldChangesActionAtom,
    fieldHasUnsavedChangesAtoms,
  }
}
