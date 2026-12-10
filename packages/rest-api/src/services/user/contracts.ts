import {PublicKeyPemBase64} from '@vexl-next/cryptography/src/KeyHolder'
import {
  KeyPairV2,
  PublicKeyV2,
} from '@vexl-next/cryptography/src/KeyHolder/brandsV2'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {HashedPhoneNumber} from '@vexl-next/domain/src/general/HashedPhoneNumber.brand'
import {
  LoginChallengeClientSignature,
  LoginChallengeRequestEncoded,
  LoginChallengeServerSignature,
} from '@vexl-next/domain/src/general/loginChallenge'
import {ShortLivedTokenForAddingExtraPhoneNumber} from '@vexl-next/domain/src/general/ShortLivedTokenForAddingExtraPhoneNumber'
import {ShortLivedTokenForErasingUserOnContactService} from '@vexl-next/domain/src/general/ShortLivedTokenForErasingUserOnContactService'
import {IsoDatetimeString} from '@vexl-next/domain/src/utility/IsoDatetimeString.brand'
import {UnixMilliseconds} from '@vexl-next/domain/src/utility/UnixMilliseconds.brand'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {
  CryptoBoxCypher,
  CryptoBoxSignature,
} from '@vexl-next/generic-utils/src/effect-helpers/crypto'
import {EcdsaSignature} from '@vexl-next/generic-utils/src/effect-helpers/EcdsaSignature.brand'
import {Schema} from 'effect'
import {VexlAuthHeader} from '../../VexlAuthHeader'
export interface InvalidPhoneNumber {
  _tag: 'InvalidPhoneNumber'
}

export interface PreviousCodeNotExpired {
  _tag: 'PreviousCodeNotExpired'
}

export interface UserAlreadyExists {
  _tag: 'UserAlreadyExists'
}

export interface ChallengeCouldNotBeGenerated {
  _tag: 'ChallengeCouldNotBeGenerated'
}

export interface VerificationNotFound {
  _tag: 'VerificationNotFound'
}

export interface UserNotFound {
  _tag: 'UserNotFound'
}

export interface SignatureCouldNotBeGenerated {
  _tag: 'SignatureCouldNotBeGenerated'
}

export interface PublicKeyOrHashInvalid {
  _tag: 'PublicKeyOrHashInvalid'
}

export interface RequestCouldNotBeProcessedError {
  _tag: 'RequestCouldNotBeProcessedError'
}

export const GenerateLoginChallengeResponse = Schema.Struct({
  challenge: LoginChallengeRequestEncoded,
  serverSignature: LoginChallengeServerSignature,
})

const CompletedLoginChallenge = Schema.Struct({
  ...GenerateLoginChallengeResponse.fields,
  clientSignature: LoginChallengeClientSignature,
})

export const VerificationId = Schema.Number.pipe(
  Schema.int(),
  Schema.greaterThanOrEqualTo(0),
  Schema.brand('VerificationId')
)
export type VerificationId = Schema.Schema.Type<typeof VerificationId>

export class InvalidVerificationIdError extends Schema.TaggedError<InvalidVerificationIdError>(
  'InvalidVerificationIdError'
)('InvalidVerificationIdError', {
  status: Schema.Literal(400),
  reason: Schema.Literal('Expired', 'InvalidFormat', 'InvalidCypher'),
}) {}

export class PreviousCodeNotExpiredError extends Schema.TaggedError<PreviousCodeNotExpiredError>(
  'PreviousCodeNotExpiredError'
)('PreviousCodeNotExpiredError', {
  code: Schema.Literal('100111'), // TODO deprecated api
  status: Schema.Literal(400),
  reason: Schema.Literal('PreviousCodeNotExpired'),
}) {}

export const PhoneNumberVerificationId = Schema.Int.pipe(
  Schema.greaterThan(0),
  Schema.brand('PhoneNumberVerificationId')
)
export type PhoneNumberVerificationId = typeof PhoneNumberVerificationId.Type

export class UnableToSendVerificationSmsError extends Schema.TaggedError<UnableToSendVerificationSmsError>(
  'UnableToSendVerificationSmsError'
)('UnableToSendVerificationSmsError', {
  reason: Schema.Literal(
    'InvalidPhoneNumber',
    'CarrierError',
    'UnsupportedCarrier',
    'AntiFraudBlock',
    'AntiFraudBlock12h',
    'AntiFraudBlockGeo',
    'MaxAttemptsReached',
    'NumberDoesNotSupportSms',
    'Other'
  ),
  status: Schema.Literal(400),
  verificationId: Schema.optional(PhoneNumberVerificationId),
  expirationAt: Schema.optional(IsoDatetimeString),
}) {}

export class UnableToVerifySmsCodeError extends Schema.TaggedError<UnableToVerifySmsCodeError>(
  'UnableToVerifySmsCodeError'
)('UnableToVerifySmsCodeError', {
  code: Schema.Literal('100104'), // deprecated
  reason: Schema.Literal('MaxAttemptsReached', 'BadCode', 'Expired', 'Other'),
  status: Schema.Literal(400),
}) {}

export class TurnstileVerificationError extends Schema.TaggedError<TurnstileVerificationError>(
  'TurnstileVerificationError'
)('TurnstileVerificationError', {
  reason: Schema.Literal(
    'MissingToken',
    'InvalidToken',
    'HostnameMismatch',
    'ActionMismatch'
  ),
  status: Schema.Literal(400),
}) {}

export class UnableToGenerateChallengeError extends Schema.TaggedError<UnableToGenerateChallengeError>(
  'UnableToGenerateChallengeError'
)('UnableToGenerateChallengeError', {
  code: Schema.Literal('100106'), // TODO deprecated api
  status: Schema.Literal(400),
}) {}

export class InvalidSignatureError extends Schema.TaggedError<InvalidSignatureError>(
  'InvalidSignatureError'
)('InvalidSignatureError', {
  code: Schema.Literal('100108'), // TODO deprecated api
  status: Schema.Literal(400),
}) {}

export class UnableToGenerateSignatureError extends Schema.TaggedError<UnableToGenerateSignatureError>(
  'UnableToGenerateSignatureError'
)('UnableToGenerateSignatureError', {
  code: Schema.Literal('100105'), // TODO deprecated api
  status: Schema.Literal(400),
}) {}

export class VerificationNotFoundError extends Schema.TaggedError<VerificationNotFoundError>(
  'VerificationNotFoundError'
)('VerificationNotFoundError', {
  code: Schema.Literal('100104'), // TODO deprecated api
  status: Schema.Literal(404),
}) {}

export class InvalidVerificationError extends Schema.TaggedError<InvalidVerificationError>(
  'InvalidVerificationError'
)('InvalidVerificationError', {
  status: Schema.Literal(400),
}) {}

export class InitPhoneVerificationRequest extends Schema.Class<InitPhoneVerificationRequest>(
  'InitPhoneVerificationRequest'
)({
  phoneNumber: E164PhoneNumber,
  challenge: CompletedLoginChallenge,
}) {}

export class NumberDoesNotMatchOldHashError extends Schema.TaggedError<NumberDoesNotMatchOldHashError>(
  'NumberDoesNotMatchOldHashError'
)('NumberDoesNotMatchOldHashError', {
  status: Schema.optionalWith(Schema.Literal(400), {
    default: () => 400 as const,
  }),
}) {}

export class UnsupportedVersionToLoginError extends Schema.TaggedError<UnsupportedVersionToLoginError>(
  'UnsupportedVersionToLoginError'
)('UnsupportedVersionToLoginError', {
  status: Schema.Literal(400),
  lowestRequiredVersion: VersionCode,
}) {}

export class InitPhoneVerificationResponse extends Schema.Class<InitPhoneVerificationResponse>(
  'InitPhoneVerificationResponse'
)({
  verificationId: PhoneNumberVerificationId,
  expirationAt: IsoDatetimeString,
}) {}

export class VerifyPhoneNumberRequest extends Schema.Class<VerifyPhoneNumberRequest>(
  'VerifyPhoneNumberRequest'
)({
  id: PhoneNumberVerificationId,
  code: Schema.String.pipe(Schema.length(6)),
  userPublicKey: PublicKeyPemBase64,
}) {}

export const VerificationChallenge = Schema.String.pipe(
  Schema.brand('VerificationChallenge')
)
export type VerificationChallenge = typeof VerificationChallenge.Type

export class VerifyPhoneNumberResponse extends Schema.Class<VerifyPhoneNumberResponse>(
  'VerifyPhoneNumberResponse'
)({
  challenge: VerificationChallenge,
  phoneVerified: Schema.Literal(true),
}) {}

export class VerifyChallengeRequest extends Schema.Class<VerifyChallengeRequest>(
  'VerifyChallengeRequest'
)({
  userPublicKey: PublicKeyPemBase64,
  signature: EcdsaSignature,
}) {}

export class VerifyChallengeResponse extends Schema.Class<VerifyChallengeResponse>(
  'VerifyChallengeResponse'
)({
  hash: HashedPhoneNumber,
  signature: EcdsaSignature,
  challengeVerified: Schema.Literal(true),
}) {}

export const InitVerificationInput = Schema.Struct({
  body: InitPhoneVerificationRequest,
})

export type InitVerificationInput = typeof InitVerificationInput.Type

export const VerifyPhoneNumberInput = Schema.Struct({
  body: VerifyPhoneNumberRequest,
})

export type VerifyPhoneNumberInput = typeof VerifyPhoneNumberInput.Type

export const VerifyChallengeInput = Schema.Struct({
  body: VerifyChallengeRequest,
})

export type VerifyChallengeInput = typeof VerifyChallengeInput.Type

export const GetVersionServiceInfoResponse = Schema.Struct({
  requestForceUpdate: Schema.Boolean,
  offerRerequestLimitDays: Schema.Int.pipe(Schema.greaterThanOrEqualTo(0)),
  maintenanceUntil: Schema.optionalWith(
    Schema.Struct({
      start: UnixMilliseconds,
      end: UnixMilliseconds,
    }),
    {as: 'Option'}
  ),
  backupEnabled: Schema.optionalWith(Schema.Boolean, {default: () => false}),
  multiplePhoneNumbersEnabled: Schema.optionalWith(Schema.Boolean, {
    default: () => false,
  }),
})

export const EraseUserVerificationId = Schema.String.pipe(
  Schema.brand('EraseUserVerificationId')
)
export type EraseUserVerificationId = typeof EraseUserVerificationId.Type

export const DELETE_ACCOUNT_INIT_TURNSTILE_ACTION =
  'delete-account-init' as const

export const TurnstileToken = Schema.NonEmptyString.pipe(
  Schema.maxLength(2048),
  Schema.brand('TurnstileToken')
)
export type TurnstileToken = typeof TurnstileToken.Type

export const InitEraseUserRequest = Schema.Struct({
  phoneNumber: E164PhoneNumber,
  turnstileToken: TurnstileToken,
})
export type InitEraseUserRequest = typeof InitEraseUserRequest.Type

export const InitEraseUserResponse = Schema.Struct({
  verificationId: EraseUserVerificationId,
})
export type InitEraseUserResponse = typeof InitEraseUserResponse.Type

export const VerifyAndEraseUserRequest = Schema.Struct({
  verificationId: EraseUserVerificationId,
  code: Schema.String.pipe(Schema.length(6)),
})
export type VerifyAndEraseUserRequest = typeof VerifyAndEraseUserRequest.Type

export const VerifyAndEraseUserResponse = Schema.Struct({
  shortLivedTokenForErasingUserOnContactService:
    ShortLivedTokenForErasingUserOnContactService,
})

export const UpgradeAuthChallenge = CryptoBoxCypher.pipe(
  Schema.brand('UpgradeAuthChallenge')
)
export type UpgradeAuthChallenge = typeof UpgradeAuthChallenge.Type

export const InitUpgradeAuthRequest = Schema.Struct({
  publicKeyV2: PublicKeyV2,
})
export type InitUpgradeAuthRequest = typeof InitUpgradeAuthRequest.Type

export const InitUpgradeAuthResponse = Schema.Struct({
  challenge: UpgradeAuthChallenge,
})
export type InitUpgradeAuthResponse = typeof InitUpgradeAuthResponse.Type

export const SubmitUpgradeAuthRequest = Schema.Struct({
  publicKeyV2: PublicKeyV2,
  challenge: UpgradeAuthChallenge,
  signature: CryptoBoxSignature,
})
export type SubmitUpgradeAuthRequest = typeof SubmitUpgradeAuthRequest.Type

export const SubmitUpgradeAuthResponse = Schema.Struct({
  vexlAuthHeader: VexlAuthHeader,
})
export type SubmitUpgradeAuthResponse = typeof SubmitUpgradeAuthResponse.Type

export class UpgradeAuthInvalidSignatureError extends Schema.TaggedError<UpgradeAuthInvalidSignatureError>(
  'UpgradeAuthInvalidSignatureError'
)('UpgradeAuthInvalidSignatureError', {
  message: Schema.String,
  cause: Schema.Unknown,
}) {}

export const GetBackupPublicKeyResponse = Schema.Struct({
  publicKey: PublicKeyV2,
})
export type GetBackupPublicKeyResponse = typeof GetBackupPublicKeyResponse.Type

export const GetBackupKeyPairRequest = Schema.Struct({
  id: PhoneNumberVerificationId,
  code: VerifyPhoneNumberRequest.fields.code,
})
export type GetBackupKeyPairRequest = typeof GetBackupKeyPairRequest.Type

export const GetBackupKeyPairResponse = Schema.Struct({
  keyPair: KeyPairV2,
})
export type GetBackupKeyPairResponse = typeof GetBackupKeyPairResponse.Type

export const VerifyExtraPhoneNumberRequest = Schema.Struct({
  id: PhoneNumberVerificationId,
  code: VerifyPhoneNumberRequest.fields.code,
})
export type VerifyExtraPhoneNumberRequest =
  typeof VerifyExtraPhoneNumberRequest.Type

export const VerifyExtraPhoneNumberResponse = Schema.Struct({
  hash: HashedPhoneNumber,
  token: ShortLivedTokenForAddingExtraPhoneNumber,
})
export type VerifyExtraPhoneNumberResponse =
  typeof VerifyExtraPhoneNumberResponse.Type
