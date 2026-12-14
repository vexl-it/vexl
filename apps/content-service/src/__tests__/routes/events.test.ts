import {type EventInput} from '@vexl-next/domain/src/general/cms'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Array, Effect, Option, pipe} from 'effect'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
  NodeTestingInternalAppWithoutToken,
} from '../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

const input: EventInput = {
  name: 'Vexl meetup',
  venue: 'Prague',
  organizer: Option.some('Einundzwanzig'),
  note: Option.some('Every other Tuesday'),
  link: 'https://vexl.it',
  startDate: new Date('2026-12-01T18:00:00.000Z'),
  endDate: Option.none(),
  goldenGlasses: true,
  speakers: [
    {
      name: 'Satoshi',
      linkToSocials: Option.some('https://x.com/vexl'),
      imageUrl: Option.none(),
    },
  ],
}

const publicEventNames = Effect.gen(function* () {
  const app = yield* NodeTestingApp
  const websiteApp = yield* NodeTestingInternalAppWithoutToken
  const {events} = yield* app.Cms.getPublishedEvents({})
  const mobile = yield* app.Cms.getEvents({})
  const website = yield* websiteApp.Website.getPublishedEvents({})
  expect(mobile.events).toEqual(
    Array.map(events, ({status, organizer, note, ...event}) => event)
  )
  expect(website.events).toEqual(events)
  return Array.map(events, (one) => one.name)
})

describe('events', () => {
  it('serves the mobile events in the existing contract', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const {events} = yield* app.Cms.getEvents({})
        const event = Array.findFirst(
          events,
          (one) => one.name === 'Watch Out Bitcoin!'
        )

        expect(event).toEqual(
          Option.some({
            id: '6aabfec2d6eeb85c6ac94932',
            name: 'Watch Out Bitcoin!',
            venue: 'Espacio Pablo VI, Madrid, Spain 🇪🇸',
            link: 'https://wobitcoin.org',
            startDate: new Date('2026-10-02T07:00:00.000Z'),
            endDate: Option.some(new Date('2026-10-04T18:00:00.000Z')),
            goldenGlasses: false,
            speakers: [
              {
                name: 'Zenx',
                linkToSocials: Option.none(),
                imageUrl: Option.none(),
              },
              {
                name: 'Natalia',
                linkToSocials: Option.none(),
                imageUrl: Option.none(),
              },
            ],
          })
        )
      })
    )
  })

  it('creates drafts and serves them only once published', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const created = yield* internalApp.Cms.createEvent({payload: input})
        expect(created).toEqual({...input, id: created.id, status: 'draft'})
        expect(yield* publicEventNames).not.toContain('Vexl meetup')

        const published = yield* internalApp.Cms.publishEvent({
          path: {id: created.id},
        })
        expect(published).toEqual({...created, status: 'published'})
        expect(yield* publicEventNames).toContain('Vexl meetup')

        const changes: EventInput = {
          ...input,
          name: 'Renamed meetup',
          organizer: Option.none(),
          note: Option.some('Every month'),
          speakers: [],
        }
        const updated = yield* internalApp.Cms.updateEvent({
          path: {id: created.id},
          payload: changes,
        })
        expect(updated).toEqual({...published, ...changes})

        yield* internalApp.Cms.unpublishEvent({path: {id: created.id}})
        expect(yield* publicEventNames).not.toContain('Renamed meetup')

        yield* internalApp.Cms.deleteEvent({path: {id: created.id}})
        expectErrorResponse(NotFoundError)(
          yield* pipe(
            internalApp.Cms.updateEvent({
              path: {id: created.id},
              payload: input,
            }),
            Effect.either
          )
        )
      })
    )
  })

  it('lists drafts and published events for editors', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const draft = yield* internalApp.Cms.createEvent({
          payload: {...input, name: 'Listed draft'},
        })
        const {events} = yield* internalApp.Cms.listEvents({})

        expect(Array.findFirst(events, (one) => one.id === draft.id)).toEqual(
          Option.some(draft)
        )
        expect(
          Array.findFirst(
            events,
            (one) => one.name === 'Watch Out Bitcoin!'
          ).pipe(Option.map((one) => one.status))
        ).toEqual(Option.some('published'))
      })
    )
  })
})
