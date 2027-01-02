import {Config, type ConfigError, Effect, Redacted} from 'effect'
import {createHmac, hkdfSync} from 'node:crypto'
import {serviceNameConfig} from './commonConfigs'

const serverHmacKey = Config.redacted('SECRET_SERVER_HMAC_KEY').pipe(
  Config.validate({
    message: 'SECRET_SERVER_HMAC_KEY must be 32 bytes encoded as base64',
    validation: (secret) => {
      const encoded = Redacted.value(secret)
      const bytes = Buffer.from(encoded, 'base64')
      return bytes.length === 32 && bytes.toString('base64') === encoded
    },
  })
)

export const makeServerHmac = (
  purpose: string
): Effect.Effect<
  (...parts: readonly string[]) => string,
  ConfigError.ConfigError
> =>
  Effect.gen(function* () {
    const service = yield* serviceNameConfig
    const secret = yield* serverHmacKey
    const key = Buffer.from(
      hkdfSync(
        'sha256',
        Buffer.from(Redacted.value(secret), 'base64'),
        '',
        JSON.stringify(['vexl/server-hmac/v1', service, purpose]),
        32
      )
    )

    return (...parts) =>
      createHmac('sha256', key)
        .update(JSON.stringify(parts))
        .digest('base64url')
  })
