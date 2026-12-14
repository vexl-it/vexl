import {SqlClient} from '@effect/sql'
import {generatePrivateKey} from '@vexl-next/cryptography/src/KeyHolder'
import {ClubCode, generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {type VexlNotificationToken} from '@vexl-next/domain/src/general/notifications/VexlNotificationToken'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {InvalidChallengeError} from '@vexl-next/rest-api/src/challenges/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect, Option, pipe, Schema} from 'effect'
import {ClubInvitationLinkDbService} from '../../../../db/ClubInvitationLinkDbService'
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
      yield* sql`DELETE FROM club_member_count_change`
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

describe('Leave club', () => {
  it('Member sucessfully leaves the club', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        yield* app.ClubsMember.leaveClub({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            clubUuid: club.uuid,
          },
        })

        const errorResponse = yield* pipe(
          app.ClubsMember.getClubInfo({
            payload: {
              ...(yield* generateAndSignChallenge(userKey)),
              vexlNotificationToken: Option.some(
                'vexl_nt_test' as VexlNotificationToken
              ),
              publicKeyV2: Option.none(),
            },
          }),
          Effect.either
        )

        expectErrorResponse(NotFoundError)(errorResponse)

        const clubs = yield* internalApp.ClubsAdmin.listClubs({})
        expect(clubs.clubs).toEqual([
          expect.objectContaining({
            uuid: club.uuid,
            membersCount: 0,
            membersJoinedLast30Days: 0,
            membersLeftLast30Days: 1,
          }),
        ])
      })
    )
  })
  it('Removes invitation links created by the leaving member', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const clubsDb = yield* ClubsDbService
        const membersDb = yield* ClubMembersDbService
        const linksDb = yield* ClubInvitationLinkDbService

        const {id: clubId} = yield* pipe(
          clubsDb.findClubByUuid({uuid: club.uuid}),
          Effect.flatten
        )
        const member = yield* pipe(
          membersDb.findClubMemberByPublicKey({
            publicKey: userKey.publicKeyPemBase64,
          }),
          Effect.flatten
        )
        yield* linksDb.insertInvitationLink({
          clubId,
          createdByMemberId: member.id,
          forAdmin: false,
          code: Schema.decodeSync(ClubCode)('a2b3c4d5e6'),
        })

        yield* app.ClubsMember.leaveClub({
          payload: {
            ...(yield* generateAndSignChallenge(userKey)),
            clubUuid: club.uuid,
          },
        })

        const remainingLinks = yield* linksDb.findInvitationLinkByClubId({
          clubId,
        })
        expect(remainingLinks).toEqual([])
      })
    )
  })

  it('Returns error when invalid challenge', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp

        const signedChallenge = yield* generateAndSignChallenge(userKey)
        const invalidKey = generatePrivateKey()

        const errorResponse = yield* pipe(
          app.ClubsMember.leaveClub({
            payload: {
              publicKey: invalidKey.publicKeyPemBase64,
              publicKeyV2: signedChallenge.publicKeyV2,
              signedChallenge: signedChallenge.signedChallenge,
              clubUuid: club.uuid,
            },
          }),
          Effect.either
        )
        expectErrorResponse(InvalidChallengeError)(errorResponse)
      })
    )
  })
  it('Returns error when club not found', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const errorResponse = yield* pipe(
          app.ClubsMember.leaveClub({
            payload: {
              ...(yield* generateAndSignChallenge(userKey)),
              clubUuid: generateClubUuid(),
            },
          }),
          Effect.either
        )
        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })
  it('Returns error when member not found', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const errorResponse = yield* pipe(
          app.ClubsMember.leaveClub({
            payload: {
              ...(yield* generateAndSignChallenge(generatePrivateKey())),
              clubUuid: club.uuid,
            },
          }),
          Effect.either
        )
        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })
})
