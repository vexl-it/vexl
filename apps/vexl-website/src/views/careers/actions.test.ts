import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {applicationSections} from '../../content/application'
import {prepareUpload, submitApplication} from './actions'
import {documentType} from './files'

const id = 'bbff4422-f030-4bb1-bac7-e7c9212b581b'
vi.mock('../../content/careers', () => ({
  careersJobs: async () => [{id}],
}))

const upload = {
  path: 'cv',
  filename: 'resume.pdf',
  contentType: 'application/pdf',
  contentLength: 100,
}
const fields = [
  {field: {path: 'email', title: 'Email', type: 'Email'}, isRequired: true},
  {field: {path: 'cv', title: 'Résumé', type: 'File'}, isRequired: true},
  {
    field: {path: 'remote', title: 'Remote?', type: 'Boolean'},
    isRequired: false,
  },
]
const info = {
  id,
  status: 'Published',
  isListed: true,
  applicationFormDefinition: {sections: [{fields}]},
  surveyFormDefinitions: [],
}
const ok = (results: unknown) => Response.json({success: true, results})
const request = vi.fn<typeof fetch>()

describe('on-page applications', () => {
  beforeEach(() => {
    vi.stubEnv('ASHBY_API_KEY', 'test-only')
    vi.stubEnv('ASHBY_UPLOAD_ORIGIN', 'https://uploads.example.org')
    vi.stubGlobal('fetch', request)
  })
  afterEach(() => {
    request.mockReset()
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('only accepts listed jobs and requires credentials', async () => {
    expect(await submitApplication('unknown', new FormData())).toBe('failed')
    vi.stubEnv('ASHBY_API_KEY', '')
    expect(await applicationSections(id)).toBeUndefined()
    expect(await prepareUpload(id, upload)).toBeUndefined()
    expect(request).not.toHaveBeenCalled()
  })

  it('falls back to the hosted form for unsupported or incomplete forms', async () => {
    for (const result of [
      {...info, isListed: false},
      {...info, surveyFormDefinitions: [{id}]},
      {
        ...info,
        applicationFormDefinition: {
          sections: [
            {fields: [{...fields[0], visibilityCondition: {type: 'unknown'}}]},
          ],
        },
      },
    ]) {
      request.mockResolvedValueOnce(ok(result))
      expect(await applicationSections(id)).toBeUndefined()
    }
    vi.stubEnv('ASHBY_UPLOAD_ORIGIN', '')
    request.mockResolvedValueOnce(ok(info))
    expect(await applicationSections(id)).toBeUndefined()
  })

  it('infers missing résumé types without accepting conflicting or unknown formats', () => {
    expect(documentType('cv.PDF', '', 100)).toBe('application/pdf')
    expect(documentType('cv.doc', 'application/octet-stream', 100)).toBe(
      'application/msword'
    )
    expect(documentType('cv.docx', 'application/pdf', 100)).toBeUndefined()
    expect(documentType('cv.exe', '', 100)).toBeUndefined()
  })

  it('restricts upload requests to a file question, supported document and configured origin', async () => {
    expect(
      await prepareUpload(id, {...upload, contentLength: 11000000})
    ).toBeUndefined()
    expect(request).not.toHaveBeenCalled()
    request.mockResolvedValueOnce(ok(info))
    expect(await prepareUpload(id, {...upload, path: 'email'})).toBeUndefined()
    const signed = {
      url: 'https://uploads.example.org/',
      handle: 'test-handle',
      fields: {key: 'test'},
    }
    request.mockResolvedValueOnce(ok(info)).mockResolvedValueOnce(ok(signed))
    expect(await prepareUpload(id, upload)).toEqual(signed)
    request
      .mockResolvedValueOnce(ok(info))
      .mockResolvedValueOnce(ok({...signed, url: 'https://wrong.example.org/'}))
    expect(await prepareUpload(id, upload)).toBeUndefined()
  })

  it('keeps blocks private unless Ashby supplies a candidate message', async () => {
    const data = new FormData()
    data.set('email', 'applicant@example.invalid')
    data.set('cv', 'test-handle')
    for (const message of [undefined, null, '', '<p> &nbsp; </p>']) {
      const formMessages = {
        blocked: true,
        blockMessageForCandidateHtml: message,
      }
      request
        .mockResolvedValueOnce(ok(info))
        .mockResolvedValueOnce(ok({formMessages}))
      expect(await submitApplication(id, data)).toBe('success')
    }
    const formMessages = {
      blocked: true,
      blockMessageForCandidateHtml:
        '<p>Try again in <strong>30 days</strong>.</p><script>hidden</script>',
    }
    request
      .mockResolvedValueOnce(ok(info))
      .mockResolvedValueOnce(ok({formMessages}))
    expect(await submitApplication(id, data)).toEqual({
      blocked: 'Try again in 30 days.',
    })
  })

  it('checks required answers and forwards only defined fields and file handles', async () => {
    const data = new FormData()
    data.set('email', 'applicant@example.invalid')
    request.mockResolvedValueOnce(ok(info))
    expect(await submitApplication(id, data)).toBe('failed')
    data.set('cv', 'test-handle')
    data.set('remote', 'false')
    data.set('unexpected', 'discard')
    request
      .mockResolvedValueOnce(ok(info))
      .mockResolvedValueOnce(ok({formMessages: {blocked: false}}))
    expect(await submitApplication(id, data)).toBe('success')
    expect(request).toHaveBeenLastCalledWith(
      'https://api.ashbyhq.com/applicationForm.submit',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        body: JSON.stringify({
          jobPostingId: id,
          applicationForm: {
            fieldSubmissions: [
              {path: 'email', value: 'applicant@example.invalid'},
              {path: 'cv', value: 'test-handle'},
              {path: 'remote', value: false},
            ],
          },
          allowSubmissionForUnpublishedJobPosting: false,
        }),
      })
    )
    request
      .mockResolvedValueOnce(ok(info))
      .mockResolvedValueOnce(Response.json({success: false}))
    expect(await submitApplication(id, data)).toBe('failed')
  })
})
