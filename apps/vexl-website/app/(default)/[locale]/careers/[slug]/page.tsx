import {ArrowIcon} from '@/src/components/ArrowIcon'
import {applicationSections} from '@/src/content/application'
import {toReact} from '@/src/content/blogRichText'
import {careersJobs, findJob} from '@/src/content/careers'
import {sanitizeJobHtml} from '@/src/content/sanitizePostHtml'
import {copyPages} from '@/src/copy/copyFiles'
import {pageCopy} from '@/src/copy/pageCopy'
import {localizedPath} from '@/src/i18n/locales'
import {pageMetadata} from '@/src/metadata'
import {resolveLocale} from '@/src/pageParams'
import {ApplicationForm} from '@/src/views/careers/ApplicationForm'
import {CareersPage, JobMeta} from '@/src/views/careers/Careers'
import {Option} from 'effect'
import {type Metadata} from 'next'
import {notFound} from 'next/navigation'
import {cache} from 'react'

interface Props {
  readonly params: Promise<{locale: string; slug: string}>
}

export const dynamic = 'force-dynamic'

const resolveJob = cache(async (slug: string) => {
  const jobs = await careersJobs()
  return jobs
    ? Option.getOrElse(findJob(jobs, slug), () => notFound())
    : undefined
})

export async function generateMetadata(props: Props): Promise<Metadata> {
  const locale = await resolveLocale(props)
  const {slug} = await props.params
  const job = await resolveJob(slug)
  if (!job) return {robots: {index: false}}
  return pageMetadata({
    locale,
    path: `/careers/${slug}`,
    title: `${job.title} | ${pageCopy(locale, 'careers').text('meta.title')}`,
    description: `${job.title} · ${job.location}`,
  })
}

export default async function JobPage(props: Props) {
  const locale = await resolveLocale(props)
  const {slug} = await props.params
  const job = await resolveJob(slug)
  const t = pageCopy(locale, 'careers')
  const sections = job ? await applicationSections(job.id) : undefined
  const apply = sections ? (
    <div className="job-apply">
      <a href="#apply" className="button">
        {t('roles.apply')} <ArrowIcon className="careers-down" />
      </a>
    </div>
  ) : job?.applyUrl ? (
    <div className="job-apply">
      <a
        href={job.applyUrl}
        className="button"
        target="_blank"
        rel="noreferrer"
      >
        {t('roles.hosted')} <ArrowIcon className="is-black" />
      </a>
      <p>{t('roles.handoff')}</p>
    </div>
  ) : null

  return (
    <CareersPage locale={locale} path={`/careers/${slug}`}>
      <article className="job-detail">
        <a className="job-back" href={localizedPath(locale, '/careers#roles')}>
          <ArrowIcon className="careers-left" /> {t('roles.back')}
        </a>
        {job ? (
          <>
            <h1 className="h1">{job.title}</h1>
            <JobMeta job={job} t={t} />
            {apply}
            <div className="job-description legal-document">
              {toReact(sanitizeJobHtml(job.descriptionHtml))}
            </div>
            {sections ? (
              <ApplicationForm
                jobId={job.id}
                sections={sections}
                copy={copyPages.careers[locale]}
                applyUrl={job.applyUrl}
              />
            ) : (
              apply
            )}
          </>
        ) : (
          <p className="careers-message">{t('roles.error')}</p>
        )}
      </article>
    </CareersPage>
  )
}
