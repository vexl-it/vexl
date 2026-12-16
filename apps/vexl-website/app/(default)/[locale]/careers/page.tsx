import {ArrowIcon} from '@/src/components/ArrowIcon'
import {careersJobs, jobSlug} from '@/src/content/careers'
import {pageCopy} from '@/src/copy/pageCopy'
import {localizedPath} from '@/src/i18n/locales'
import {pageMetadata} from '@/src/metadata'
import {type LocaleParams, resolveLocale} from '@/src/pageParams'
import {CareersHero, CareersPage, JobMeta} from '@/src/views/careers/Careers'
import {Array} from 'effect'
import {type Metadata} from 'next'

export const dynamic = 'force-dynamic'

export async function generateMetadata(props: LocaleParams): Promise<Metadata> {
  const locale = await resolveLocale(props)
  const t = pageCopy(locale, 'careers')
  return pageMetadata({
    locale,
    path: '/careers',
    title: t.text('meta.title'),
    description: t.text('meta.description'),
  })
}

const avatars = ['08', '05', '12', '03', '17', '22']

export default async function Careers(props: LocaleParams) {
  const locale = await resolveLocale(props)
  const t = pageCopy(locale, 'careers')
  const jobs = await careersJobs()
  const hasJobs = jobs && Array.isNonEmptyReadonlyArray(jobs)
  return (
    <CareersPage locale={locale} path="/careers">
      <CareersHero t={t} />
      <section id="roles" className="careers-roles">
        <h2 className="h3 careers-heading">
          {t('roles.heading')}
          {hasJobs ? (
            <span className="careers-count">{jobs.length}</span>
          ) : null}
        </h2>
        {hasJobs ? (
          <ul>
            {Array.map(jobs, (job, index) => (
              <li key={job.id}>
                <a
                  className="job-row"
                  href={localizedPath(locale, `/careers/${jobSlug(job)}`)}
                >
                  <img
                    alt=""
                    src={`/wf/brand/avatars/basic-${avatars[index % avatars.length]}.svg`}
                  />
                  <div>
                    <h3>{job.title}</h3>
                    <JobMeta job={job} t={t} />
                  </div>
                  <ArrowIcon className="job-arrow" />
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="careers-message">
            {t(jobs ? 'roles.empty' : 'roles.error')}
          </p>
        )}
      </section>
    </CareersPage>
  )
}
