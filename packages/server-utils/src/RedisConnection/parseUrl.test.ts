import {Effect} from 'effect'
import {parseUrl} from './parseUrl'

describe('Redis connection options', () => {
  it('enables verified TLS and decodes credentials for rediss', () => {
    const options = Effect.runSync(
      parseUrl('rediss://user%40test:pass%2Fword@localhost:6380')
    )
    expect(options).toMatchObject({
      username: 'user@test',
      password: 'pass/word',
      host: 'localhost',
      port: 6380,
      tls: {},
    })
    expect(options.tls?.rejectUnauthorized).not.toBe(false)
  })

  it('keeps plaintext services on the default database even with a URL path', () => {
    expect(Effect.runSync(parseUrl('redis://localhost/2'))).toEqual({
      host: 'localhost',
      port: 6379,
    })
  })

  it('rejects invalid URLs without exposing credentials', () => {
    const error = Effect.runSync(Effect.flip(parseUrl('redis://user:secret@')))
    expect(JSON.stringify(error)).not.toContain('secret')
  })
})
