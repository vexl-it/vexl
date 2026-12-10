import {type PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder/brands'
import {type UnexpectedServerError} from '@vexl-next/domain/src/general/commonErrors'
import {type ServerHashedNumber} from '@vexl-next/domain/src/general/ServerHashedNumber'
import {Context, Effect, Layer, type Option} from 'effect'
import {type UserRecord, type UserRecordId} from './domain'
import {
  createClearVexlNotificationTokenHeldByOtherUsers,
  type ClearVexlNotificationTokenHeldByOtherUsersParams,
} from './queries/createClearVexlNotificationTokenHeldByOtherUsers'
import {createDeleteExtraNumber} from './queries/createDeleteExtraNumber'
import {createDeleteExtraNumberOfUser} from './queries/createDeleteExtraNumberOfUser'
import {createDeleteExtraNumbersOfUser} from './queries/createDeleteExtraNumbersOfUser'
import {createDeleteUserByPublicKeyAndHash} from './queries/createDeleteUserByPublicKeyAndHash'
import {createFindExtraNumbersOfUser} from './queries/createFindExtraNumbersOfUser'
import {createFindUserByExtraNumber} from './queries/createFindUserByExtraNumber'
import {createFindUserByHash} from './queries/createFindUserByHash'
import {createFindUserbyPublicKeyAndHash} from './queries/createFindUserByPublicKeyAndHash'
import {
  createFindUsersToNotifyAboutInactivity,
  type FindUsersToNotifyAboutInactivityParams,
  type UserToNotifyAboutInactivity,
} from './queries/createFindUsersToNotifyAboutInactivity'
import {
  createFindVexlNotificationTokensForNewContentNotification,
  type NewContentNotificationResults,
} from './queries/createFindVexlNotificationTokensForNewContentNotification'
import {
  createFindVexlNotificationTokensOfUsersWhoDirectlyImportedHash,
  type FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams,
  type FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashResult,
} from './queries/createFindVexlNotificationTokensOfUsersWhoDirectlyImportedHash'
import {
  createFindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContact,
  type FindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContactParams,
  type FindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContactResult,
} from './queries/createFindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContact'
import {
  createInsertExtraNumber,
  type ExtraNumberParams,
} from './queries/createInsertExtraNumber'
import {
  createInsertUser,
  type CreateUserParams,
} from './queries/createInsertUser'
import {
  createUpdateAppSourceForUser,
  type UpdateAppSourceForUserParams,
} from './queries/createUpdateAppSourceForUser'
import {
  createUpdateInactivityNotificationSent,
  type UpdateInactivityNotificationSentParams,
} from './queries/createUpdateInactivityNotificationSent'
import {
  createUpdateLoginSessionId,
  type UpdateLoginSessionIdParams,
} from './queries/createUpdateLoginSessionId'
import {
  createUpdatePublicKeyV2,
  type UpdatePublicKeyV2Params,
} from './queries/createUpdatePublicKeyV2'
import {
  createUpdateRefreshUser,
  type UpdateRefreshUserParams,
} from './queries/createUpdateRefreshUser'
import {
  createUpdateUserInitialImportDone,
  type UpdateUserInitialImportDoneParams,
} from './queries/createUpdateUserInitialImportDone'

export interface UserDbOperations {
  clearVexlNotificationTokenHeldByOtherUsers: (
    args: ClearVexlNotificationTokenHeldByOtherUsersParams
  ) => Effect.Effect<void, UnexpectedServerError>

  insertUser: (
    args: CreateUserParams
  ) => Effect.Effect<UserRecord, UnexpectedServerError>

  findUserByHash: (
    hash: ServerHashedNumber
  ) => Effect.Effect<Option.Option<UserRecord>, UnexpectedServerError>

  findUserByExtraNumber: (
    hash: ServerHashedNumber
  ) => Effect.Effect<Option.Option<UserRecord>, UnexpectedServerError>

  findExtraNumbersOfUser: (
    userId: UserRecordId
  ) => Effect.Effect<readonly ServerHashedNumber[], UnexpectedServerError>

  insertExtraNumber: (
    args: ExtraNumberParams
  ) => Effect.Effect<void, UnexpectedServerError>

  deleteExtraNumber: (
    hash: ServerHashedNumber
  ) => Effect.Effect<void, UnexpectedServerError>

  deleteExtraNumberOfUser: (
    args: ExtraNumberParams
  ) => Effect.Effect<void, UnexpectedServerError>

  deleteExtraNumbersOfUser: (
    userId: UserRecordId
  ) => Effect.Effect<void, UnexpectedServerError>

  findUserByPublicKeyAndHash: (args: {
    hash: ServerHashedNumber
    publicKey: PublicKeyPemBase64
  }) => Effect.Effect<Option.Option<UserRecord>, UnexpectedServerError>

  findVexlNotificationTokensOfUsersWhoDirectlyImportedHash: (
    args: FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashParams
  ) => Effect.Effect<
    readonly FindVexlNotificationTokensOfUsersWhoDirectlyImportedHashResult[],
    UnexpectedServerError
  >

  findVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContact: (
    args: FindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContactParams
  ) => Effect.Effect<
    readonly FindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContactResult[],
    UnexpectedServerError
  >

  findUsersToNotifyAboutInactivity: (
    args: FindUsersToNotifyAboutInactivityParams
  ) => Effect.Effect<
    readonly UserToNotifyAboutInactivity[],
    UnexpectedServerError
  >

  updateInactivityNotificationSent: (
    args: UpdateInactivityNotificationSentParams
  ) => Effect.Effect<void, UnexpectedServerError>

  findVexlNotificationTokensForNewContentNotification: (
    beforeRefreshetAt: Date
  ) => Effect.Effect<
    readonly NewContentNotificationResults[],
    UnexpectedServerError
  >

  deleteUserByPublicKeyAndHash: (args: {
    publicKey: PublicKeyPemBase64
    hash: ServerHashedNumber
  }) => Effect.Effect<void, UnexpectedServerError>

  updateRefreshUser: (
    args: UpdateRefreshUserParams
  ) => Effect.Effect<void, UnexpectedServerError>

  updateLoginSessionId: (
    args: UpdateLoginSessionIdParams
  ) => Effect.Effect<void, UnexpectedServerError>

  updateUserInitialImportDone: (
    args: UpdateUserInitialImportDoneParams
  ) => Effect.Effect<void, UnexpectedServerError>

  updateAppSourceForUser: (
    args: UpdateAppSourceForUserParams
  ) => Effect.Effect<void, UnexpectedServerError>

  updatePublicKeyV2: (
    args: UpdatePublicKeyV2Params
  ) => Effect.Effect<void, UnexpectedServerError>
}

export class UserDbService extends Context.Tag('UserDbService')<
  UserDbService,
  UserDbOperations
>() {
  static readonly Live = Layer.effect(
    UserDbService,
    Effect.gen(function* (_) {
      const clearVexlNotificationTokenHeldByOtherUsers = yield* _(
        createClearVexlNotificationTokenHeldByOtherUsers
      )
      const insertUser = yield* _(createInsertUser)
      const findUserByHash = yield* _(createFindUserByHash)
      const findUserByPublicKeyAndHash = yield* _(
        createFindUserbyPublicKeyAndHash
      )
      const findUserByExtraNumber = yield* _(createFindUserByExtraNumber)
      const findExtraNumbersOfUser = yield* _(createFindExtraNumbersOfUser)
      const insertExtraNumber = yield* _(createInsertExtraNumber)
      const deleteExtraNumber = yield* _(createDeleteExtraNumber)
      const deleteExtraNumberOfUser = yield* _(createDeleteExtraNumberOfUser)
      const deleteExtraNumbersOfUser = yield* _(createDeleteExtraNumbersOfUser)
      const deleteUserByPublicKeyAndHash = yield* _(
        createDeleteUserByPublicKeyAndHash
      )
      const updateRefreshUser = yield* _(createUpdateRefreshUser)
      const updateLoginSessionId = yield* _(createUpdateLoginSessionId)

      const findVexlNotificationTokensOfUsersWhoDirectlyImportedHash = yield* _(
        createFindVexlNotificationTokensOfUsersWhoDirectlyImportedHash
      )
      const findVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContact =
        yield* _(
          createFindVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContact
        )

      const findUsersToNotifyAboutInactivity = yield* _(
        createFindUsersToNotifyAboutInactivity
      )

      const updateInactivityNotificationSent = yield* _(
        createUpdateInactivityNotificationSent
      )

      const findVexlNotificationTokensForNewContentNotification = yield* _(
        createFindVexlNotificationTokensForNewContentNotification
      )

      const updateUserInitialImportDone = yield* _(
        createUpdateUserInitialImportDone
      )

      const updateAppSourceForUser = yield* _(createUpdateAppSourceForUser)
      const updatePublicKeyV2 = yield* _(createUpdatePublicKeyV2)

      return {
        clearVexlNotificationTokenHeldByOtherUsers,
        insertUser,
        findUserByHash,
        findUserByPublicKeyAndHash,
        findUserByExtraNumber,
        findExtraNumbersOfUser,
        insertExtraNumber,
        deleteExtraNumber,
        deleteExtraNumberOfUser,
        deleteExtraNumbersOfUser,
        deleteUserByPublicKeyAndHash,
        updateRefreshUser,
        updateLoginSessionId,
        findVexlNotificationTokensOfUsersWhoDirectlyImportedHash,
        findVexlNotificationTokensOfUsersWhoHaveHashAsSecondLevelContact,
        findUsersToNotifyAboutInactivity,
        updateInactivityNotificationSent,
        findVexlNotificationTokensForNewContentNotification,
        updateUserInitialImportDone,
        updateAppSourceForUser,
        updatePublicKeyV2,
      }
    })
  )
}
