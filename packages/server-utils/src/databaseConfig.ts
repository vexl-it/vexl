import {type PgClient} from '@effect/sql-pg'
import {Config, type ConfigError, Effect} from 'effect'

export const makeDatabaseConfig = (vars: {
  url: string
  username: string
  password: string
}): Effect.Effect<PgClient.PgClientConfig, ConfigError.ConfigError> =>
  Config.unwrap({
    url: Config.string(vars.url),
    username: Config.string(vars.username),
    password: Config.redacted(vars.password),
  }).pipe(
    Effect.map((config): PgClient.PgClientConfig => {
      const parsedUrl = new URL(config.url)
      return {
        host: parsedUrl.hostname,
        port: parsedUrl.port ? Number(parsedUrl.port) : 5432,
        database: parsedUrl.pathname.slice(1), // Remove leading '/'
        username: config.username,
        password: config.password,
        // sslmode=require means "encrypt, don't verify the cert" (libpq
        // semantics) — RDS certs are not in Node's default trust store, so
        // plain `ssl: true` would be rejected as self-signed.
        ...(parsedUrl.searchParams.get('sslmode') === 'require'
          ? {ssl: {rejectUnauthorized: false}}
          : {}),
      }
    })
  )
