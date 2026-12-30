import {
  codes,
  MAXBACKOFF,
  MAXRETRIES,
  RATE,
  retryBusy,
  retryBusySync,
} from '../src/retry-busy.js'

import { assert, describe, test } from 'ubqtest'

test('default settings', () => {
  assert.snapshot({
    MAXBACKOFF,
    RATE,
    MAXRETRIES,
    codes,
  })
})

test('basic working operation when no errors happen', async () => {
  let calls = 0
  const arg: string = 'path'
  const opt = {}
  const method = (a: string, b?: unknown) => {
    assert.equal(a, arg, 'got first argument')
    assert.equal(b, undefined, 'did not get another argument')
    calls++
  }
  const asyncMethod = async (a: string, b?: unknown) => method(a, b)
  const rBS = retryBusySync(method)
  rBS(arg, opt)
  assert.equal(calls, 1)
  const rB = retryBusy(asyncMethod)
  await rB(arg, opt).then(() => assert.equal(calls, 2))
})

describe('retry when known error code thrown', () => {
  for (const code of codes) {
    test(code, async () => {
      let thrown = false
      let calls = 0
      const arg = 'path'
      const opt = {}
      const method = (a: string, b?: unknown) => {
        assert.equal(a, arg, 'got first argument')
        assert.equal(b, undefined, 'did not get another argument')
        if (!thrown) {
          thrown = true
          assert.equal(calls, 0, 'first call')
          calls++
          throw Object.assign(new Error(code), { path: a, code })
        } else {
          assert.equal(calls, 1, 'second call')
          calls++
          thrown = false
        }
      }
      const asyncMethod = async (a: string, b?: unknown) => method(a, b)
      const rBS = retryBusySync(method)
      rBS(arg, opt)
      assert.equal(calls, 2)
      calls = 0
      const rB = retryBusy(asyncMethod)
      await rB(arg, opt).then(() => assert.equal(calls, 2))
    })
  }
})

describe('retry and eventually give up', () => {
  const opt = {
    maxBackoff: 2,
    maxRetries: 2,
  }

  for (const code of codes) {
    test(code, async () => {
      let calls = 0
      const arg = 'path'
      const method = (a: string, b?: unknown) => {
        assert.equal(a, arg, 'got first argument')
        assert.equal(b, undefined, 'did not get another argument')
        calls++
        throw Object.assign(new Error(code), { path: a, code })
      }
      const asyncMethod = async (a: string, b?: unknown) => method(a, b)
      const rBS = retryBusySync(method)
      assert.throws(() => rBS(arg, opt), { path: arg, code })
      assert.equal(calls, 3)
      calls = 0
      const rB = retryBusy(asyncMethod)
      await assert
        .rejects(rB(arg, opt), Error)
        .then(() => assert.equal(calls, 3))
    })
  }
})

test('throw unknown error gives up right away', async () => {
  const arg = 'path'
  const opt = {}
  const method = (a: string, b?: unknown) => {
    assert.equal(a, arg, 'got first argument')
    assert.equal(b, undefined, 'did not get another argument')
    throw Object.assign(new Error('nope'))
  }
  const asyncMethod = async (a: string, b?: unknown) => method(a, b)
  const rBS = retryBusySync(method)
  assert.throws(() => rBS(arg, opt), { message: 'nope' })
  const rB = retryBusy(asyncMethod)
  await assert.rejects(rB(arg, opt), { message: 'nope' })
})

test('maxRetries: 0 disables retries', async () => {
  const opt = { maxRetries: 0, maxBackoff: 0 }
  let calls = 0
  const method = (a: string) => {
    calls++
    throw Object.assign(new Error('EBUSY'), { path: a, code: 'EBUSY' })
  }
  assert.throws(() => retryBusySync(method)('path', opt), {
    path: 'path',
    code: 'EBUSY',
  })
  assert.equal(calls, 1)
  calls = 0
  await assert.rejects(
    retryBusy(async (a: string) => method(a))('path', opt),
    { path: 'path', code: 'EBUSY' },
  )
  assert.equal(calls, 1)
})

test('maxBackoff: 0 skips the backoff phase', async () => {
  let calls = 0
  const method = async (a: string) => {
    calls++
    throw Object.assign(new Error('EBUSY'), { path: a, code: 'EBUSY' })
  }
  await assert.rejects(
    retryBusy(method)('path', { maxRetries: 2, maxBackoff: 0 }),
    { path: 'path', code: 'EBUSY' },
  )
  assert.equal(calls, 3)
})
