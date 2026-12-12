import { assert, mockImport, test } from 'ubqtest'

// verify that every function in the root is *Sync, and every
// function is fs.promises is the promisified version of fs[method],
// and that when the cb returns an error, the promised version fails,
// and when the cb returns data, the promisified version resolves to it.
import realFS from 'fs'
import realFSP from 'fs/promises'
import * as fs from '../src/fs.js'
import { useNative } from '../src/use-native.js'

type MockCb = (e: Error | null, m?: string) => void
type MockFsCb = Record<string, (cb: MockCb) => void>
type MockFsPromise = Record<string, () => Promise<void>>

const mockFs = (fs: MockFsCb = {}, fsp: MockFsPromise = {}) =>
  mockImport(
    () => import('../src/fs.js'),
    [
      [() => import('fs'), fs as unknown as typeof realFS],
      [
        () => import('fs/promises'),
        { default: { ...realFSP, ...fsp } as unknown as typeof realFSP },
      ],
    ],
  )

const mockFSMethodPass =
  (method: string) =>
  (...args: unknown[]) => {
    process.nextTick(() => (args.at(-1) as MockCb)(null, method))
  }
const mockFSPromiseMethodPass = (_method: string) => () =>
  new Promise<void>((resolve, _reject) => {
    resolve()
  })
const mockFSMethodFail =
  (_: string) =>
  (...args: unknown[]) => {
    process.nextTick(() => (args.at(-1) as MockCb)(new Error('oops')))
  }
const mockFSPromiseMethodFail = (_method: string) => () =>
  new Promise<void>((_resolve, reject) => {
    reject(new Error('oops'))
  })

const mockFSPass: MockFsCb = {}
const mockFSFail: MockFsCb = {}
const mockFSPromisesFail: MockFsPromise = {}
const mockFSPromisesPass: MockFsPromise = {}

// set up our pass/fails for the next tests
for (const method of Object.keys(fs.promises)) {
  mockFSPass[method] = mockFSMethodPass(method)
  mockFSPromisesPass[method] = mockFSPromiseMethodPass(method)
  mockFSFail[method] = mockFSMethodFail(method)
  mockFSPromisesFail[method] = mockFSPromiseMethodFail(method)
}

test('promise and sync methods match', () => {
  assert(fs.promises instanceof Object)
  for (const method of Object.keys(fs.promises)) {
    // of course fs.rm is missing when we shouldn't use native :)
    // also, readdirSync is clubbed to always return file types
    if (method !== 'rm' || useNative()) {
      assert(
        (realFS as unknown as MockFsCb)[method] instanceof Function,
        `real fs.${method} is a function`,
      )
      if (method !== 'readdir') {
        assert.equal(
          (fs as unknown as MockFsCb)[`${method}Sync`],
          (realFS as unknown as MockFsCb)[`${method}Sync`],
          `has ${method}Sync`,
        )
      }
    }
  }

  // doesn't have any sync versions that aren't promisified
  for (const method of Object.keys(fs)) {
    if (method === 'promises') {
      continue
    }
    const m = method.replace(/Sync$/, '')
    assert(
      (fs.promises as unknown as MockFsCb)[m] instanceof Function,
      `fs.promises.${m} is a function`,
    )
  }
})

test('passing resolves promise', async () => {
  const fs = await mockFs(mockFSPass, mockFSPromisesPass)
  for (const [m, fn] of Object.entries(
    fs.promises as unknown as MockFsPromise,
  )) {
    assert.deepEqual(
      await fn(),
      undefined,
      `${m} is a Promise<void> method`,
    )
  }
})

test('failing rejects promise', async () => {
  const fs = await mockFs(mockFSFail, mockFSPromisesFail)

  for (const [m, fn] of Object.entries(
    fs.promises as unknown as MockFsPromise,
  )) {
    await assert.rejects(
      fn(),
      { message: 'oops' },
      `got expected value for ${m}`,
    )
  }
})

test('readdirSync', async () => {
  const args: unknown[][] = []
  const fs = await mockFs({ readdirSync: (...a) => args.push(a) })
  fs.readdirSync('x')
  assert.deepEqual(args, [['x', { withFileTypes: true }]])
})
