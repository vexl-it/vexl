import {Array, Option, Schema} from 'effect'
import {careersJobs} from './careers'

const Question = Schema.Struct({
  isRequired: Schema.Boolean,
  descriptionPlain: Schema.optional(Schema.NullOr(Schema.String)),
  visibilityCondition: Schema.optional(Schema.Null),
  field: Schema.Struct({
    path: Schema.NonEmptyString,
    title: Schema.NonEmptyString,
    type: Schema.Literal(
      'String',
      'Email',
      'Phone',
      'LongText',
      'Date',
      'Number',
      'Boolean',
      'File',
      'ValueSelect',
      'MultiValueSelect',
      'SocialLink'
    ),
    selectableValues: Schema.optional(
      Schema.NullOr(
        Schema.Array(
          Schema.Struct({label: Schema.String, value: Schema.String})
        )
      )
    ),
  }),
})
const Sections = Schema.NonEmptyArray(
  Schema.Struct({
    title: Schema.optional(Schema.NullOr(Schema.String)),
    descriptionPlain: Schema.optional(Schema.NullOr(Schema.String)),
    fields: Schema.Array(Question),
  })
)
export type Question = typeof Question.Type
export type Sections = typeof Sections.Type

const JobInfo = Schema.Struct({
  id: Schema.UUID,
  status: Schema.Literal('Published'),
  isListed: Schema.Literal(true),
  applicationFormDefinition: Schema.Struct({sections: Sections}),
  surveyFormDefinitions: Schema.optional(Schema.Tuple()),
})

export const questions = (sections: Sections) =>
  Array.flatMap(sections, (section) => section.fields)

export function uploadOrigin(): string | undefined {
  const value = process.env.ASHBY_UPLOAD_ORIGIN
  if (!value || !process.env.ASHBY_API_KEY) return undefined
  const url = URL.parse(value)
  return url?.protocol === 'https:' && url.origin === value
    ? url.origin
    : undefined
}

export async function ashbyRequest<A, I>(
  method:
    | 'jobPosting.info'
    | 'file.createFileUploadHandle'
    | 'applicationForm.submit',
  body: object,
  result: Schema.Schema<A, I>
): Promise<A | undefined> {
  const key = process.env.ASHBY_API_KEY
  if (!key) return undefined
  try {
    const response = await fetch(`https://api.ashbyhq.com/${method}`, {
      method: 'POST',
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
    if (!response.ok) return undefined
    const decoded = Schema.decodeUnknownOption(
      Schema.Struct({
        success: Schema.Literal(true),
        results: result,
      })
    )(await response.json())
    return Option.getOrUndefined(decoded)?.results
  } catch {
    // Ashby responses can include the applicant's answers.
    return undefined
  }
}

export async function applicationSections(
  jobPostingId: string
): Promise<Sections | undefined> {
  if (!process.env.ASHBY_API_KEY) return undefined
  const jobs = await careersJobs()
  if (!jobs || !Array.some(jobs, (job) => job.id === jobPostingId))
    return undefined
  const info = await ashbyRequest('jobPosting.info', {jobPostingId}, JobInfo)
  if (info?.id !== jobPostingId) return undefined
  const {sections} = info.applicationFormDefinition
  const fields = questions(sections)
  if (!Array.isNonEmptyArray(fields)) return undefined
  for (const {field} of fields) {
    if (field.type === 'File' && !uploadOrigin()) return undefined
    if (
      (field.type === 'ValueSelect' || field.type === 'MultiValueSelect') &&
      !field.selectableValues?.length
    )
      return undefined
  }
  return sections
}
