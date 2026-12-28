import {fathomSources} from '@vexl-next/website-utils/src/FathomAnalytics'
import {withSecurityHeaders} from '@vexl-next/website-utils/src/securityHeaders'
import {Option} from 'effect'
import {NextResponse, type NextRequest} from 'next/server'
import {blogPageCount, blogPosts, findBlogPost} from './src/content/blog'
import {
  careersJobs,
  careersUnavailableHeader,
  findJob,
} from './src/content/careers'
import {type Locale} from './src/i18n/locales'
import {parseListPage} from './src/pageParams'
import {loadEvents, pastEventsPageCount} from './src/views/community/events'

// Not '/404': Vercel serves a rewrite to the 404 page with status 200
const UNMATCHED_PATH = '/_unmatched'
const CONTENT_PATH =
  /^(?:\/(cs))?\/(careers|post|blog\/page|community\/page)\/([^/]+)$/

async function contentExists(pathname: string): Promise<boolean | undefined> {
  const [, cs, kind, param = ''] = CONTENT_PATH.exec(pathname) ?? []
  if (kind === undefined) return true
  if (kind === 'careers') {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*-[a-fA-F0-9]{8}$/.test(param)) return false
    const jobs = await careersJobs()
    return jobs && Option.isSome(findJob(jobs, param))
  }
  const locale: Locale = cs === undefined ? 'en' : 'cs'
  if (kind === 'post' && param === 'rss.xml') return locale === 'en'
  if (kind === 'post')
    return Option.isSome(findBlogPost(await blogPosts(locale), param))
  if (kind === 'blog/page')
    return Option.isSome(
      parseListPage(param, blogPageCount(await blogPosts(locale)))
    )
  return Option.isSome(
    parseListPage(param, pastEventsPageCount((await loadEvents()).past))
  )
}

/**
 * Every response the proxy sees gets the security headers (config redirects
 * run before it).
 *
 * Next only sends real 404 HTML for URLs no route matches; a request-time
 * page that calls notFound() gets a JS-only shell. So unknown posts and page
 * numbers are rewritten to an unmatched URL before they reach their route.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const exists = await contentExists(request.nextUrl.pathname).catch(
    // Content-service is down: let the page fail and report it
    () => true
  )
  return withSecurityHeaders(
    request,
    {
      ...fathomSources,
      img: ['https://resources.vexl.it', ...fathomSources.img],
      frame: ['https://www.youtube-nocookie.com'],
    },
    (init) => {
      if (exists === false)
        return NextResponse.rewrite(new URL(UNMATCHED_PATH, request.url), init)
      init.request.headers.delete(careersUnavailableHeader)
      if (exists === undefined)
        init.request.headers.set(careersUnavailableHeader, '1')
      return NextResponse.next(init)
    }
  )
}
