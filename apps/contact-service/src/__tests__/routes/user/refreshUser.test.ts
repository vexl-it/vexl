import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {generateKeyPair} from '@vexl-next/cryptography/src/operations/cryptobox'
import {Array, Effect, Option, Schema} from 'effect'
import {NodeTestingApp} from '../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../utils/runPromiseInMockedEnvironment'

import {SqlClient} from '@effect/sql'
import {E164PhoneNumber} from '@vexl-next/domain/src/general/E164PhoneNumber.brand'
import {VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {makeCommonAndSecurityHeaders} from '@vexl-next/rest-api/src/apiSecurity'
import {CommonHeaders} from '@vexl-next/rest-api/src/commonHeaders'
import {
  RefreshUserRequest,
  UserNotFoundError,
} from '@vexl-next/rest-api/src/services/contact/contracts'
import {hashPhoneNumber} from '@vexl-next/server-utils/src/generateUserAuthData'
import {createDummyAuthHeadersForUser} from '@vexl-next/server-utils/src/tests/createDummyAuthHeaders'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {mockedReportMetric} from '@vexl-next/server-utils/src/tests/mockedMetricsClientService'
import {setAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {
  clearEnqueuedNotifications,
  getEnqueuedNotifications,
} from '../../utils/mockEnqueueUserNotification'
import {createVexlAuthHeader, withEnvVar} from '../contacts/utils'

const keys = generatePrivateKey()
const phoneNumber = Schema.decodeSync(E164PhoneNumber)('+420733333333')

const commonHeaders = Schema.decodeSync(CommonHeaders)({
  'user-agent': 'Vexl/1 (1.0.0) ANDROID',
})

beforeAll(async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* (_) {
      const app = yield* _(NodeTestingApp)

      const authHeaders = yield* _(
        createDummyAuthHeadersForUser({
          phoneNumber,
          publicKey: keys.publicKeyPemBase64,
        })
      )
      yield* _(setAuthHeaders(authHeaders))

      const commonAndSecurityHeaders = makeCommonAndSecurityHeaders(
        () => ({
          publicKey: authHeaders['public-key'],
          hash: authHeaders.hash,
          signature: authHeaders.signature,
        }),
        commonHeaders
      )

      yield* _(
        app.User.createUser({
          payload: {
            vexlNotificationToken: Option.some(
              Schema.decodeSync(VexlNotificationToken)('vexl_nt_test')
            ),
            publicKeyV2: Option.none(),
          },
          headers: commonAndSecurityHeaders,
        })
      )
    })
  )
})
describe('Refresh user', () => {
  it('Refreshses user in database (refreshedAt clientVersion, and countryPrefix)', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        mockedReportMetric.mockClear()
        const sql = yield* _(SqlClient.SqlClient)
        yield* _(sql`
          UPDATE users
          SET
            refreshed_at = CURRENT_DATE - 180,
            client_version = NULL,
            country_prefix = NULL
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)
        const authHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber,
            publicKey: keys.publicKeyPemBase64,
          })
        )
        const app = yield* _(NodeTestingApp)
        yield* _(setAuthHeaders(authHeaders))

        const testCommonHeaders = Schema.decodeSync(CommonHeaders)({
          'user-agent': 'Vexl/2 (1.0.0) ANDROID',
          'vexl-app-meta':
            '{"appSource":"Some test123", "versionCode": 2, "platform":"ANDROID", "semver": "1.0.0", "language": "en", "isDeveloper": false, "prefix": 420}',
        })

        const commonAndSecurityHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: authHeaders['public-key'],
            hash: authHeaders.hash,
            signature: authHeaders.signature,
          }),
          testCommonHeaders
        )

        yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: true,
              vexlNotificationToken: Option.none(),
            },
            headers: commonAndSecurityHeaders,
          })
        )

        const userInDb = yield* _(sql`
          SELECT
            *
          FROM
            users
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)
        expect(userInDb[0]).toHaveProperty('clientVersion', 2)
        expect(userInDb[0]).toHaveProperty('refreshedAt', expect.any(Date))
        expect(userInDb[0]).toHaveProperty('appSource', 'Some test123')
        expect(userInDb[0]).toHaveProperty('countryPrefix', 420)
        expect(mockedReportMetric).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'USER_REFRESH',
            attributes: {
              appVersion: '1.0.0',
              appVersionCode: 2,
              appPlatform: 'ANDROID',
              appSource: 'Some test123',
              clientCountryPrefix: 420,
              analyticsConsent: true,
            },
          })
        )
      })
    )
  })
  it('Treats analytics consent as not given for clients that do not send it', () => {
    expect(
      Schema.decodeUnknownSync(RefreshUserRequest)({offersAlive: true})
        .analyticsConsent
    ).toBe(false)
  })
  it('Updates vexlNotificationToken when provided', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const authHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber,
            publicKey: keys.publicKeyPemBase64,
          })
        )
        const app = yield* _(NodeTestingApp)
        yield* _(setAuthHeaders(authHeaders))

        const commonAndSecurityHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: authHeaders['public-key'],
            hash: authHeaders.hash,
            signature: authHeaders.signature,
          }),
          commonHeaders
        )

        yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: false,
              vexlNotificationToken: Option.some(
                'vexl_nt_refreshed' as VexlNotificationToken
              ),
            },
            headers: commonAndSecurityHeaders,
          })
        )

        const sql = yield* _(SqlClient.SqlClient)
        const userInDb = yield* _(sql`
          SELECT
            *
          FROM
            users
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)
        expect(userInDb[0]).toHaveProperty(
          'vexlNotificationToken',
          'vexl_nt_refreshed'
        )
      })
    )
  })

  it('Returns userNotFound error when user does not exists', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const authHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber: Schema.decodeSync(E164PhoneNumber)('+420733333334'),
            publicKey: generatePrivateKey().publicKeyPemBase64,
          })
        )
        const app = yield* _(NodeTestingApp)
        yield* _(setAuthHeaders(authHeaders))

        const testCommonHeaders = Schema.decodeSync(CommonHeaders)({
          'user-agent': 'Vexl/2 (1.0.0) ANDROID',
        })

        const commonAndSecurityHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: authHeaders['public-key'],
            hash: authHeaders.hash,
            signature: authHeaders.signature,
          }),
          testCommonHeaders
        )

        const result = yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: false,
              vexlNotificationToken: Option.none(),
            },
            headers: commonAndSecurityHeaders,
          }),
          Effect.either
        )
        expectErrorResponse(UserNotFoundError)(result)
      })
    )
  })

  it('Notifies contacts when user transitions from inactive to active', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        const app = yield* _(NodeTestingApp)
        const firstUserAuthHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber,
            publicKey: keys.publicKeyPemBase64,
          })
        )

        const secondUserKeys = generatePrivateKey()
        const secondUserPhoneNumber =
          Schema.decodeSync(E164PhoneNumber)('+420733333335')
        const secondUserAuthHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber: secondUserPhoneNumber,
            publicKey: secondUserKeys.publicKeyPemBase64,
          })
        )

        const secondUserHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: secondUserAuthHeaders['public-key'],
            hash: secondUserAuthHeaders.hash,
            signature: secondUserAuthHeaders.signature,
          }),
          commonHeaders
        )

        yield* _(setAuthHeaders(secondUserAuthHeaders))
        yield* _(
          app.User.createUser({
            payload: {
              vexlNotificationToken: Option.some(
                Schema.decodeSync(VexlNotificationToken)(
                  'vexl_nt_refresh_contact'
                )
              ),
              publicKeyV2: Option.none(),
            },
            headers: secondUserHeaders,
          })
        )

        const firstUserHashedPhoneNumber = yield* _(
          hashPhoneNumber(phoneNumber)
        )
        const secondUserHashedPhoneNumber = yield* _(
          hashPhoneNumber(secondUserPhoneNumber)
        )

        const firstUserHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: keys.publicKeyPemBase64,
            hash: firstUserAuthHeaders.hash,
            signature: firstUserAuthHeaders.signature,
          }),
          commonHeaders
        )

        yield* _(setAuthHeaders(firstUserAuthHeaders))
        yield* _(
          app.Contact.importContacts({
            payload: {
              contacts: [secondUserHashedPhoneNumber],
              replace: true,
            },
            headers: firstUserHeaders,
          })
        )

        yield* _(setAuthHeaders(secondUserAuthHeaders))
        yield* _(
          app.Contact.importContacts({
            payload: {
              contacts: [firstUserHashedPhoneNumber],
              replace: true,
            },
            headers: secondUserHeaders,
          })
        )

        yield* _(sql`
          UPDATE users
          SET
            refreshed_at = CURRENT_DATE - 180
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)

        yield* _(clearEnqueuedNotifications)
        mockedReportMetric.mockClear()
        yield* _(setAuthHeaders(firstUserAuthHeaders))
        yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: false,
              vexlNotificationToken: Option.none(),
            },
            headers: firstUserHeaders,
          })
        )
        yield* _(Effect.sleep(200))

        expect(mockedReportMetric).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'USER_REACTIVATED',
            attributes: {
              appVersion: '1.0.0',
              appVersionCode: 1,
              appPlatform: 'ANDROID',
              appSource: 'unknown',
              clientCountryPrefix: 'none',
              daysInactive: 180,
              remindersReceived: 0,
              daysSinceLastReminder: 'none',
            },
          })
        )

        const notifications = yield* _(getEnqueuedNotifications)
        const newUserNotifications = notifications.filter(
          (one) =>
            one.task._tag === 'NewUserNotificationMqEntry' &&
            one.task.token === 'vexl_nt_refresh_contact'
        )

        expect(newUserNotifications.length).toBeGreaterThan(0)
      })
    )
  })

  it('Reports USER_REACTIVATED for a reminded user below the metrics window', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        yield* _(sql`
          UPDATE users
          SET
            refreshed_at = CURRENT_DATE - 10,
            number_of_inactivity_notifications_sent = 2,
            last_inactivity_notification_sent_at = now() - INTERVAL '3 days'
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)

        const authHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber,
            publicKey: keys.publicKeyPemBase64,
          })
        )
        const app = yield* _(NodeTestingApp)
        yield* _(setAuthHeaders(authHeaders))

        const commonAndSecurityHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: authHeaders['public-key'],
            hash: authHeaders.hash,
            signature: authHeaders.signature,
          }),
          commonHeaders
        )

        mockedReportMetric.mockClear()
        yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: false,
              vexlNotificationToken: Option.none(),
            },
            headers: commonAndSecurityHeaders,
          })
        )
        yield* _(Effect.sleep(200))

        expect(mockedReportMetric).toHaveBeenCalledWith(
          expect.objectContaining({
            name: 'USER_REACTIVATED',
            attributes: expect.objectContaining({
              daysInactive: 10,
              remindersReceived: 2,
              daysSinceLastReminder: 3,
            }),
          })
        )
      })
    )
  })

  it('Does not report USER_REACTIVATED for a recently active user without reminders', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        yield* _(sql`
          UPDATE users
          SET
            refreshed_at = CURRENT_DATE - 10,
            number_of_inactivity_notifications_sent = 0,
            last_inactivity_notification_sent_at = NULL
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)

        const authHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber,
            publicKey: keys.publicKeyPemBase64,
          })
        )
        const app = yield* _(NodeTestingApp)
        yield* _(setAuthHeaders(authHeaders))

        const commonAndSecurityHeaders = makeCommonAndSecurityHeaders(
          () => ({
            publicKey: authHeaders['public-key'],
            hash: authHeaders.hash,
            signature: authHeaders.signature,
          }),
          commonHeaders
        )

        mockedReportMetric.mockClear()
        yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: false,
              vexlNotificationToken: Option.none(),
            },
            headers: commonAndSecurityHeaders,
          })
        )
        yield* _(Effect.sleep(200))

        expect(mockedReportMetric).not.toHaveBeenCalledWith(
          expect.objectContaining({name: 'USER_REACTIVATED'})
        )
      })
    )
  })

  describe('when users without publicKeyV2 are hidden', () => {
    const contactPhoneNumber =
      Schema.decodeSync(E164PhoneNumber)('+420733333336')
    const contactNotificationToken = Schema.decodeSync(VexlNotificationToken)(
      'vexl_nt_public_key_v2_contact'
    )

    const expectContactNotifiedAfterRefresh = async ({
      withPublicKeyV2,
      notified,
    }: {
      withPublicKeyV2: boolean
      notified: boolean
    }): Promise<void> => {
      await withEnvVar(
        'CONTACT_HIDE_USERS_WITHOUT_PUBLIC_KEY_V2',
        'true',
        async () => {
          await runPromiseInMockedEnvironment(
            Effect.gen(function* (_) {
              const sql = yield* _(SqlClient.SqlClient)
              const app = yield* _(NodeTestingApp)

              const contactKeys = generatePrivateKey()
              const contactAuthHeaders = yield* _(
                createDummyAuthHeadersForUser({
                  phoneNumber: contactPhoneNumber,
                  publicKey: contactKeys.publicKeyPemBase64,
                })
              )
              const contactHeaders = makeCommonAndSecurityHeaders(
                () => ({
                  publicKey: contactAuthHeaders['public-key'],
                  hash: contactAuthHeaders.hash,
                  signature: contactAuthHeaders.signature,
                }),
                commonHeaders
              )
              yield* _(setAuthHeaders(contactAuthHeaders))
              yield* _(
                app.User.createUser({
                  payload: {
                    vexlNotificationToken: Option.some(
                      contactNotificationToken
                    ),
                    publicKeyV2: Option.none(),
                  },
                  headers: contactHeaders,
                })
              )
              yield* _(
                app.Contact.importContacts({
                  payload: {
                    contacts: [yield* _(hashPhoneNumber(phoneNumber))],
                    replace: true,
                  },
                  headers: contactHeaders,
                })
              )

              const authHeaders = yield* _(
                createDummyAuthHeadersForUser({
                  phoneNumber,
                  publicKey: keys.publicKeyPemBase64,
                })
              )
              yield* _(setAuthHeaders(authHeaders))
              yield* _(
                app.Contact.importContacts({
                  payload: {
                    contacts: [yield* _(hashPhoneNumber(contactPhoneNumber))],
                    replace: true,
                  },
                  headers: makeCommonAndSecurityHeaders(
                    () => ({
                      publicKey: authHeaders['public-key'],
                      hash: authHeaders.hash,
                      signature: authHeaders.signature,
                    }),
                    commonHeaders
                  ),
                })
              )

              yield* _(sql`
                UPDATE users
                SET
                  refreshed_at = CURRENT_DATE,
                  public_key_v2 = NULL
                WHERE
                  public_key = ${keys.publicKeyPemBase64}
              `)

              const vexlAuthHeader = withPublicKeyV2
                ? yield* _(
                    Effect.promise(async () => await generateKeyPair()),
                    Effect.flatMap(({publicKey}) =>
                      createVexlAuthHeader({
                        hash: authHeaders.hash,
                        publicKeyV2: publicKey,
                      })
                    )
                  )
                : undefined

              yield* _(clearEnqueuedNotifications)
              yield* _(setAuthHeaders(authHeaders))
              yield* _(
                app.User.refreshUser({
                  payload: {
                    offersAlive: true,
                    analyticsConsent: false,
                    vexlNotificationToken: Option.none(),
                  },
                  headers: makeCommonAndSecurityHeaders(
                    () => ({
                      publicKey: authHeaders['public-key'],
                      hash: authHeaders.hash,
                      signature: authHeaders.signature,
                      vexlAuthHeader,
                    }),
                    commonHeaders
                  ),
                })
              )
              yield* _(Effect.sleep(200))

              const notifications = yield* _(getEnqueuedNotifications)
              const contactNotified = Array.some(
                notifications,
                (one) =>
                  one.task._tag === 'NewUserNotificationMqEntry' &&
                  one.task.token === contactNotificationToken
              )
              expect(contactNotified).toBe(notified)
            })
          )
        }
      )
    }

    it('Notifies contacts when user gets publicKeyV2', async () => {
      await expectContactNotifiedAfterRefresh({
        withPublicKeyV2: true,
        notified: true,
      })
    })

    it('Does not notify contacts when user stays without publicKeyV2', async () => {
      await expectContactNotifiedAfterRefresh({
        withPublicKeyV2: false,
        notified: false,
      })
    })
  })
})

describe('Refresh user analytics consent', () => {
  // eslint-disable-next-line @typescript-eslint/explicit-function-return-type
  const refreshWithConsent = (analyticsConsent: boolean) =>
    Effect.gen(function* (_) {
      const app = yield* _(NodeTestingApp)
      const authHeaders = yield* _(
        createDummyAuthHeadersForUser({
          phoneNumber,
          publicKey: keys.publicKeyPemBase64,
        })
      )
      yield* _(setAuthHeaders(authHeaders))
      yield* _(
        app.User.refreshUser({
          payload: {
            offersAlive: true,
            analyticsConsent,
            vexlNotificationToken: Option.none(),
          },
          headers: makeCommonAndSecurityHeaders(
            () => ({
              publicKey: authHeaders['public-key'],
              hash: authHeaders.hash,
              signature: authHeaders.signature,
            }),
            commonHeaders
          ),
        })
      )
      const sql = yield* _(SqlClient.SqlClient)
      const userInDb = yield* _(sql`
        SELECT
          analytics_consent
        FROM
          users
        WHERE
          public_key = ${keys.publicKeyPemBase64}
      `)
      return userInDb[0]
    })

  it('Stores the consent sent with each refresh, both ways', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        expect(yield* _(refreshWithConsent(true))).toEqual({
          analyticsConsent: true,
        })
        expect(yield* _(refreshWithConsent(false))).toEqual({
          analyticsConsent: false,
        })
        expect(yield* _(refreshWithConsent(true))).toEqual({
          analyticsConsent: true,
        })
      })
    )
  })
})

describe('Refresh user notification token', () => {
  it('Keeps the stored vexlNotificationToken when the request carries none', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* (_) {
        const sql = yield* _(SqlClient.SqlClient)
        yield* _(sql`
          UPDATE users
          SET
            vexl_notification_token = 'vexl_nt_keep_me'
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)

        const app = yield* _(NodeTestingApp)
        const authHeaders = yield* _(
          createDummyAuthHeadersForUser({
            phoneNumber,
            publicKey: keys.publicKeyPemBase64,
          })
        )
        yield* _(setAuthHeaders(authHeaders))

        yield* _(
          app.User.refreshUser({
            payload: {
              offersAlive: true,
              analyticsConsent: false,
              vexlNotificationToken: Option.none(),
            },
            headers: makeCommonAndSecurityHeaders(
              () => ({
                publicKey: authHeaders['public-key'],
                hash: authHeaders.hash,
                signature: authHeaders.signature,
              }),
              commonHeaders
            ),
          })
        )

        const userInDb = yield* _(sql`
          SELECT
            *
          FROM
            users
          WHERE
            public_key = ${keys.publicKeyPemBase64}
        `)
        expect(userInDb[0]).toHaveProperty(
          'vexlNotificationToken',
          'vexl_nt_keep_me'
        )
      })
    )
  })
})
