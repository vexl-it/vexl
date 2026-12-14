import {BlogSlug, type BlogPostInput} from '@vexl-next/domain/src/general/cms'
import {NotFoundError} from '@vexl-next/domain/src/general/commonErrors'
import {UriString} from '@vexl-next/domain/src/utility/UriString.brand'
import {InvalidAdminTokenError} from '@vexl-next/rest-api/src/adminTokenMiddleware'
import {BlogSlugTakenError} from '@vexl-next/rest-api/src/services/content/contracts'
import {expectErrorResponse} from '@vexl-next/server-utils/src/tests/expectErrorResponse'
import {Array, Effect, Option, Order, pipe, Schema} from 'effect'
import {
  NodeTestingApp,
  NodeTestingInternalApp,
  NodeTestingInternalAppWithoutToken,
} from '../utils/NodeTestingApp'
import {runPromiseInMockedEnvironment} from '../utils/runPromiseInMockedEnvironment'

const makeInput = (slug: string): BlogPostInput => ({
  slug: Schema.decodeSync(BlogSlug)(slug),
  featured: false,
  imageUrl: Option.some(
    Schema.decodeSync(UriString)('https://resources.vexl.it/content/a.png')
  ),
  publishedAt: new Date('2026-11-01T10:00:00.000Z'),
  en: {title: 'Title', summary: Option.some('Summary'), body: '<p>Body</p>'},
  cs: {title: 'Titulek', summary: Option.none(), body: '<p>Text</p>'},
})

const publicSlugs = Effect.gen(function* () {
  const app = yield* NodeTestingApp
  const websiteApp = yield* NodeTestingInternalAppWithoutToken
  const {blogPosts} = yield* app.Cms.getPublishedBlogPosts({})
  const {articles} = yield* app.Cms.getBlogArticles({})
  const website = yield* websiteApp.Website.getPublishedBlogPosts({})
  expect(Array.map(articles, (one) => one.slug)).toEqual(
    Array.map(blogPosts, (one) => one.slug)
  )
  expect(website.blogPosts).toEqual(blogPosts)
  return Array.map(blogPosts, (one) => one.slug)
})

describe('blog posts', () => {
  it('serves the mobile blog list in the existing contract', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const {articles} = yield* app.Cms.getBlogArticles({})
        const article = Array.findFirst(
          articles,
          (one) => one.slug === 'so-what-is-vexl-anyway'
        )

        expect(article).toEqual(
          Option.some({
            id: '66cf2c02c759d4f4c55f3f27',
            slug: 'so-what-is-vexl-anyway',
            title: 'So what is Vexl anyway?',
            link: 'https://vexl.it/post/so-what-is-vexl-anyway',
            publishedOn: new Date('2024-09-11T12:20:34.428Z'),
            teaserText: expect.anything(),
            mainImage: Option.some(
              'https://resources.vexl.it/content/cms/66cf1f68e3db4ee9a8a5d63c.png'
            ),
          })
        )
      })
    )
  })

  it('creates drafts and serves them only once published', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const created = yield* internalApp.Cms.createBlogPost({
          payload: makeInput('lifecycle'),
        })
        expect(created.status).toEqual('draft')
        expect(yield* publicSlugs).not.toContain('lifecycle')

        yield* internalApp.Cms.publishBlogPost({path: {id: created.id}})
        expect(yield* publicSlugs).toContain('lifecycle')

        const updated = yield* internalApp.Cms.updateBlogPost({
          path: {id: created.id},
          payload: {...makeInput('lifecycle-renamed'), featured: true},
        })
        expect(updated).toEqual({
          ...created,
          ...makeInput('lifecycle-renamed'),
          featured: true,
          status: 'published',
          cs: Option.some(makeInput('lifecycle').cs),
          createdAt: expect.any(Date),
        })
        expect(yield* publicSlugs).toContain('lifecycle-renamed')

        yield* internalApp.Cms.unpublishBlogPost({path: {id: created.id}})
        expect(yield* publicSlugs).not.toContain('lifecycle-renamed')

        yield* internalApp.Cms.deleteBlogPost({path: {id: created.id}})
        expectErrorResponse(NotFoundError)(
          yield* pipe(
            internalApp.Cms.publishBlogPost({path: {id: created.id}}),
            Effect.either
          )
        )
      })
    )
  })

  it('lists posts newest published first', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const app = yield* NodeTestingApp
        const internalApp = yield* NodeTestingInternalApp
        const {blogPosts} = yield* app.Cms.getPublishedBlogPosts({})
        const {blogPosts: editorPosts} = yield* internalApp.Cms.listBlogPosts(
          {}
        )

        for (const posts of [blogPosts, editorPosts]) {
          const dates = Array.map(posts, (one) => one.publishedAt.getTime())
          expect(dates).toEqual(Array.sort(dates, Order.reverse(Order.number)))
        }
      })
    )
  })

  it('hides scheduled posts until their publish date', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const scheduled = yield* internalApp.Cms.createBlogPost({
          payload: {
            ...makeInput('scheduled'),
            publishedAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        })
        yield* internalApp.Cms.publishBlogPost({path: {id: scheduled.id}})

        expect(yield* publicSlugs).not.toContain('scheduled')
        const {blogPosts} = yield* internalApp.Cms.listBlogPosts({})
        expect(Array.map(blogPosts, (one) => one.slug)).toContain('scheduled')
      })
    )
  })

  it('lists drafts and published posts for editors', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        const draft = yield* internalApp.Cms.createBlogPost({
          payload: makeInput('listed-draft'),
        })
        const {blogPosts} = yield* internalApp.Cms.listBlogPosts({})

        expect(
          Array.findFirst(blogPosts, (one) => one.id === draft.id)
        ).toEqual(Option.some({...draft, createdAt: expect.any(Date)}))
        expect(
          Array.findFirst(
            blogPosts,
            (one) => one.slug === 'so-what-is-vexl-anyway'
          ).pipe(Option.map((one) => one.status))
        ).toEqual(Option.some('published'))
      })
    )
  })

  it('requires the admin token for editors on the internal server', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const websiteApp = yield* NodeTestingInternalAppWithoutToken
        expectErrorResponse(InvalidAdminTokenError)(
          yield* pipe(websiteApp.Cms.listBlogPosts({}), Effect.either)
        )
      })
    )
  })

  it('rejects a taken slug', async () => {
    await runPromiseInMockedEnvironment(
      Effect.gen(function* () {
        const internalApp = yield* NodeTestingInternalApp
        expectErrorResponse(BlogSlugTakenError)(
          yield* pipe(
            internalApp.Cms.createBlogPost({
              payload: makeInput('so-what-is-vexl-anyway'),
            }),
            Effect.either
          )
        )
      })
    )
  })
})
