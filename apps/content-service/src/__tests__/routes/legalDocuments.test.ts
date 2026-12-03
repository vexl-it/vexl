import {
  type LegalDocuments,
  type LegalDocumentsVersion,
  type LegalDocumentsVersionInput,
} from '@vexl-next/domain/src/general/legalDocuments'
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
import {Array, Effect, Option, Schema} from 'effect'
import legalDocumentsSnapshot from '../../db/migrations/legalDocumentsSnapshot.json'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
  NodeTestingInternalAppWithoutToken,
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
  it('serves the seeded snapshot without notifying users', async () => {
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
            changesSummary: {},
            notifyAbout: [],
          })
        )
        const second = yield* _(
          publish({
            documents: {en: makeDocuments('second')},
            changesSummary: {en: 'Second'},
            notifyAbout: ['privacyPolicy'],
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
            changesSummary: {},
            notifyAbout: [],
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

  it('announces the recent versions that notify about some document', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const second = Array.unsafeGet(yield* _(getUpdateNotices('de')), 0)
        const notified = yield* _(
          publish({
            documents: {en: makeDocuments('notified')},
            changesSummary: {en: 'What changed', cs: 'Co se změnilo'},
            notifyAbout: ['privacyPolicy', 'privacyPolicy'],
          })
        )
        expect(notified.notifyAbout).toEqual(['privacyPolicy'])
        yield* _(
          publish({
            documents: {en: makeDocuments('typo fix')},
            changesSummary: {},
            notifyAbout: [],
          })
        )
        const withoutSummary = yield* _(
          publish({
            documents: {en: makeDocuments('no summary')},
            changesSummary: {},
            notifyAbout: ['termsOfUse', 'childSafety'],
          })
        )

        expect(yield* _(getUpdateNotices('cs-CZ'))).toEqual([
          {
            publishedAt: withoutSummary.publishedAt,
            documents: ['termsOfUse', 'childSafety'],
            changesSummary: Option.none(),
          },
          {
            publishedAt: notified.publishedAt,
            documents: ['privacyPolicy'],
            changesSummary: Option.some('Co se změnilo'),
          },
          second,
        ])
        expect(
          Array.map(
            yield* _(getUpdateNotices('de')),
            (one) => one.changesSummary
          )
        ).toEqual([
          Option.none(),
          Option.some('What changed'),
          Option.some('Second'),
        ])
      })
    )
  })

  it('announces at most the 10 most recent notifying versions', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const published = yield* _(
          Effect.forEach(Array.range(1, 11), (i) =>
            publish({
              documents: {en: makeDocuments(`bulk ${i}`)},
              changesSummary: {},
              notifyAbout: ['termsOfUse'],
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
                changesSummary: {},
                notifyAbout: ['termsOfUse'],
              },
            }),
            Effect.either
          )
        )
      })
    )
  })
})
