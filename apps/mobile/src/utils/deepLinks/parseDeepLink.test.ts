import {legalDocumentAppLink} from '@vexl-next/domain/src/general/legalDocuments'
import {Effect, Either, Option} from 'effect'
import {isVexlAppLink, parseDeepLink} from './parseDeepLink'

describe('parseDeepLink', () => {
  it('decodes the in-app legal document links the backoffice offers', () => {
    const result = Effect.runSync(
      parseDeepLink(legalDocumentAppLink('privacyPolicy'))
    )

    expect(result.searchParams).toEqual({
      type: 'legal-document',
      document: 'privacyPolicy',
      version: Option.none(),
    })
  })

  it('tells app links from website links', () => {
    expect(isVexlAppLink(legalDocumentAppLink('termsOfUse'))).toBe(true)
    expect(
      isVexlAppLink('stagingapp.vexl.it://link/?type=load-pr-preview')
    ).toBe(true)
    expect(isVexlAppLink('https://vexl.it/terms-privacy')).toBe(false)
  })

  it('preserves the full club invite code and rejects retired six-digit links', () => {
    const link = 'https://app.vexl.it/link/?type=join-club&code='
    const result = Effect.runSync(parseDeepLink(link + 'a2b3c4d5e6'))

    expect(result.searchParams).toMatchObject({
      type: 'join-club',
      code: 'a2b3c4d5e6',
    })
    expect(
      Effect.runSync(Effect.flip(parseDeepLink(link + '123456')))._tag
    ).toBe('InvalidDeepLinkError')
  })

  it('ignores the removed notification token in old club admission links', () => {
    const result = Effect.runSync(
      parseDeepLink(
        'https://app.vexl.it/link/?type=request-club-admition&publicKey=public-key&publicKeyV2=V2_PUB_public-key&langCode=en&notificationToken=ExponentPushToken%5Bold-token%5D'
      )
    )

    if (result.searchParams.type !== 'request-club-admition')
      throw new Error(`Unexpected link type: ${result.searchParams.type}`)

    expect(result.searchParams).not.toHaveProperty('notificationToken')
  })

  describe('load-pr-preview', () => {
    it('decodes a staging preview link without a version', () => {
      const result = Effect.runSync(
        parseDeepLink(
          'stagingapp.vexl.it://link/?type=load-pr-preview&channel=pr-123'
        )
      )

      if (result.searchParams.type !== 'load-pr-preview')
        throw new Error(`Unexpected link type: ${result.searchParams.type}`)

      expect(result.searchParams.channel).toEqual('pr-123')
      expect(Option.isNone(result.searchParams.version)).toBe(true)
    })

    it('accepts the main preview channel', () => {
      const result = Effect.runSync(
        parseDeepLink(
          'stagingapp.vexl.it://link/?type=load-pr-preview&channel=main'
        )
      )

      if (result.searchParams.type !== 'load-pr-preview')
        throw new Error(`Unexpected link type: ${result.searchParams.type}`)

      expect(result.searchParams.channel).toEqual('main')
    })

    it.each(['production', 'staging', 'pr-abc', 'pr-', 'pr-1x', 'xpr-1'])(
      'rejects channel %s',
      (channel) => {
        const result = Effect.runSync(
          Effect.either(
            parseDeepLink(
              `stagingapp.vexl.it://link/?type=load-pr-preview&channel=${channel}`
            )
          )
        )

        expect(Either.isLeft(result)).toBe(true)
        if (Either.isLeft(result))
          expect(result.left._tag).toEqual('InvalidDeepLinkError')
      }
    )

    it('fails when the link is meant for a newer app version', () => {
      const result = Effect.runSync(
        Effect.either(
          parseDeepLink(
            'stagingapp.vexl.it://link/?type=load-pr-preview&channel=pr-123&version=999.0.0'
          )
        )
      )

      expect(Either.isLeft(result)).toBe(true)
      if (Either.isLeft(result))
        expect(result.left._tag).toEqual('DeepLinkMeantForNewerVersionError')
    })
  })
})
