import {FetchHttpClient, HttpApiClient} from '@effect/platform'
import {type BlogPost, type CmsEvent} from '@vexl-next/domain/src/general/cms'
import {type LegalDocuments} from '@vexl-next/domain/src/general/legalDocuments'
import {ContentInternalApiSpecification} from '@vexl-next/rest-api/src/services/content/internalSpecification'
import {Config, Duration, Effect, Schema} from 'effect'
import {cacheSuccess} from './cache'

const CACHE_TTL = Duration.seconds(60)

export class ContentServiceError extends Schema.TaggedError<ContentServiceError>(
  'ContentServiceError'
)('ContentServiceError', {content: Schema.String}) {}

const websiteClient = Effect.gen(function* () {
  const baseUrl = yield* Config.string('CONTENT_SERVICE_URL')
  const client = yield* HttpApiClient.make(ContentInternalApiSpecification, {
    baseUrl,
  })
  return client.Website
})

type WebsiteClient = Effect.Effect.Success<typeof websiteClient>

function cachedContent<A, E extends {readonly _tag: string}>(
  content: string,
  request: (website: WebsiteClient) => Effect.Effect<A, E>
): () => Promise<A> {
  const fetchContent = websiteClient.pipe(
    Effect.flatMap(request),
    Effect.provide(FetchHttpClient.layer),
    Effect.tapError((error) =>
      Effect.sync(() => {
        // The tag only: decode errors carry the response payload
        console.error(
          `Loading ${content} from content-service failed: ${error._tag}`
        )
      })
    ),
    Effect.mapError(() => new ContentServiceError({content}))
  )
  return cacheSuccess(fetchContent, CACHE_TTL)
}

export const loadPublishedBlogPosts: () => Promise<readonly BlogPost[]> =
  cachedContent('blog posts', (website) =>
    Effect.map(website.getPublishedBlogPosts({}), (res) => res.blogPosts)
  )

export const loadPublishedEvents: () => Promise<readonly CmsEvent[]> =
  cachedContent('events', (website) =>
    Effect.map(website.getPublishedEvents({}), (res) => res.events)
  )

/** The English documents, the binding ones; the site shows no translations. */
export const loadLegalDocuments: () => Promise<LegalDocuments> = cachedContent(
  'legal documents',
  (website) =>
    Effect.map(
      website.getLegalDocuments({urlParams: {locale: 'en'}}),
      (res) => res.documents
    )
)
