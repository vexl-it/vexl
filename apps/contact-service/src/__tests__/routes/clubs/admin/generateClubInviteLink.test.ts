import {SqlClient} from '@effect/sql'
import {generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {clearTestAuthHeaders} from '@vexl-next/server-utils/src/tests/nodeTestingApp'
import {Effect, Option, pipe, Schema} from 'effect'
import {NodeTestingInternalApp} from '../../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../../utils/runPromiseInMockedEnvironment'

const SOME_URL = Schema.decodeSync(UriString)('https://some.url')

const clubsToSave = [
  {
    clubImageUrl: SOME_URL,
    name: 'someName',
    description: Option.some('someDescription'),
    membersCountLimit: 100,
    uuid: generateClubUuid(),
    validUntil: new Date(),
    reportLimit: 10,
  },
  {
    clubImageUrl: SOME_URL,
    name: 'someName2',
    description: Option.some('someDescription2'),
    membersCountLimit: 104,
    uuid: generateClubUuid(),
    validUntil: new Date(),
    reportLimit: 10,
  },
  {
    clubImageUrl: SOME_URL,
    name: 'someName3',
    description: Option.some('someDescription3'),
    membersCountLimit: 1003,
    uuid: generateClubUuid(),
    validUntil: new Date(),
    reportLimit: 10,
  },
]

describe('Generate club invite link', () => {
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
            club: clubsToSave[0],
          },
        })
        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: clubsToSave[1],
          },
        })
        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: clubsToSave[2],
          },
        })
        yield* clearTestAuthHeaders
      })
    )
  })

  it('Should create invite link', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const forClub = clubsToSave[0].uuid
        const inviteLink =
          yield* internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClub,
            },
          })
        expect(inviteLink.clubUuid).toEqual(forClub)
        expect(inviteLink.link.code).toMatch(
          /^[23456789abcdefghjkmnpqrtuvwxy]{10}$/
        )
      })
    )
  })

  it('Should return 404 when club does not exist', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const forClub = generateClubUuid()
        const errorResponse = yield* pipe(
          internalApp.ClubsAdmin.generateClubInviteLinkForAdmin({
            payload: {
              clubUuid: forClub,
            },
          }),
          Effect.either
        )

        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })
})
