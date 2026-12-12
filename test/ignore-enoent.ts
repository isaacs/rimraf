import { assert, test } from 'ubqtest'
import { ignoreENOENT, ignoreENOENTSync } from '../src/ignore-enoent.js'

const enoent = () => Object.assign(new Error('no ent'), { code: 'ENOENT' })
const eperm = () => Object.assign(new Error('eperm'), { code: 'EPERM' })

test('async', async () => {
  assert.equal(
    await ignoreENOENT(Promise.reject(enoent())),
    undefined,
    'enoent is fine',
  )
  await assert.rejects(
    ignoreENOENT(Promise.reject(eperm())),
    { code: 'EPERM' },
    'eperm is not',
  )
  const rethrow = new Error('rethrow')
  await assert.rejects(
    ignoreENOENT(Promise.reject(eperm()), rethrow),
    { message: rethrow.message },
    'or rethrows passed in error',
  )
})

test('sync', () => {
  const throwEnoent = () => {
    throw enoent()
  }
  const throwEperm = () => {
    throw eperm()
  }
  ignoreENOENTSync(throwEnoent) // enoent is fine sync
  assert.throws(
    () => ignoreENOENTSync(throwEperm),
    { code: 'EPERM' },
    'eperm is not fine sync',
  )
  const rethrow = new Error('rethrow')
  assert.throws(
    () => ignoreENOENTSync(throwEperm, rethrow),
    { message: rethrow.message },
    'or rethrows passed in error',
  )
})
