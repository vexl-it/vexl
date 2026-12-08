import {HttpBody} from '@effect/platform'
import {
  type LegalDocuments,
  type LegalDocumentsBanner,
  type LegalDocumentsVersion,
  type LegalDocumentsVersionInput,
} from '@vexl-next/domain/src/general/legalDocuments'
import {HttpsUrlString} from '@vexl-next/domain/src/utility/HttpsUrlString.brand'
import {PLATFORM_IOS} from '@vexl-next/domain/src/utility/PlatformName'
import {VersionCode} from '@vexl-next/domain/src/utility/VersionCode.brand'
import {VersionString} from '@vexl-next/domain/src/utility/VersionString.brand'
import {InvalidAdminTokenError} from '@vexl-next/rest-api/src/adminTokenMiddleware'
import {
  AppSource,
  makeCommonHeaders,
} from '@vexl-next/rest-api/src/commonHeaders'
import {
  type LegalDocumentsResponse,
  type LegalDocumentsUpdateNotice,
} from '@vexl-next/rest-api/src/services/content/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {InternalServerTestClient} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Array, Effect, Option, Schema} from 'effect'
import legalDocumentsSnapshot from '../../db/migrations/legalDocumentsSnapshot.json'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
  NodeTestingInternalAppWithoutToken,
  TEST_ADMIN_TOKEN,
} from '../utils/NodeTestingApp'
import {
  runPromiseInMockedEnvironment,
  type MockedContexts,
} from '../utils/runPromiseInMockedEnvironment'

type TestEffect<A> = Effect.Effect<A, unknown, MockedContexts>

const makeDocuments = (label: string): LegalDocuments => ({
  termsOfUse: `${label} terms`,
  privacyPolicy: `${label} privacy`,
  childSafety: `${label} child safety`,
})

const makeBanner = (title: string): LegalDocumentsBanner => ({
  title: {en: title},
  description: {en: `${title} description`},
  rightButton: {text: {en: 'Close'}},
})

const publish = (
  input: LegalDocumentsVersionInput
): TestEffect<LegalDocumentsVersion> =>
  NodeTestingInternalApp.pipe(
    Effect.flatMap((app) =>
      app.LegalDocuments.publishLegalDocumentsVersion({payload: input})
    )
  )

const getDocuments = (locale: string): TestEffect<LegalDocumentsResponse> =>
  NodeTestingApp.pipe(
    Effect.flatMap((app) =>
      app.LegalDocuments.getLegalDocuments({urlParams: {locale}})
    )
  )

const getUpdateNotices = (
  language: string
): TestEffect<readonly LegalDocumentsUpdateNotice[]> =>
  NodeTestingApp.pipe(
    Effect.flatMap((app) =>
      app.NewsAndAnnouncements.getNewsAndAnnouncements({
        headers: makeCommonHeaders({
          platform: PLATFORM_IOS,
          versionCode: Schema.decodeSync(VersionCode)(1),
          semver: Schema.decodeSync(VersionString)('1.0.0'),
          appSource: Schema.decodeSync(AppSource)('test'),
          language,
          isDeveloper: false,
          deviceModel: Option.none(),
          osVersion: Option.none(),
          prefix: Option.none(),
        }),
      })
    ),
    Effect.map((response) => Option.getOrThrow(response.legalDocumentsUpdates))
  )

describe('legal documents', () => {
  it('serves the seeded snapshot without a banner', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const websiteApp = yield* _(NodeTestingInternalAppWithoutToken)
        const response = yield* _(getDocuments('cs'))

        expect(response.documents).toEqual(legalDocumentsSnapshot.documents.cs)
        expect(
          yield* _(
            websiteApp.Website.getLegalDocuments({urlParams: {locale: 'cs'}})
          )
        ).toEqual(response)
        expect(yield* _(getUpdateNotices('en'))).toEqual([])
      })
    )
  })

  it('publishes versions, lists them newest first and serves the latest', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const internalApp = yield* _(NodeTestingInternalApp)
        const first = yield* _(
          publish({
            documents: {en: makeDocuments('first')},
            banner: Option.none(),
          })
        )
        const second = yield* _(
          publish({
            documents: {en: makeDocuments('second')},
            banner: Option.some(makeBanner('Second')),
          })
        )

        const {versions} = yield* _(
          internalApp.LegalDocuments.listLegalDocumentsVersions({})
        )
        expect(Array.take(versions, 2)).toEqual([second, first])
        expect(versions).toHaveLength(3)

        expect(yield* _(getDocuments('en'))).toEqual({
          publishedAt: second.publishedAt,
          documents: makeDocuments('second'),
        })
      })
    )
  })

  it('falls back to English per document and matches locales leniently', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        yield* _(
          publish({
            documents: {
              en: makeDocuments('en'),
              cs: {...makeDocuments('cs'), childSafety: '  '},
            },
            banner: Option.none(),
          })
        )
        const czech = {...makeDocuments('cs'), childSafety: 'en child safety'}

        expect((yield* _(getDocuments('cs'))).documents).toEqual(czech)
        expect((yield* _(getDocuments('cs-CZ'))).documents).toEqual(czech)
        expect((yield* _(getDocuments('en_dev'))).documents).toEqual(
          makeDocuments('en')
        )
        expect((yield* _(getDocuments('de'))).documents).toEqual(
          makeDocuments('en')
        )
      })
    )
  })

  it('announces the recent versions with a banner in the requested language', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const second = Array.unsafeGet(yield* _(getUpdateNotices('de')), 0)
        const customized = yield* _(
          publish({
            documents: {en: makeDocuments('customized')},
            banner: Option.some({
              title: {en: 'Updated', cs: 'Aktualizováno'},
              description: {en: 'What changed', cs: 'Co se změnilo'},
              leftButton: {
                text: {en: 'Read', cs: 'Číst'},
                link: Schema.decodeSync(HttpsUrlString)(
                  'https://vexl.it/terms-privacy'
                ),
              },
              rightButton: {text: {en: 'Close'}},
            }),
          })
        )
        yield* _(
          publish({
            documents: {en: makeDocuments('typo fix')},
            banner: Option.none(),
          })
        )

        expect(yield* _(getUpdateNotices('cs-CZ'))).toEqual([
          {
            publishedAt: customized.publishedAt,
            title: 'Aktualizováno',
            description: 'Co se změnilo',
            leftButton: Option.some({
              text: 'Číst',
              link: Option.some('https://vexl.it/terms-privacy'),
            }),
            rightButton: Option.some({text: 'Close', link: Option.none()}),
          },
          second,
        ])
        expect(yield* _(getUpdateNotices('de'))).toEqual([
          {
            publishedAt: customized.publishedAt,
            title: 'Updated',
            description: 'What changed',
            leftButton: Option.some({
              text: 'Read',
              link: Option.some('https://vexl.it/terms-privacy'),
            }),
            rightButton: Option.some({text: 'Close', link: Option.none()}),
          },
          {
            publishedAt: second.publishedAt,
            title: 'Second',
            description: 'Second description',
            leftButton: Option.none(),
            rightButton: Option.some({text: 'Close', link: Option.none()}),
          },
        ])
      })
    )
  })

  it('announces at most the 10 most recent versions with a banner', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const published = yield* _(
          Effect.forEach(Array.range(1, 11), (i) =>
            publish({
              documents: {en: makeDocuments(`bulk ${i}`)},
              banner: Option.some(makeBanner('bulk')),
            })
          )
        )
        expect(
          Array.map(yield* _(getUpdateNotices('en')), (one) => one.publishedAt)
        ).toEqual(
          Array.map(
            Array.reverse(Array.drop(published, 1)),
            (one) => one.publishedAt
          )
        )
      })
    )
  })

  it('refuses a banner users cannot close', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const internalClient = yield* _(InternalServerTestClient)
        const response = yield* _(
          internalClient.post('/content/admin/legal-documents', {
            headers: {'x-admin-token': TEST_ADMIN_TOKEN},
            body: HttpBody.unsafeJson({
              documents: {en: makeDocuments('no buttons')},
              banner: {title: {en: 'Title'}, description: {en: 'Text'}},
            }),
          })
        )

        expect(response.status).toBe(400)
      })
    )
  })

  it('requires the admin token to list and publish', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const websiteApp = yield* _(NodeTestingInternalAppWithoutToken)
        expectErrorResponse(InvalidAdminTokenError)(
          yield* _(
            websiteApp.LegalDocuments.listLegalDocumentsVersions({}),
            Effect.either
          )
        )
        expectErrorResponse(InvalidAdminTokenError)(
          yield* _(
            websiteApp.LegalDocuments.publishLegalDocumentsVersion({
              payload: {
                documents: {en: makeDocuments('unauthorized')},
                banner: Option.some(makeBanner('unauthorized')),
              },
            }),
            Effect.either
          )
        )
      })
    )
  })
})
