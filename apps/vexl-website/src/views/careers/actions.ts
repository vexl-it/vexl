'use server'

import {Array, Option, Schema} from 'effect'
import {
  applicationSections,
  ashbyRequest,
  questions,
  uploadOrigin,
  type Question,
} from '../../content/application'
import {readableText} from '../../content/blogRichText'
import {sanitizeJobHtml} from '../../content/sanitizePostHtml'
import {documentType} from './files'

const Upload = Schema.Struct({
  handle: Schema.NonEmptyString,
  url: Schema.String,
  fields: Schema.Record({key: Schema.String, value: Schema.String}),
})

const UploadRequest = Schema.Struct({
  path: Schema.NonEmptyString,
  filename: Schema.String.pipe(
    Schema.maxLength(255),
    Schema.pattern(/^[^/\\\p{Cc}]+$/u)
  ),
  contentType: Schema.String,
  contentLength: Schema.Number,
})

export async function prepareUpload(jobPostingId: string, input: unknown) {
  const parsed = Schema.decodeUnknownOption(UploadRequest)(input)
  if (Option.isNone(parsed)) return undefined
  const {path, filename, contentType, contentLength} = parsed.value
  if (documentType(filename, contentType, contentLength) !== contentType)
    return undefined
  const sections = await applicationSections(jobPostingId)
  if (
    !sections ||
    !Array.some(
      questions(sections),
      ({field}) => field.type === 'File' && field.path === path
    )
  )
    return undefined
  const upload = await ashbyRequest(
    'file.createFileUploadHandle',
    {
      fileUploadContext: 'ApplicationForm',
      filename,
      contentType,
      contentLength,
    },
    Upload
  )
  if (!upload || URL.parse(upload.url)?.origin !== uploadOrigin())
    return undefined
  return upload
}

const Submitted = Schema.Struct({
  formMessages: Schema.Struct({
    blocked: Schema.Boolean,
    blockMessageForCandidateHtml: Schema.optional(Schema.NullOr(Schema.String)),
  }),
})

function fieldValue({field}: Question, values: readonly string[]) {
  const [first] = values
  if (!first || (field.type !== 'MultiValueSelect' && values.length !== 1))
    return undefined
  switch (field.type) {
    case 'Boolean':
      return first === 'true' ? true : first === 'false' ? false : undefined
    case 'Number':
      return Number.isFinite(Number(first)) ? Number(first) : undefined
    case 'Email':
      return /^[^\s@]+@[^\s@]+$/.test(first) ? first : undefined
    case 'MultiValueSelect':
    case 'ValueSelect':
      if (
        !Array.every(values, (value) =>
          Array.some(
            field.selectableValues ?? [],
            (choice) => choice.value === value
          )
        )
      )
        return undefined
      return field.type === 'MultiValueSelect' ? values : first
    default:
      return first
  }
}

export type Submission = 'success' | 'failed' | {readonly blocked: string}

export async function submitApplication(
  jobPostingId: string,
  data: FormData
): Promise<Submission> {
  if (!(data instanceof FormData)) return 'failed'
  const sections = await applicationSections(jobPostingId)
  if (!sections) return 'failed'
  const fieldSubmissions = []
  for (const question of questions(sections)) {
    const {path} = question.field
    const entries = data.getAll(path)
    if (
      !Array.every(
        entries,
        (entry): entry is string => typeof entry === 'string'
      )
    )
      return 'failed'
    const values = Array.filter(
      Array.map(entries, (entry) => entry.trim()),
      (value) => value !== ''
    )
    if (!question.isRequired && !Array.isNonEmptyArray(values)) continue
    const value = fieldValue(question, values)
    if (value === undefined) return 'failed'
    fieldSubmissions.push({path, value})
  }
  const result = await ashbyRequest(
    'applicationForm.submit',
    {
      jobPostingId,
      applicationForm: {fieldSubmissions},
      allowSubmissionForUnpublishedJobPosting: false,
    },
    Submitted
  )
  if (!result) return 'failed'
  const {blocked, blockMessageForCandidateHtml} = result.formMessages
  // Ashby asks us to keep application limits private unless it supplies a candidate message.
  if (blocked && blockMessageForCandidateHtml) {
    const message = readableText(
      sanitizeJobHtml(blockMessageForCandidateHtml)
    ).trim()
    if (message) return {blocked: message}
  }
  return 'success'
}
