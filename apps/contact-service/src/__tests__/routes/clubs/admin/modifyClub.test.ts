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
describe('Modify club', () => {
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

  it('Should modify a club in db', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp

        const clubData = {
          clubImageUrl: SOME_URL,
          name: 'someNewName',
          description: Option.some('someNewName'),
          membersCountLimit: 200,
          uuid: clubsToSave[0].uuid,
          validUntil: new Date(),
          reportLimit: 10,
        }

        const modifiedClub = yield* internalApp.ClubsAdmin.modifyClub({
          payload: {
            clubInfo: clubData,
          },
        })

        expect(modifiedClub.clubInfo).toMatchObject(clubData)

        const clubsInDb = yield* internalApp.ClubsAdmin.listClubs({})

        expect(clubsInDb.clubs).toHaveLength(3)
        expect(
          clubsInDb.clubs.find((one) => one.uuid === clubData.uuid)
        ).toMatchObject(clubData)
      })
    )
  })

  it('Should retrun 404 if club does not exist', async () => {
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

        const errorResponse = yield* pipe(
          internalApp.ClubsAdmin.modifyClub({
            payload: {
              clubInfo: clubData,
            },
          }),
          Effect.either
        )

        expectErrorResponse(NotFoundError)(errorResponse)
      })
    )
  })
})
