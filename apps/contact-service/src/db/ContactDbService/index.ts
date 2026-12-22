import {type UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Context, Effect, Layer} from 'effect'
import {type ContactRecord} from './domain'
import {
  createDeleteContact,
  type DeleteContactParams,
} from './queries/createDeleteContact'
import {createDeleteContactsByHashFrom} from './queries/createDeleteContactsByHashFrom'
import {
  createFindCommonFriendsByOwnerHashAndPublicKeysPaginated,
  type FindCommonFriendsPaginatedParams,
  type FindCommonFriendsPaginatedResult,
} from './queries/createFindCommonFriendsByOwnerHashAndPublicKeysPaginated'
import {createFindContactsByHashFrom} from './queries/createFindContactsByHashFrom'
import {
  createFindFirstLevelContactsPublicKeysByHashFromPaginated,
  type FindFirstLevelContactsPublicKeysByHashFromPaginatedParams,
  type FindFirstLevelContactsPublicKeysByHashFromPaginatedResult,
} from './queries/createFindFirstLevelContactsPublicKeysByHashFromPaginated'
import {
  createFindSecondLevelContactsPublicKeysByHashFromPaginated,
  type FindSecondLevelContactsPublicKeysByHashFromPaginatedParams,
  type FindSecondLevelContactsPublicKeysByHashFromPaginatedResult,
} from './queries/createFindSecondLevelContactsPublicKeysByHashFromPaginated'
import {createLockContactsByHashFrom} from './queries/createLockContactsByHashFrom'
import {
  createInsertContact,
  type InsertContactParams,
} from './queries/createSaveContact'

export interface ContactDbOperations {
  deleteContact: (
    args: DeleteContactParams
  ) => Effect.Effect<void, UnexpectedServerError>

  deleteContactsByHashFrom: (
    hash: ServerHashedNumber
  ) => Effect.Effect<void, UnexpectedServerError>

  findContactsByHashFrom: (
    hash: ServerHashedNumber
  ) => Effect.Effect<readonly ContactRecord[], UnexpectedServerError>

  insertContact: (
    contact: InsertContactParams
  ) => Effect.Effect<void, UnexpectedServerError>

  /**
   * Makes other transactions locking the same hash wait until the surrounding
   * transaction ends.
   */
  lockContactsByHashFrom: (
    hash: ServerHashedNumber
  ) => Effect.Effect<void, UnexpectedServerError>

  findFirstLevelContactsPublicKeysByHashFromPaginated: (
    args: FindFirstLevelContactsPublicKeysByHashFromPaginatedParams
  ) => Effect.Effect<
    readonly FindFirstLevelContactsPublicKeysByHashFromPaginatedResult[],
    UnexpectedServerError
  >

  findSecondLevelContactsPublicKeysByHashFromPaginated: (
    args: FindSecondLevelContactsPublicKeysByHashFromPaginatedParams
  ) => Effect.Effect<
    readonly FindSecondLevelContactsPublicKeysByHashFromPaginatedResult[],
    UnexpectedServerError
  >

  findCommonFriendsPaginated: (
    args: FindCommonFriendsPaginatedParams
  ) => Effect.Effect<
    readonly FindCommonFriendsPaginatedResult[],
    UnexpectedServerError
  >
}

export class ContactDbService extends Context.Tag('ContactDbService')<
  ContactDbService,
  ContactDbOperations
>() {
  static readonly Live = Layer.effect(
    ContactDbService,
    Effect.gen(function* (_) {
      const deleteContact = yield* _(createDeleteContact)
      const deleteContactsByHashFrom = yield* _(createDeleteContactsByHashFrom)
      const findContactsByHashFrom = yield* _(createFindContactsByHashFrom)
      const insertContact = yield* _(createInsertContact)
      const lockContactsByHashFrom = yield* _(createLockContactsByHashFrom)
      const findFirstLevelContactsPublicKeysByHashFromPaginated = yield* _(
        createFindFirstLevelContactsPublicKeysByHashFromPaginated
      )
      const findSecondLevelContactsPublicKeysByHashFromPaginated = yield* _(
        createFindSecondLevelContactsPublicKeysByHashFromPaginated
      )
      const findCommonFriendsPaginated = yield* _(
        createFindCommonFriendsByOwnerHashAndPublicKeysPaginated
      )

      return {
        deleteContact,
        deleteContactsByHashFrom,
        findContactsByHashFrom,
        insertContact,
        lockContactsByHashFrom,
        findFirstLevelContactsPublicKeysByHashFromPaginated,
        findSecondLevelContactsPublicKeysByHashFromPaginated,
        findCommonFriendsPaginated,
      }
    })
  )
}
