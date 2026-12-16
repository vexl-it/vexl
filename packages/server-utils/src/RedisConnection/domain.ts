import {Schema} from 'effect'

// ioredis errors can carry the full AUTH command, including the password.
export const redisErrorCode = (error: Error): string =>
  'code' in error && typeof error.code === 'string' ? error.code : error.name

export class SettingUpRedisConnectionError extends Schema.TaggedError<SettingUpRedisConnectionError>(
  'SettingUpRedisConnectionError'
)('SettingUpRedisConnectionError', {
  cause: Schema.Unknown,
  message: Schema.String,
}) {}
