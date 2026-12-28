import {execFileSync} from 'node:child_process'
import {appendFileSync, readFileSync, writeFileSync} from 'node:fs'

const config = 'apps/mobile/app.config.ts'
const notes = '.github/mobile-release.md'
const versionPattern =
  /^const VERSION_CODE = (\d{9})\nconst VERSION = '(\d{2})\.([1-9]\d?)\.(0|[1-9]\d{0,2})'$/m

export function versionFor(source, mode, date = new Date(), retries = 0) {
  const match = source.match(versionPattern)
  if (!match) throw new Error('Expected CalVer constants in app.config.ts')
  const [code, year, month, patch] = match.slice(1).map(Number)
  const period = year * 100 + month
  const current = (date.getUTCFullYear() % 100) * 100 + date.getUTCMonth() + 1
  if (
    month < 1 ||
    month > 12 ||
    Math.floor(code / 100) !== period * 1000 + patch
  )
    throw new Error('VERSION and VERSION_CODE disagree')

  let upload = code % 100
  let nextYear = year
  let nextMonth = month
  let nextPatch = patch
  if (mode === 'rebuild') {
    upload++
  } else if (mode === 'next') {
    if (current < period) throw new Error('Cannot go back in time')
    nextYear = date.getUTCFullYear() % 100
    nextMonth = date.getUTCMonth() + 1
    nextPatch = current === period ? patch + 1 : 0
    upload = 0
  } else if (mode !== 'current') throw new Error('Unknown release mode')
  if (!Number.isInteger(retries) || retries < 0)
    throw new Error('Invalid retry count')
  upload += retries
  if (nextPatch > 999 || upload > 99)
    throw new Error('Release counter exhausted')
  return {
    version: [nextYear, nextMonth, nextPatch].join('.'),
    code: nextYear * 10000000 + nextMonth * 100000 + nextPatch * 100 + upload,
  }
}

export function checkReviews(reviews, head, reviewers) {
  const allowed = new Set(
    reviewers.split(',').map((name) => name.trim().toLowerCase())
  )
  const approvals = new Set()
  for (const {user, state, commit_id} of reviews) {
    if (user?.type !== 'User' || !allowed.has(user.login.toLowerCase()))
      continue
    if (state === 'COMMENTED' || state === 'PENDING') continue
    if (state === 'APPROVED' && commit_id === head) approvals.add(user.id)
    else approvals.delete(user.id)
  }
  if (approvals.size < 2)
    throw new Error('Two current human release approvals required')
}

const api = (path, ...args) =>
  JSON.parse(
    execFileSync('gh', ['api', 'repos/vexl-it/vexl/' + path, ...args], {
      encoding: 'utf8',
    })
  )

function authorize(ota) {
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim()
  const {
    MOBILE_RELEASE_BOT,
    MOBILE_RELEASE_REVIEWERS,
    MOBILE_RELEASES_ENABLED,
  } = process.env
  if (MOBILE_RELEASES_ENABLED !== 'true')
    throw new Error('Mobile publishing is disabled')
  const pr = api('commits/' + sha + '/pulls').find(
    (p) =>
      p.merged_at &&
      p.merge_commit_sha === sha &&
      p.base.ref === 'main' &&
      p.head.repo?.full_name === 'vexl-it/vexl' &&
      (ota
        ? p.head.ref.startsWith('release/ota-')
        : p.head.ref === 'release/mobile-' + p.head.sha &&
          p.user.type === 'Bot' &&
          p.user.login === MOBILE_RELEASE_BOT)
  )
  if (!pr) throw new Error('Expected the merged, unmodified staging PR')
  const tree = (id) => api('git/commits/' + id).tree.sha
  if (tree(sha) !== tree(pr.head.sha))
    throw new Error('Merged tree differs from staging')
  const reviews = api(
    'pulls/' + pr.number + '/reviews?per_page=100',
    '--paginate',
    '--slurp'
  ).flat()
  checkReviews(reviews, pr.head.sha, MOBILE_RELEASE_REVIEWERS)
}

if (import.meta.main) {
  const [, , command, argument] = process.argv
  const source = readFileSync(config, 'utf8')
  const {version, code} =
    command === 'prepare'
      ? versionFor(
          source,
          argument,
          new Date(),
          Number(process.env.RETRIES || 0)
        )
      : versionFor(source, 'current')
  const heading = '## Vexl ' + version + ' (' + code + ')'
  if (command === 'prepare') {
    const body = process.env.RELEASE_NOTES?.trim()
    if (!body || [...body].length > 500)
      throw new Error(
        'Provide 1–500 characters of release notes for Google Play'
      )
    writeFileSync(notes, heading + '\n\n' + body + '\n')
    writeFileSync(
      config,
      source.replace(
        versionPattern,
        'const VERSION_CODE = ' + code + "\nconst VERSION = '" + version + "'"
      )
    )
  } else if (command === 'authorize') {
    authorize(false)
    if (!readFileSync(notes, 'utf8').startsWith(heading + '\n\n'))
      throw new Error('Release notes mismatch')
  } else if (command === 'authorize-ota') {
    authorize(true)
  } else throw new Error('Unknown command')
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    'version=' + version + '\ncode=' + code + '\n'
  )
}
