'use client'

import {createPageCopy} from '@vexl-next/website-utils/src/pageCopy'
import {Array, Record} from 'effect'
import {useEffect, useState, type SubmitEvent} from 'react'
import {ArrowIcon} from '../../components/ArrowIcon'
import {type Question, type Sections} from '../../content/application'
import {type CopyKey} from '../../copy/copyFiles'
import {type PageCopy} from '../../copy/pageCopy'
import {prepareUpload, submitApplication, type Submission} from './actions'
import {acceptedFiles, documentType} from './files'

type Copy = PageCopy<'careers'>

function Control({
  question,
  t,
}: {
  readonly question: Question
  readonly t: Copy
}) {
  const {field, isRequired} = question
  const props = {name: field.path, required: isRequired}
  switch (field.type) {
    case 'LongText':
      return <textarea {...props} rows={4} maxLength={10000} />
    case 'File':
      return <input {...props} type="file" accept={acceptedFiles} />
    case 'Boolean':
    case 'ValueSelect':
    case 'MultiValueSelect': {
      const multiple = field.type === 'MultiValueSelect'
      const options =
        field.type === 'Boolean'
          ? [
              {label: t.text('form.yes'), value: 'true'},
              {label: t.text('form.no'), value: 'false'},
            ]
          : (field.selectableValues ?? [])
      return (
        <select {...props} multiple={multiple}>
          {multiple ? null : <option value="">{t.text('form.select')}</option>}
          {Array.map(options, (option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )
    }
    default: {
      const types = {
        Email: 'email',
        Phone: 'tel',
        SocialLink: 'url',
        String: 'text',
        Date: 'date',
        Number: 'number',
      }
      return (
        <input
          {...props}
          type={types[field.type]}
          step={field.type === 'Number' ? 'any' : undefined}
          autoComplete={field.path === '_systemfield_name' ? 'name' : undefined}
          pattern={field.type === 'String' ? '.*\\S.*' : undefined}
        />
      )
    }
  }
}

function FormFields({
  sections,
  t,
}: {
  readonly sections: Sections
  readonly t: Copy
}) {
  return Array.map(sections, (section, index) => (
    <div key={index} className="job-fields">
      {section.title ? <h3>{section.title}</h3> : null}
      {section.descriptionPlain ? <p>{section.descriptionPlain}</p> : null}
      {Array.map(section.fields, (question) => (
        <label
          key={question.field.path}
          className={
            question.field.type === 'Email' ||
            question.field.path === '_systemfield_name'
              ? 'job-short'
              : undefined
          }
        >
          <span>
            {question.field.title}
            {question.isRequired ? (
              <span className="job-required" aria-hidden="true">
                {' '}
                *
              </span>
            ) : (
              <small> · {t('form.optional')}</small>
            )}
          </span>
          {question.descriptionPlain ? (
            <small>{question.descriptionPlain}</small>
          ) : null}
          <Control t={t} question={question} />
          {question.field.type === 'File' ? (
            <small>{t('form.files')}</small>
          ) : null}
        </label>
      ))}
    </div>
  ))
}

async function uploadDocument(id: string, path: string, file: File) {
  const upload = await prepareUpload(id, {
    path,
    filename: file.name,
    contentType: file.type,
    contentLength: file.size,
  })
  if (!upload) return undefined
  const body = new FormData()
  body.append('Content-Type', file.type)
  for (const [key, value] of Record.toEntries(upload.fields))
    body.append(key, value)
  body.append('file', file)
  const response = await fetch(upload.url, {
    method: 'POST',
    body,
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    signal: AbortSignal.timeout(60000),
  })
  return response.ok ? upload.handle : undefined
}

interface Props {
  readonly jobId: string
  readonly sections: Sections
  readonly copy: Record.ReadonlyRecord<CopyKey<'careers'>, string>
  readonly applyUrl: string
}

export function ApplicationForm({jobId, sections, copy, applyUrl}: Props) {
  const t = createPageCopy('careers', copy)
  const [status, setStatus] = useState<
    'loading' | 'ready' | 'sending' | 'invalidFile' | Submission
  >('loading')
  useEffect(() => {
    setStatus('ready')
  }, [])
  const sending = status === 'sending'

  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending) return
    const data = new FormData(event.currentTarget)
    setStatus('sending')
    try {
      for (const [path, file] of Array.fromIterable(data.entries())) {
        if (typeof file === 'string') continue
        data.delete(path)
        if (!file.name) continue
        const type = documentType(file.name, file.type, file.size)
        if (!type) {
          setStatus('invalidFile')
          return
        }
        const uploadFile =
          file.type === type ? file : new File([file], file.name, {type})
        const handle = await uploadDocument(jobId, path, uploadFile)
        if (!handle) {
          setStatus('failed')
          return
        }
        data.set(path, handle)
      }
      setStatus(await submitApplication(jobId, data))
    } catch {
      setStatus('failed')
    }
  }

  return (
    <section id="apply" className="job-form-section">
      <div className="job-form">
        <img
          alt=""
          width={68}
          src="/wf/63088c60442a08324b0046b6_glasses-yellow.webp"
        />
        {status === 'success' || typeof status === 'object' ? (
          <div role="status" tabIndex={-1} ref={(node) => node?.focus()}>
            <h2 className="h3">
              {t(status === 'success' ? 'form.success' : 'form.blocked')}
            </h2>
            <p>{status === 'success' ? t('form.thanks') : status.blocked}</p>
          </div>
        ) : (
          <>
            <h2 className="h3">{t('form.title')}</h2>
            <p>{t('form.privacy')}</p>
            <noscript>
              {t('form.noJs')}{' '}
              <a href={applyUrl} rel="noreferrer">
                {t('roles.hosted')}
              </a>
            </noscript>
            <form method="post" onSubmit={submit} aria-busy={sending}>
              <fieldset disabled={status === 'loading' || sending}>
                <FormFields sections={sections} t={t} />
                {status === 'invalidFile' || status === 'failed' ? (
                  <p role="alert">
                    {t(
                      status === 'invalidFile'
                        ? 'form.invalidFile'
                        : 'form.failed'
                    )}{' '}
                    {status === 'failed' ? (
                      <a href={applyUrl} target="_blank" rel="noreferrer">
                        {t('roles.hosted')}
                      </a>
                    ) : null}
                  </p>
                ) : null}
                <button type="submit" className="button">
                  {t(sending ? 'form.sending' : 'form.submit')}{' '}
                  <ArrowIcon className="is-black" />
                </button>
              </fieldset>
            </form>
          </>
        )}
      </div>
    </section>
  )
}
