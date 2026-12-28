import {execFileSync} from 'node:child_process'
import {appendFileSync, existsSync, readFileSync, writeFileSync} from 'node:fs'

import {
  betaPath,
  changelog,
  finalize,
  formatPreview,
  fromInputs,
  latest,
  marker,
  render,
} from './changelog.mjs'

const config = 'apps/mobile/app.config.ts'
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

export function checkReviews(reviews, head, reviewerIds) {
  if (
    !Array.isArray(reviewerIds) ||
    reviewerIds.length < 2 ||
    !reviewerIds.every((id) => Number.isSafeInteger(id) && id > 0) ||
    new Set(reviewerIds).size !== reviewerIds.length
  )
    throw new Error(
      'Expected at least two unique GitHub user IDs in reviewers.json'
    )
  const approvals = new Set()
  for (const {user, state, commit_id} of reviews) {
    if (user?.type !== 'User' || !reviewerIds.includes(user.id)) continue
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

function fileAt(path, ref) {
  const file = api('contents/' + path + '?ref=' + ref)
  if (file.encoding !== 'base64') throw new Error('Cannot read ' + path)
  return Buffer.from(file.content, 'base64').toString('utf8')
}

function authorize(path) {
  const ota = path === 'ota'
  const sha = execFileSync('git', ['rev-parse', 'HEAD'], {
    encoding: 'utf8',
  }).trim()
  if (process.env.MOBILE_RELEASES_ENABLED !== 'true')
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
          p.user.id === 374721416 &&
          p.user.login === 'vexl-mobile-prepare[bot]')
  )
  if (!pr) throw new Error('Expected the merged, unmodified release PR')
  const files = ota ? [] : api('pulls/' + pr.number + '/files')
  const promote = path === marker && !files.some((f) => f.filename === config)
  const tree = (id) => api('git/commits/' + id).tree.sha
  if (!promote && tree(sha) !== tree(pr.head.sha))
    throw new Error('Merged tree differs from approved revision')
  const reviews = api(
    'pulls/' + pr.number + '/reviews?per_page=100',
    '--paginate',
    '--slurp'
  ).flat()
  // Sync and reruns may check out a release older than a reviewer revocation.
  const reviewerIds = JSON.parse(
    fileAt('.github/scripts/mobile/reviewers.json', 'refs/heads/main')
  )
  checkReviews(reviews, pr.head.sha, reviewerIds)
  if (ota) return
  const expected = new Set([path])
  if (path === marker) expected.add(changelog)
  if (!promote) expected.add(config)
  if (
    files.some((f) => f.previous_filename || !expected.delete(f.filename)) ||
    expected.size
  )
    throw new Error('Unexpected release PR files')
  return {sha, promote, head: pr.head.sha}
}

export function betaTarget(platform, group, groups, publicId) {
  if (!['android', 'ios', 'both'].includes(platform))
    throw new Error('Invalid beta platform')
  if (platform === 'android') {
    if (group) throw new Error('Android beta cannot select a TestFlight group')
    return {platform}
  }
  const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
  const id = JSON.parse(groups || '{}')[group]
  if (
    !group ||
    !/^[a-z0-9_-]+$/i.test(group) ||
    typeof id !== 'string' ||
    !uuid.test(id) ||
    !uuid.test(publicId) ||
    id.toLowerCase() === publicId.toLowerCase()
  )
    throw new Error('Select one allowlisted private TestFlight group')
  return {platform, group, id}
}

function target(platform, group) {
  return betaTarget(
    platform,
    group,
    process.env.MOBILE_BETA_GROUPS,
    process.env.TESTFLIGHT_GROUP_ID
  )
}

function output(key, value) {
  appendFileSync(process.env.GITHUB_OUTPUT, key + '=' + value + '\n')
}

function readBeta() {
  return existsSync(betaPath)
    ? JSON.parse(readFileSync(betaPath, 'utf8'))
    : null
}

function promotionSource(beta, version, code, ref) {
  if (
    beta?.platform !== 'both' ||
    beta.version !== version ||
    beta.code !== code
  )
    throw new Error('Promotion requires the current two-platform beta')
  const [commit] = api(
    'commits?sha=' + ref + '&path=' + betaPath + '&per_page=1'
  )
  const sha = commit?.sha
  if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Missing beta commit')
  const runs = api(
    'actions/workflows/mobile-beta.yaml/runs?branch=main&event=push&status=success&head_sha=' +
      sha
  )
  if (
    !runs.workflow_runs.some(
      (run) =>
        run.head_sha === sha &&
        run.conclusion === 'success' &&
        run.event === 'push' &&
        run.head_branch === 'main'
    )
  )
    throw new Error('Expected a successful approved beta run for ' + sha)
  return sha
}

function heading(version, code) {
  return 'Vexl ' + version + ' (' + code + ')'
}

function prepare(mode, source) {
  const {RETRIES, PLATFORM, TESTFLIGHT_GROUP = '', BETA_CODE} = process.env
  const {notes, preview} = fromInputs({
    platform: PLATFORM,
    notes: process.env.RELEASE_NOTES,
    notes_cs: process.env.NOTES_CS,
  })
  const expected = process.env.SOURCE_SHA
  const retries = Number(RETRIES || 0)
  const beta = mode.startsWith('beta-')
  const promote = mode === 'promote'
  if (!beta && (PLATFORM !== 'both' || TESTFLIGHT_GROUP))
    throw new Error('Platform and group selection are for beta only')
  if (promote ? retries !== 0 : BETA_CODE)
    throw new Error(
      'Use a beta code only for promotion and leave retries at zero'
    )
  const bump = mode.replace(/^beta-/, '')
  if (!promote && !['next', 'rebuild'].includes(bump))
    throw new Error('Invalid release mode')
  const {version, code} = versionFor(
    source,
    promote ? 'current' : bump,
    new Date(),
    retries
  )
  if (!promote && expected && expected !== process.env.GITHUB_SHA)
    throw new Error('main changed after the notes audit')
  const title = heading(version, code)
  let github
  let destination = 'Production'
  if (beta) {
    const selected = target(PLATFORM, TESTFLIGHT_GROUP)
    writeFileSync(
      betaPath,
      JSON.stringify({version, code, ...selected, notes}, null, 2) + '\n'
    )
    destination =
      'Beta · ' +
      PLATFORM +
      (selected.id
        ? ' · TestFlight ' + selected.group + ' (' + selected.id + ')'
        : '')
  } else {
    const current = readFileSync(changelog, 'utf8')
    let snapshot = current
    const release = {
      version,
      code,
      date: new Date().toISOString().slice(0, 10),
    }
    if (promote) {
      if (BETA_CODE !== String(code))
        throw new Error('Enter the current beta build number')
      const sha = promotionSource(
        readBeta(),
        version,
        code,
        process.env.GITHUB_SHA
      )
      destination = 'Promote beta to production · source ' + sha
      if (expected && expected !== sha)
        throw new Error('Beta changed after the notes audit')
      release.betaSha = sha
      snapshot = fileAt(changelog, sha)
    } else {
      release.stagingRun = process.env.GITHUB_RUN_ID
    }
    if (
      existsSync(marker) &&
      JSON.parse(readFileSync(marker, 'utf8')).code >= code
    )
      throw new Error('Build already released')
    const finalized = finalize(current, snapshot, release, notes)
    github = latest(finalized, release).github
    writeFileSync(changelog, finalized)
    writeFileSync(marker, JSON.stringify(release, null, 2) + '\n')
  }
  if (!promote)
    writeFileSync(
      config,
      source.replace(
        versionPattern,
        'const VERSION_CODE = ' + code + "\nconst VERSION = '" + version + "'"
      )
    )
  const body = [
    `## ${title}`,
    `**${destination}**`,
    formatPreview(preview, github),
  ]
  writeFileSync(process.env.RUNNER_TEMP + '/body', body.join('\n\n') + '\n')
  output('title', mode + ' ' + title)
  output('marker', beta ? betaPath : marker)
}

function authorizeBeta({version, code}) {
  authorize(betaPath)
  const beta = readBeta()
  const selected = target(beta.platform, beta.group || '')
  if (beta.version !== version || beta.code !== code || beta.id !== selected.id)
    throw new Error('Beta version or group changed')
  render(beta.notes, beta.platform)
  const platforms =
    selected.platform === 'both' ? ['ios', 'android'] : [selected.platform]
  output('platform', selected.platform)
  output('platforms', JSON.stringify(platforms))
}

function authorizeProduction({version, code}, publishing) {
  const {sha, promote, head} = authorize(marker)
  const raw = readFileSync(marker, 'utf8')
  const release = JSON.parse(raw)
  if (release.version !== version || release.code !== code)
    throw new Error('Release version mismatch')
  const entry = latest(readFileSync(changelog, 'utf8'), release).github
  if (
    promote &&
    (fileAt(marker, head) !== raw ||
      latest(fileAt(changelog, head), release).github !== entry)
  )
    throw new Error('Promotion differs from approved marker or release notes')
  const source = promote ? promotionSource(readBeta(), version, code, sha) : sha
  if (release.betaSha !== (promote ? source : undefined))
    throw new Error('Unexpected beta source')
  if (publishing && !promote) {
    if (!/^\d+$/.test(release.stagingRun))
      throw new Error('Missing staging run')
    const {artifacts} = api('actions/runs/' + release.stagingRun + '/artifacts')
    if (!artifacts.some((a) => a.name === 'staging-apk-' + head && !a.expired))
      throw new Error('Missing staging APK for the approved commit')
  }
  const apk = {platform: 'android', profile: 'productionApk'}
  const stores = [
    {platform: 'ios', profile: 'production'},
    {platform: 'android', profile: 'production'},
  ]
  output('source', source)
  output('builds', JSON.stringify(promote ? [apk] : [...stores, apk]))
}

if (import.meta.main) {
  const [, , command, argument] = process.argv
  const source = readFileSync(config, 'utf8')
  if (command === 'prepare') {
    prepare(argument, source)
  } else {
    const current = versionFor(source, 'current')
    if (command === 'authorize-beta') authorizeBeta(current)
    else if (command === 'authorize' || command === 'authorize-sync')
      authorizeProduction(current, command === 'authorize')
    else if (command === 'authorize-ota') authorize('ota')
    else throw new Error('Unknown command')
    output('version', current.version)
    output('code', current.code)
  }
}
