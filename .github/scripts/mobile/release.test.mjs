import assert from 'node:assert/strict'
import test from 'node:test'
import {checkReviews, versionFor} from './release.mjs'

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
const verify = (...reviews) => checkReviews(reviews, 'head', 'Person1, person2')
test('requires two distinct authorized human approvals on the final revision', () => {
  verify(review(1), review(2), review(1, 'COMMENTED'))
  assert.throws(() => verify(review(1), review(1), review(3)))
  assert.throws(() => verify(review(1), review(2, 'APPROVED', 'old')))
  assert.throws(() => verify(review(1), review(2, 'APPROVED', 'head', 'Bot')))
  for (const state of ['DISMISSED', 'CHANGES_REQUESTED']) {
    assert.throws(() => verify(review(1), review(2), review(2, state)))
  }
})
