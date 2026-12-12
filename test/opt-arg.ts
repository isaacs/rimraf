import { assert, test } from 'ubqtest'
import { optArg as oa, optArgSync as oas } from '../src/opt-arg.js'
import type {
  RimrafAsyncOptions,
  RimrafSyncOptions,
} from '../src/index.js'

const asyncOpt = { a: 1 } as unknown as RimrafAsyncOptions
const syncOpt = { s: 1 } as unknown as RimrafSyncOptions

test('basic option handling', () => {
  assert.deepEqual<unknown>(
    oa(asyncOpt),
    asyncOpt,
    'returns equivalent object if provided',
  )
  assert.deepEqual<unknown>(
    oas(syncOpt),
    oa(syncOpt),
    'optArgSync does the same thing',
  )
  assert.deepEqual<unknown>(oa(), {}, 'returns new object otherwise')
  assert.deepEqual<unknown>(
    oas(),
    {},
    'returns new object otherwise, sync',
  )

  //@ts-expect-error
  assert.throws(() => oa(true), Error)
  //@ts-expect-error
  assert.throws(() => oa(null), Error)
  //@ts-expect-error
  assert.throws(() => oa('hello'), Error)
  //@ts-expect-error
  assert.throws(() => oa({ maxRetries: 'banana' }), Error)
})

test('every kind of invalid option value', () => {
  // skip them when it's undefined, and skip the case
  // where they're all undefined, otherwise try every
  // possible combination of the values here.
  const badBool = [undefined, 1, null, 'x', {}]
  const badNum = [undefined, true, false, null, 'x', '1', {}]
  const badStr = [
    undefined,
    { toString: () => 'hi' },
    /hi/,
    Symbol.for('hi'),
  ]
  const wrong: unknown[] = []
  for (const preserveRoot of badBool) {
    for (const tmp of badStr) {
      for (const maxRetries of badNum) {
        for (const retryDelay of badNum) {
          for (const backoff of badNum) {
            for (const maxBackoff of badNum) {
              if (
                preserveRoot === undefined &&
                maxRetries === undefined &&
                retryDelay === undefined &&
                backoff === undefined &&
                maxBackoff === undefined &&
                tmp === undefined
              ) {
                continue
              }
              try {
                oa({
                  //@ts-expect-error
                  preserveRoot,
                  //@ts-expect-error
                  maxRetries,
                  //@ts-expect-error
                  retryDelay,
                  //@ts-expect-error
                  backoff,
                  //@ts-expect-error
                  maxBackoff,
                  //@ts-expect-error
                  tmp,
                })
                wrong.push({
                  preserveRoot,
                  maxRetries,
                  retryDelay,
                  backoff,
                  maxBackoff,
                  tmp,
                })
              } catch (_) {}
            }
          }
        }
      }
    }
  }
  assert.deepEqual(wrong, [], 'expected throw for invalid options')
})

test('test every allowed combination', () => {
  const goodBool = [undefined, true, false]
  // note that a few of these actually aren't *valid*,
  // but it's verifying what the initial opt checker does.
  const goodNum = [undefined, 1, Math.pow(2, 32), -1]
  const goodStr = [undefined, 'hi']
  for (const preserveRoot of goodBool) {
    for (const tmp of goodStr) {
      for (const maxRetries of goodNum) {
        for (const retryDelay of goodNum) {
          for (const backoff of goodNum) {
            for (const maxBackoff of goodNum) {
              const opt = {
                preserveRoot,
                maxRetries,
                retryDelay,
                backoff,
                maxBackoff,
                tmp,
              }
              assert.deepEqual<unknown>(oa(opt), opt)
            }
          }
        }
      }
    }
  }
})

test('glob option handling', () => {
  assert.deepEqual(oa({ glob: true }), {
    glob: { absolute: true, withFileTypes: false },
  })
  const gws = oa({
    signal: { x: 1 } as unknown as AbortSignal,
    glob: true,
  })
  assert.deepEqual<unknown>(gws, {
    signal: { x: 1 },
    glob: { absolute: true, signal: { x: 1 }, withFileTypes: false },
  })
  assert.equal(gws.signal, gws.glob?.signal)
  assert.deepEqual(oa({ glob: { nodir: true } }), {
    glob: { absolute: true, nodir: true, withFileTypes: false },
  })
  const gwsg = oa({
    signal: { x: 1 } as unknown as AbortSignal,
    glob: { nodir: true },
  })
  assert.deepEqual<unknown>(gwsg, {
    signal: { x: 1 },
    glob: {
      absolute: true,
      nodir: true,
      withFileTypes: false,
      signal: { x: 1 },
    },
  })
  assert.equal(gwsg.signal, gwsg.glob?.signal)
  assert.deepEqual<unknown>(
    oa({
      signal: { x: 1 } as unknown as AbortSignal,
      glob: { nodir: true, signal: { y: 1 } as unknown as AbortSignal },
    }),
    {
      signal: { x: 1 },
      glob: {
        absolute: true,
        nodir: true,
        signal: { y: 1 },
        withFileTypes: false,
      },
    },
  )
})
