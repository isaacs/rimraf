import { statSync } from 'fs'
import {
  afterEach,
  assert,
  beforeAll,
  describe,
  mockImport,
  stub,
  test,
  testdir,
} from 'ubqtest'
import type {
  RimrafAsyncOptions,
  RimrafOptions,
  RimrafSyncOptions,
} from '../src/index.js'
import { rimraf, rimrafSync } from '../src/index.js'

describe('mocky unit tests to select the correct function', () => {
  // don't mock rimrafManual, so we can test the platform switch
  const CALLS: any[] = []
  let USE_NATIVE = true
  const mocks = {
    useNative: {
      useNative: (opt: RimrafOptions) => {
        CALLS.push(['useNative', opt])
        return USE_NATIVE
      },
      useNativeSync: (opt: RimrafOptions) => {
        CALLS.push(['useNativeSync', opt])
        return USE_NATIVE
      },
    },
    pathArg: {
      pathArg: (path: string) => {
        CALLS.push(['pathArg', path])
        return path
      },
    },
    optArg: {
      optArg: (opt: RimrafOptions) => {
        CALLS.push(['optArg', opt])
        return opt
      },
      optArgSync: (opt: RimrafOptions) => {
        CALLS.push(['optArg', opt])
        return opt
      },
    },
    rimrafPosix: {
      rimrafPosix: async (path: string, opt: RimrafOptions) => {
        CALLS.push(['rimrafPosix', path, opt])
      },
      rimrafPosixSync: async (path: string, opt: RimrafOptions) => {
        CALLS.push(['rimrafPosixSync', path, opt])
      },
    },
    rimrafWindows: {
      rimrafWindows: async (path: string, opt: RimrafOptions) => {
        CALLS.push(['rimrafWindows', path, opt])
      },
      rimrafWindowsSync: async (path: string, opt: RimrafOptions) => {
        CALLS.push(['rimrafWindowsSync', path, opt])
      },
    },
    rimrafNative: {
      rimrafNative: async (path: string, opt: RimrafOptions) => {
        CALLS.push(['rimrafNative', path, opt])
      },
      rimrafNativeSync: async (path: string, opt: RimrafOptions) => {
        CALLS.push(['rimrafNativeSync', path, opt])
      },
    },
  }
  let rimraf: typeof import('../src/index.js').rimraf
  beforeAll(async () => {
    stub(process, 'platform', 'posix' as NodeJS.Platform)
    ;({ rimraf } = await mockImport(
      () => import('../src/index.js'),
      [
        [
          () => import('../src/use-native.js'),
          mocks.useNative as unknown as typeof import('../src/use-native.js'),
        ],
        [
          () => import('../src/path-arg.js'),
          mocks.pathArg as unknown as typeof import('../src/path-arg.js'),
        ],
        [
          () => import('../src/opt-arg.js'),
          mocks.optArg as unknown as typeof import('../src/opt-arg.js'),
        ],
        [
          () => import('../src/rimraf-posix.js'),
          mocks.rimrafPosix as unknown as typeof import('../src/rimraf-posix.js'),
        ],
        [
          () => import('../src/rimraf-windows.js'),
          mocks.rimrafWindows as unknown as typeof import('../src/rimraf-windows.js'),
        ],
        [
          () => import('../src/rimraf-native.js'),
          mocks.rimrafNative as unknown as typeof import('../src/rimraf-native.js'),
        ],
      ],
    ))
  })

  afterEach(() => (CALLS.length = 0))
  for (const useNative of [true, false]) {
    test(`main function, useNative=${useNative}`, () => {
      USE_NATIVE = useNative
      rimraf('path', { a: 1 } as unknown as RimrafAsyncOptions)
      rimraf.sync('path', { a: 2 } as unknown as RimrafSyncOptions)
      assert.equal(rimraf.rimraf, rimraf)
      assert.equal(rimraf.rimrafSync, rimraf.sync)
      assert.snapshot(CALLS)
    })
  }

  test('manual', () => {
    rimraf.manual('path', { a: 3 } as unknown as RimrafAsyncOptions)
    rimraf.manual.sync('path', { a: 4 } as unknown as RimrafSyncOptions)
    assert.equal(rimraf.manualSync, rimraf.manual.sync)
    assert.snapshot(CALLS)
  })

  test('native', () => {
    rimraf.native('path', { a: 5 } as unknown as RimrafAsyncOptions)
    rimraf.native.sync('path', { a: 6 } as unknown as RimrafSyncOptions)
    assert.equal(rimraf.nativeSync, rimraf.native.sync)
    assert.snapshot(CALLS)
  })

  test('posix', () => {
    rimraf.posix('path', { a: 7 } as unknown as RimrafAsyncOptions)
    rimraf.posix.sync('path', { a: 8 } as unknown as RimrafSyncOptions)
    assert.equal(rimraf.posixSync, rimraf.posix.sync)
    assert.snapshot(CALLS)
  })

  test('windows', () => {
    rimraf.windows('path', { a: 9 } as unknown as RimrafAsyncOptions)
    rimraf.windows.sync('path', { a: 10 } as unknown as RimrafSyncOptions)
    assert.equal(rimraf.windowsSync, rimraf.windows.sync)
    assert.snapshot(CALLS)
  })
})

describe('actually delete some stuff', () => {
  const fixture = {
    a: 'a',
    b: 'b',
    c: {
      d: 'd',
      e: 'e',
      f: {
        g: 'g',
        h: 'h',
        i: {
          j: 'j',
          k: 'k',
          l: 'l',
          m: {
            n: 'n',
            o: 'o',
          },
        },
      },
    },
  }
  test('sync', () => {
    const path = testdir(fixture)
    rimraf.sync(path)
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
  })
  test('async', async () => {
    const path = testdir(fixture)
    await rimraf(path)
    assert.throws(() => statSync(path), { code: 'ENOENT' })
  })
  test('invalid path in array deletes nothing, async', async () => {
    const path = testdir(fixture)
    await assert.rejects(rimraf([path, '/']), {
      code: 'ERR_PRESERVE_ROOT',
    })
    // give a deletion that was started anyway time to land
    await new Promise(res => setTimeout(res, 50))
    statSync(path + '/a')
  })
  test('invalid path in array deletes nothing, sync', () => {
    const path = testdir(fixture)
    assert.throws(() => rimraf.sync([path, '/']), {
      code: 'ERR_PRESERVE_ROOT',
    })
    statSync(path + '/a')
  })
})

test('accept array of paths as first arg', async () => {
  const ASYNC_CALLS: any[] = []
  const SYNC_CALLS: any[] = []
  const { rimraf, rimrafSync } = await mockImport(
    () => import('../src/index.js'),
    [
      [
        () => import('../src/use-native.js'),
        {
          useNative: () => true,
          useNativeSync: () => true,
        },
      ],
      [
        () => import('../src/rimraf-native.js'),
        {
          rimrafNative: async (path: string, opt: RimrafOptions) =>
            ASYNC_CALLS.push([path, opt]),
          rimrafNativeSync: (path: string, opt: RimrafOptions) =>
            SYNC_CALLS.push([path, opt]),
        } as unknown as typeof import('../src/rimraf-native.js'),
      ],
    ],
  )
  assert.equal(await rimraf(['a', 'b', 'c']), true)
  assert.equal(
    await rimraf(['i', 'j', 'k'], { x: 'ya' } as unknown as RimrafOptions),
    true,
  )
  assert.deepEqual(ASYNC_CALLS, [
    ['a', {}],
    ['b', {}],
    ['c', {}],
    ['i', { x: 'ya' }],
    ['j', { x: 'ya' }],
    ['k', { x: 'ya' }],
  ])

  assert.equal(rimrafSync(['x', 'y', 'z']), true)
  assert.equal(
    rimrafSync(['m', 'n', 'o'], {
      cat: 'chai',
    } as unknown as RimrafSyncOptions),
    true,
  )
  assert.deepEqual(SYNC_CALLS, [
    ['x', {}],
    ['y', {}],
    ['z', {}],
    ['m', { cat: 'chai' }],
    ['n', { cat: 'chai' }],
    ['o', { cat: 'chai' }],
  ])
})

describe('deleting globs', () => {
  const fixture = {
    a: 'a',
    b: 'b',
    c: {
      d: 'd',
      e: 'e',
      f: {
        g: 'g',
        h: 'h',
        i: {
          j: 'j',
          k: 'k',
          l: 'l',
          m: {
            n: 'n',
            o: 'o',
          },
        },
      },
    },
  }

  test('sync', () => {
    const cwd = testdir(fixture)
    rimrafSync('**/f/**/m', { glob: { cwd } })
    assert.throws(() => statSync(cwd + '/c/f/i/m'), Error)
    statSync(cwd + '/c/f/i/l')
  })
  test('async', async () => {
    const cwd = testdir(fixture)
    await rimraf('**/f/**/m', { glob: { cwd } })
    assert.throws(() => statSync(cwd + '/c/f/i/m'), Error)
    statSync(cwd + '/c/f/i/l')
  })
})
