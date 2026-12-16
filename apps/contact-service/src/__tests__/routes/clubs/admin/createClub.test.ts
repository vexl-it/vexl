import {SqlClient} from '@effect/sql'
import {generateClubUuid} from '@vexl-next/domain/src/general/clubs'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {ClubAlreadyExistsError} from '@vexl-next/rest-api/src/services/contact/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Effect, Option, pipe, Schema} from 'effect'
import {NodeTestingInternalApp} from '../../../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../../../utils/runPromiseInMockedEnvironment'

const SOME_URL = Schema.decodeSync(UriString)('https://some.url')

describe('Create club', () => {
  beforeEach(async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        yield* sql`DELETE FROM club_invitation_link`
        yield* sql`DELETE FROM club_member`
        yield* sql`DELETE FROM club`
      })
    )
  })

  it('Should create a club in db', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp

        const clubData = {
          clubImageUrl: SOME_URL,
          name: 'someName',
          description: Option.some('someDescription'),
          membersCountLimit: 100,
          uuid: generateClubUuid(),
          validUntil: new Date(),
          reportLimit: 10,
        }

        const createdClub = yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: clubData,
          },
        })

        expect(createdClub.clubInfo).toMatchObject(clubData)

        const clubsInDb = yield* internalApp.ClubsAdmin.listClubs({})

        expect(clubsInDb.clubs).toHaveLength(1)
        expect(clubsInDb.clubs[0]).toMatchObject(clubData)
      })
    )
  })

  it('Should retrun 404 if club already exists', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp

        const clubData = {
          clubImageUrl: SOME_URL,
          name: 'someName',
          description: Option.some('someDescription'),
          membersCountLimit: 100,
          uuid: generateClubUuid(),
          validUntil: new Date(),
          reportLimit: 10,
        }

        yield* internalApp.ClubsAdmin.createClub({
          payload: {
            club: clubData,
          },
        })

        const errorResponse = yield* pipe(
          internalApp.ClubsAdmin.createClub({
            payload: {
              club: clubData,
            },
          }),
          Effect.either
        )

        expectErrorResponse(ClubAlreadyExistsError)(errorResponse)
      })
    )
  })
})
