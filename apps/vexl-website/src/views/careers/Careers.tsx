import {Array, Option, pipe} from 'effect'
import React from 'react'
import {ArrowIcon} from '../../components/ArrowIcon'
import {FooterBar} from '../../components/Footer'
import {GlobalStyles} from '../../components/GlobalStyles'
import {Navbar} from '../../components/Navbar'
import {type Job} from '../../content/careers'
import {type PageCopy} from '../../copy/pageCopy'
import {type Locale} from '../../i18n/locales'

type Copy = PageCopy<'careers'>

export function CareersPage({
  locale,
  path,
  children,
}: {
  readonly locale: Locale
  readonly path: string
  readonly children: React.ReactNode
}) {
  return (
    <div className="page-wrapper">
      <Navbar locale={locale} path={path} />
      <GlobalStyles />
      <main className="main-wrapper">
        <div className="container is-base-pading careers">{children}</div>
      </main>
      <FooterBar locale={locale} />
    </div>
  )
}

export function CareersHero({t}: {readonly t: Copy}) {
  return (
    <section className="careers-hero">
      <div>
        <h1 className="h1">{t('hero.title')}</h1>
        <p>{t('hero.text')}</p>
        <a href="#roles" className="button">
          {t('hero.cta')} <ArrowIcon className="careers-down" />
        </a>
      </div>
      <div className="careers-art">
        <img
          className="careers-photo"
          src="/wf/brand/vibes/vexl-x-sl-meetup.webp"
          {...t.attr('alt', 'hero.photo')}
        />
        <div className="careers-sticker">
          <img alt="" src="/wf/6316ed77de654cc4234cd8ce_glasses-black.webp" />
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 70 66"
          fill="none"
          stroke="currentColor"
          strokeWidth="6"
          strokeLinecap="round"
        >
          <path d="M12 12 38 38M4 51 24 55M57 4 58 26" />
        </svg>
      </div>
    </section>
  )
}

export function JobMeta({job, t}: {readonly job: Job; readonly t: Copy}) {
  const locations = pipe(
    [
      job.location,
      ...Array.map(job.secondaryLocations ?? [], ({location}) => location),
    ],
    Array.dedupe,
    Array.join(', ')
  )
  const label = (key: string, fallback: string) =>
    Option.match(
      Array.findFirst(t.keys, (candidate) => candidate === key),
      {
        onSome: t,
        onNone: () => fallback,
      }
    )
  return (
    <p className="job-meta">
      {locations}
      {job.workplaceType ? (
        <> · {label(`workplace.${job.workplaceType}`, job.workplaceType)}</>
      ) : null}
      {' · '}
      {label(`employment.${job.employmentType}`, job.employmentType)}
    </p>
  )
}
