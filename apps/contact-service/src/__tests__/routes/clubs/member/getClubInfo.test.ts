import {SqlClient} from '@effect/sql'
import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {InvalidChallengeError} from '@vexl-next/rest-api/src/challenges/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect, Option, pipe, Schema} from 'effect'
import {ClubMembersDbService} from '../../../../db/ClubMemberDbService'
import {ClubsDbService} from '../../../../db/ClubsDbService'
import {generateAndSignChallenge} from '../../../utils/generateAndSignChallenge'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
} from '../../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../../utils/runPromiseInMockedEnvironment'

const SOME_URL = Schema.decodeSync(UriString)('https://some.url')

const userKey = generatePrivateKey()

const club = {
  clubImageUrl: SOME_URL,
  name: 'someName',
  description: Option.some('someDescription'),
  membersCountLimit: 100,
  uuid: generateClubUuid(),
  validUntil: new Date(),
  reportLimit: 10,
}

beforeEach(async () => {
  await runPromiseInMockedEnvironment(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient
      yield* sql`DELETE FROM club_invitation_link`
      yield* sql`DELETE FROM club_member`
      yield* sql`DELETE FROM club`

      const internalApp = yield* NodeTestingInternalApp
      yield* internalApp.ClubsAdmin.createClub({
        payload: {
          club,
        },
      })

      const clubsDb = yield* ClubsDbService
      const {id: clubId} = yield* pipe(
        clubsDb.findClubByUuid({uuid: club.uuid}),
        Effect.flatten
      )

      const clubDb = yield* ClubMembersDbService
      yield* clubDb.insertClubMember({
        clubId,
        publicKey: userKey.publicKeyPemBase64,
        isModerator: false,
        lastRefreshedAt: new Date(),
        vexlNotificationToken: 'vexl_nt_test' as VexlNotificationToken,
        publicKeyV2: null,
      })
    })
  )
})

describe('Get club info', () => {
  it('Should return club info', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp

        const result = yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.none(),
            publicKeyV2: Option.none(),
          },
        })

        expect(result.clubInfoForUser).toEqual({
          club,
          isModerator: false,
          vexlNotificationToken: Option.some(
            'vexl_nt_test' as VexlNotificationToken
          ),
        })
      })
    )
  })

  it('Correctly updates vexl notification token', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp

        yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.some(
              'vexl_nt_updated' as VexlNotificationToken
            ),
          },
        })

        const data = yield* pipe(
          SqlClient.SqlClient,
          Effect.flatMap(
            (sql) => sql`
              SELECT
                *
              FROM
                club_member
              WHERE
                vexl_notification_token = 'vexl_nt_updated'
            `
          )
        )
        expect(data.length).toBe(1)
      })
    )
  })

  it('Does not clear vexl notification token when Option.none() is provided', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp

        yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.none(),
          },
        })

        const data = yield* pipe(
          SqlClient.SqlClient,
          Effect.flatMap(
            (sql) => sql`
              SELECT
                *
              FROM
                club_member
              WHERE
                vexl_notification_token = 'vexl_nt_test'
                AND public_key = ${userKey.publicKeyPemBase64}
            `
          )
        )
        expect(data.length).toBe(1)
      })
    )
  })

  it('Updates last_refreshed_at when no vexl notification token is provided', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const sql = yield* SqlClient.SqlClient

        yield* sql`
          UPDATE club_member
          SET
            last_refreshed_at = now() - interval '100 DAY'
          WHERE
            public_key = ${userKey.publicKeyPemBase64}
        `

        yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.none(),
          },
        })

        const data = yield* sql`
          SELECT
            *
          FROM
            club_member
          WHERE
            public_key = ${userKey.publicKeyPemBase64}
            AND last_refreshed_at > now() - interval '1 MINUTE'
        `
        expect(data.length).toBe(1)
      })
    )
  })

  it('Should return 404 when club is inactive', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const sql = yield* SqlClient.SqlClient

        yield* sql`
          UPDATE club
          SET
            made_inactive_at = (now() - interval '1 DAY')::date
          WHERE
            UUID = ${club.uuid}
        `

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubInfo({
            payload: {
              ...(yield* generateAndSignChallenge(userKey)),
              vexlNotificationToken: Option.none(),
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )

        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Should return 404 when club not found', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubInfo({
            payload: {
              ...(yield* generateAndSignChallenge(generatePrivateKey())),
              vexlNotificationToken: Option.none(),
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )
        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })

  it('Should return club info when user is admin', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`
          UPDATE club_member
          SET
            is_moderator = TRUE
          WHERE
            public_key = ${userKey.publicKeyPemBase64}
        `
        const app = yield* NodeTestingApp

        const result = yield* app.ClubsMember.getClubInfo({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            vexlNotificationToken: Option.none(),
            publicKeyV2: Option.none(),
          },
        })

        expect(result.clubInfoForUser).toEqual({
          club,
          isModerator: true,
          vexlNotificationToken: Option.some(
            'vexl_nt_test' as VexlNotificationToken
          ),
        })
      })
    )
  })

  it('Should return error when bad challenge', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp

        const signedChallenge = yield* generateAndSignChallenge(userKey)
        const invalidKey = generatePrivateKey()
        const errorResponse = yield* pipe(
          app.ClubsMember.getClubInfo({
            payload: {
              publicKey: invalidKey.publicKeyPemBase64,
              signedChallenge: signedChallenge.signedChallenge,
              vexlNotificationToken: Option.none(),
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )
        expectErrorResponse(InvalidChallengeError)(errorResponse)
      })
    )
  })
})
