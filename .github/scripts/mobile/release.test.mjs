import assert from 'node:assert/strict'
import test from 'node:test'
import {checkReviews, versionFor} from './release.mjs'
import reviewerIds from './reviewers.json' with {type: 'json'}

const source = "const VERSION_CODE = 261200301\nconst VERSION = '26.12.3'"
const december = new Date('2026-12-30Z')

test('CalVer advances the patch, resets in January and reserves the last two digits for uploads', () => {
  assert.deepEqual(versionFor(source, 'next', december), {
    version: '26.12.4',
    code: 261200400,
  })
  assert.deepEqual(versionFor(source, 'next', new Date('2027-01-01Z')), {
    version: '27.1.0',
    code: 270100000,
  })
  assert.deepEqual(versionFor(source, 'rebuild', december), {
    version: '26.12.3',
    code: 261200302,
  })
  assert.deepEqual(versionFor(source, 'next', december, 2), {
    version: '26.12.4',
    code: 261200402,
  })
  assert.throws(() => versionFor(source, 'next', december, 100))
  assert.throws(() => versionFor(source.replace('301', '399'), 'rebuild'))
  assert.throws(() =>
    versionFor(source.replace('301', '400'), 'next', december)
  )
})

const review = (id, state = 'APPROVED', commit_id = 'head', type = 'User') => ({
  user: {id, login: 'person' + id, type},
  state,
  commit_id,
})
test('the protected list authorizes accounts by numeric ID even after a rename', () => {
  const [first, second] = reviewerIds
  const renamed = review(first)
  renamed.user.login = 'renamed'
  checkReviews([renamed, review(second)], 'head', reviewerIds)
  const reusedLogin = review(first)
  reusedLogin.user.id = Math.max(...reviewerIds) + 1
  assert.throws(
    () => checkReviews([reusedLogin, review(second)], 'head', reviewerIds),
    /Two current/
  )
})

test('rejects invalid reviewer lists even with two approvals', () => {
  for (const ids of [null, '1,2', [], [1], [1, 2, 1], [1, 2, '3'], [1, 2, 0]]) {
    assert.throws(
      () => checkReviews([review(1), review(2)], 'head', ids),
      /reviewers.json/
    )
  }
})

test('requires two distinct authorized human approvals on the final revision', () => {
  const verify = (...reviews) => checkReviews(reviews, 'head', [1, 2])
  verify(review(1), review(2), review(1, 'COMMENTED'))
  assert.throws(() => verify(review(1), review(1), review(3)))
  assert.throws(() => verify(review(1), review(2, 'APPROVED', 'old')))
  assert.throws(() => verify(review(1), review(2, 'APPROVED', 'head', 'Bot')))
  for (const state of ['DISMISSED', 'CHANGES_REQUESTED']) {
    assert.throws(() => verify(review(1), review(2), review(2, state)))
  }
})
