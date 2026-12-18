import type { Dirent, Stats } from 'fs'
import { statSync, symlinkSync } from 'fs'
import * as PATH from 'path'
import { basename, parse, relative } from 'path'
import {
  assert,
  beforeAll,
  describe,
  mockImport,
  test,
  testdir,
} from 'ubqtest'
import { rimrafPosix, rimrafPosixSync } from '../src/rimraf-posix.js'
import * as fs from '../src/fs.js'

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

describe('actually delete some stuff', () => {
  const { statSync } = fs
  test('sync', () => {
    const path = testdir(fixture)
    rimrafPosixSync(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
    rimrafPosixSync(path, {}) // deleting a second time is OK
  })
  test('async', async () => {
    const path = testdir(fixture)
    await rimrafPosix(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
    assert.equal(
      await rimrafPosix(path, {}),
      true,
      'deleting a second time is OK',
    )
  })
})

test('throw unlink errors', async () => {
  const { rimrafPosix, rimrafPosixSync } = await mockImport(
    () => import('../src/rimraf-posix.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          unlinkSync: () => {
            throw Object.assign(new Error('cannot unlink'), {
              code: 'FOO',
            })
          },
          promises: {
            ...fs.promises,
            unlink: async () => {
              throw Object.assign(new Error('cannot unlink'), {
                code: 'FOO',
              })
            },
          },
        } as unknown as typeof fs,
      ],
    ],
  )
  const path = testdir(fixture)
  assert.throws(() => rimrafPosixSync(path, {}), { code: 'FOO' })
  await assert.rejects(rimrafPosix(path, {}), { code: 'FOO' })
})

test('throw rmdir errors', async () => {
  const { rimrafPosix, rimrafPosixSync } = await mockImport(
    () => import('../src/rimraf-posix.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          rmdirSync: () => {
            throw Object.assign(new Error('cannot rmdir'), { code: 'FOO' })
          },
          promises: {
            ...fs.promises,
            rmdir: async () => {
              throw Object.assign(new Error('cannot rmdir'), {
                code: 'FOO',
              })
            },
          },
        } as unknown as typeof fs,
      ],
    ],
  )
  const path = testdir(fixture)
  assert.throws(() => rimrafPosixSync(path, {}), { code: 'FOO' })
  await assert.rejects(rimrafPosix(path, {}), { code: 'FOO' })
})

test('throw unexpected readdir errors', async () => {
  const { rimrafPosix, rimrafPosixSync } = await mockImport(
    () => import('../src/rimraf-posix.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          readdirSync: () => {
            throw Object.assign(new Error('cannot readdir'), {
              code: 'FOO',
            })
          },
          promises: {
            ...fs.promises,
            readdir: async () => {
              throw Object.assign(new Error('cannot readdir'), {
                code: 'FOO',
              })
            },
          },
        } as unknown as typeof fs,
      ],
    ],
  )
  const path = testdir(fixture)
  assert.throws(() => rimrafPosixSync(path, {}), { code: 'FOO' })
  await assert.rejects(rimrafPosix(path, {}), { code: 'FOO' })
})

test('readdir ENOENT means the dir is already gone', async () => {
  const enoent = () =>
    Object.assign(new Error('no such dir'), { code: 'ENOENT' })
  const { rimrafPosix, rimrafPosixSync } = await mockImport(
    () => import('../src/rimraf-posix.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          readdirSync: () => {
            throw enoent()
          },
          promises: {
            ...fs.promises,
            readdir: async () => {
              throw enoent()
            },
          },
        } as unknown as typeof fs,
      ],
    ],
  )
  const path = testdir(fixture)
  assert.equal(rimrafPosixSync(path, {}), true)
  assert.equal(await rimrafPosix(path, {}), true)
  // the readdir is the mock, so nothing removed the dir
  assert(statSync(path).isDirectory())
})

describe('ignore ENOENTs from unlink/rmdir', () => {
  let rimrafPosix: typeof import('../src/rimraf-posix.js').rimrafPosix
  let rimrafPosixSync: typeof import('../src/rimraf-posix.js').rimrafPosixSync
  beforeAll(async () => {
    ;({ rimrafPosix, rimrafPosixSync } = await mockImport(
      () => import('../src/rimraf-posix.js'),
      [
        [
          () => import('../src/fs.js'),
          {
            // simulate a case where two rimrafs are happening in parallel,
            // so the deletion happens AFTER the readdir, but before ours.
            rmdirSync: (path: string) => {
              fs.rmdirSync(path)
              fs.rmdirSync(path)
            },
            unlinkSync: (path: string) => {
              fs.unlinkSync(path)
              fs.unlinkSync(path)
            },
            promises: {
              ...fs.promises,
              rmdir: async (path: string) => {
                fs.rmdirSync(path)
                return fs.promises.rmdir(path)
              },
              unlink: async (path: string) => {
                fs.unlinkSync(path)
                return fs.promises.unlink(path)
              },
            },
          } as unknown as typeof fs,
        ],
      ],
    ))
  })
  const { statSync } = fs
  test('sync', () => {
    const path = testdir(fixture)
    rimrafPosixSync(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
  })
  test('async', async () => {
    const path = testdir(fixture)
    await rimrafPosix(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
  })
})

describe('rimraffing root, do not actually rmdir root', () => {
  let ROOT: undefined | string = undefined
  let rimrafPosix: typeof import('../src/rimraf-posix.js').rimrafPosix
  let rimrafPosixSync: typeof import('../src/rimraf-posix.js').rimrafPosixSync
  beforeAll(async () => {
    ;({ rimrafPosix, rimrafPosixSync } = await mockImport(
      () => import('../src/rimraf-posix.js'),
      [
        [
          () => import('path'),
          {
            parse: (path: string) => {
              const p = parse(path)
              if (path === ROOT) {
                p.root = path
              }
              return p
            },
          },
        ],
      ],
    ))
  })
  test('async', async () => {
    ROOT = testdir(fixture)
    await rimrafPosix(ROOT, { preserveRoot: false })
    assert.equal(
      fs.statSync(ROOT).isDirectory(),
      true,
      'root still present',
    )
    assert.deepEqual(fs.readdirSync(ROOT), [], 'entries all gone')
  })
  test('sync', async () => {
    ROOT = testdir(fixture)
    rimrafPosixSync(ROOT, { preserveRoot: false })
    assert.equal(
      fs.statSync(ROOT).isDirectory(),
      true,
      'root still present',
    )
    assert.deepEqual(fs.readdirSync(ROOT), [], 'entries all gone')
  })
})

describe(
  'abort on signal',
  {
    skip: typeof AbortController === 'undefined' && 'no AbortController',
  },
  () => {
    test('sync', () => {
      const d = testdir(fixture)
      const ac = new AbortController()
      const { signal } = ac
      ac.abort(new Error('aborted rimraf'))
      assert.throws(() => rimrafPosixSync(d, { signal }), Error)
    })
    test('sync abort in filter', () => {
      const d = testdir(fixture)
      const ac = new AbortController()
      const { signal } = ac
      const opt = {
        signal,
        filter: (p: string, st: Stats | Dirent) => {
          if (basename(p) === 'g' && st.isFile()) {
            ac.abort(new Error('done'))
          }
          return true
        },
      }
      assert.throws(() => rimrafPosixSync(d, opt), { message: 'done' })
    })
    test('async', async () => {
      const d = testdir(fixture)
      const ac = new AbortController()
      const { signal } = ac
      const p = assert.rejects(rimrafPosix(d, { signal }), Error)
      ac.abort(new Error('aborted rimraf'))
      await p
    })
    test('async preaborted', async () => {
      const d = testdir(fixture)
      const ac = new AbortController()
      ac.abort(new Error('aborted rimraf'))
      const { signal } = ac
      await assert.rejects(rimrafPosix(d, { signal }), Error)
    })
  },
)

describe('filter function', () => {
  for (const f of ['i', 'j']) {
    describe(`filter=${f}`, () => {
      test('sync', () => {
        const dir = testdir(fixture)
        const saw: string[] = []
        const filter = (p: string) => {
          saw.push(relative(process.cwd(), p).replace(/\\/g, '/'))
          return basename(p) !== f
        }
        rimrafPosixSync(dir, { filter })
        assert.snapshot(
          saw.sort((a, b) => a.localeCompare(b, 'en')),
          'paths seen',
        )
        statSync(dir)
        statSync(dir + '/c')
        statSync(dir + '/c/f')
        statSync(dir + '/c/f/i')
        if (f === 'j') {
          statSync(dir + '/c/f/i/j')
        } else {
          assert.throws(() => statSync(dir + '/c/f/i/j'), Error)
        }
        assert.throws(() => statSync(dir + '/a'), Error)
        assert.throws(() => statSync(dir + '/b'), Error)
        assert.throws(() => statSync(dir + '/c/d'), Error)
        assert.throws(() => statSync(dir + '/c/e'), Error)
        assert.throws(() => statSync(dir + '/c/f/g'), Error)
        assert.throws(() => statSync(dir + '/c/f/h'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/k'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/l'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/m'), Error)
      })

      test('async', async () => {
        const dir = testdir(fixture)
        const saw: string[] = []
        const filter = (p: string) => {
          saw.push(relative(process.cwd(), p).replace(/\\/g, '/'))
          return basename(p) !== f
        }
        await rimrafPosix(dir, { filter })
        assert.snapshot(
          saw.sort((a, b) => a.localeCompare(b, 'en')),
          'paths seen',
        )
        statSync(dir)
        statSync(dir + '/c')
        statSync(dir + '/c/f')
        statSync(dir + '/c/f/i')
        if (f === 'j') {
          statSync(dir + '/c/f/i/j')
        } else {
          assert.throws(() => statSync(dir + '/c/f/i/j'), Error)
        }
        assert.throws(() => statSync(dir + '/a'), Error)
        assert.throws(() => statSync(dir + '/b'), Error)
        assert.throws(() => statSync(dir + '/c/d'), Error)
        assert.throws(() => statSync(dir + '/c/e'), Error)
        assert.throws(() => statSync(dir + '/c/f/g'), Error)
        assert.throws(() => statSync(dir + '/c/f/h'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/k'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/l'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/m'), Error)
      })

      test('async filter', async () => {
        const dir = testdir(fixture)
        const saw: string[] = []
        const filter = async (p: string) => {
          saw.push(relative(process.cwd(), p).replace(/\\/g, '/'))
          await new Promise(setImmediate)
          return basename(p) !== f
        }
        await rimrafPosix(dir, { filter })
        assert.snapshot(
          saw.sort((a, b) => a.localeCompare(b, 'en')),
          'paths seen',
        )
        statSync(dir)
        statSync(dir + '/c')
        statSync(dir + '/c/f')
        statSync(dir + '/c/f/i')
        if (f === 'j') {
          statSync(dir + '/c/f/i/j')
        } else {
          assert.throws(() => statSync(dir + '/c/f/i/j'), Error)
        }
        assert.throws(() => statSync(dir + '/a'), Error)
        assert.throws(() => statSync(dir + '/b'), Error)
        assert.throws(() => statSync(dir + '/c/d'), Error)
        assert.throws(() => statSync(dir + '/c/e'), Error)
        assert.throws(() => statSync(dir + '/c/f/g'), Error)
        assert.throws(() => statSync(dir + '/c/f/h'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/k'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/l'), Error)
        assert.throws(() => statSync(dir + '/c/f/i/m'), Error)
      })
    })
  }
})

describe('do not follow symlinks', () => {
  const fixture = {
    x: {
      z: '',
    },
    z: {
      a: '',
      b: { c: '' },
    },
  }
  const makeDir = () => {
    const d = testdir(fixture)
    symlinkSync('../z', d + '/x/y')
    return d
  }
  test('sync', () => {
    const d = makeDir()
    assert.equal(rimrafPosixSync(d + '/x', {}), true)
    statSync(d + '/z')
    statSync(d + '/z/a')
    statSync(d + '/z/b/c')
  })
  test('async', async () => {
    const d = makeDir()
    assert.equal(await rimrafPosix(d + '/x', {}), true)
    statSync(d + '/z')
    statSync(d + '/z/a')
    statSync(d + '/z/b/c')
  })
})
