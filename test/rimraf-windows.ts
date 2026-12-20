import type { Dirent, Mode, Stats } from 'fs'
import { statSync } from 'fs'
import { basename, parse, relative } from 'path'
import { symlinkSync } from 'fs'
import {
  afterAll,
  afterEach,
  assert,
  beforeAll,
  describe,
  mockImport,
  test,
  testdir,
} from 'ubqtest'
import * as FS from '../src/fs.js'
import { rimrafWindows, rimrafWindowsSync } from '../src/rimraf-windows.js'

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
  // simulate annoying windows semantics, where an unlink or rmdir
  // may take an arbitrary amount of time.  we only delay unlinks,
  // to ensure that we will get an error when we try to rmdir.
  const {
    statSync,
    promises: { unlink },
  } = FS

  const danglers: Promise<void>[] = []
  const unlinkLater = (path: string) => {
    const p = new Promise<void>(res => {
      setTimeout(() => void unlink(path).then(res, res), 100)
    })
    danglers.push(p)
  }
  const fsMock = {
    unlinkSync: (path: string) => unlinkLater(path),
    promises: {
      ...FS.promises,
      unlink: async (path: string) => unlinkLater(path),
    },
  }

  // but actually do wait to clean them up, though
  afterAll(async () => {
    await Promise.all(danglers)
  })

  let rimrafPosix: typeof import('../src/rimraf-posix.js').rimrafPosix
  let rimrafPosixSync: typeof import('../src/rimraf-posix.js').rimrafPosixSync
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafPosix, rimrafPosixSync } = await mockImport(
      () => import('../src/rimraf-posix.js'),
      [[() => import('../src/fs.js'), fsMock as unknown as typeof FS]],
    ))
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [[() => import('../src/fs.js'), fsMock as unknown as typeof FS]],
    ))
  })

  describe('posix does not work here', () => {
    test('sync', () => {
      const path = testdir(fixture)
      assert.throws(() => rimrafPosixSync(path, {}), Error)
    })
    test('async', async () => {
      const path = testdir(fixture)
      await assert.rejects(() => rimrafPosix(path, {}), Error)
    })
  })

  test('sync', () => {
    const path = testdir(fixture)
    rimrafWindowsSync(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
    assert.equal(
      rimrafWindowsSync(path, {}),
      true,
      'deleting a second time is OK',
    )
  })

  test('async', async () => {
    const path = testdir(fixture)
    await rimrafWindows(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
    assert.equal(
      await rimrafWindows(path, {}),
      true,
      'deleting a second time is OK',
    )
  })
})

describe('throw unlink errors', () => {
  let threwAsync = false
  let threwSync = false
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return FS.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'FOO',
              })
            },
            promises: {
              ...FS.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return FS.promises.unlink(path)
                }
                threwAsync = true
                throw Object.assign(new Error('cannot unlink'), {
                  code: 'FOO',
                })
              },
            },
          } as unknown as typeof FS,
        ],
      ],
    ))
  })
  // nest to clean up the mess
  test('sync', () => {
    const path = testdir({ test: fixture }) + '/test'
    assert.throws(() => rimrafWindowsSync(path, {}), { code: 'FOO' })
  })
  test('async', async () => {
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafWindows(path, {}), { code: 'FOO' })
  })
})

describe('ignore ENOENT unlink errors', () => {
  const threwAsync = false
  let threwSync = false
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              FS.unlinkSync(path)
              if (threwSync) {
                return
              }
              threwSync = true
              FS.unlinkSync(path)
            },
            promises: {
              ...FS.promises,
              unlink: async (path: string) => {
                FS.unlinkSync(path)
                if (threwAsync) {
                  return
                }
                threwSync = true
                FS.unlinkSync(path)
              },
            },
          } as unknown as typeof FS,
        ],
      ],
    ))
  })
  // nest to clean up the mess
  test('sync', () => {
    const path = testdir({ test: fixture }) + '/test'
    assert.equal(rimrafWindowsSync(path, {}), true, 'enoent no problems')
  })
  test('async', async () => {
    const path = testdir({ test: fixture }) + '/test'
    assert.equal(await rimrafWindows(path, {}), true, 'enoent no problems')
  })
})

describe('throw rmdir errors', () => {
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/fs.js'),
          {
            rmdirSync: () => {
              throw Object.assign(new Error('cannot rmdir'), {
                code: 'FOO',
              })
            },
            promises: {
              ...FS.promises,
              rmdir: async () => {
                throw Object.assign(new Error('cannot rmdir'), {
                  code: 'FOO',
                })
              },
            },
          } as unknown as typeof FS,
        ],
      ],
    ))
  })
  test('sync', () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    assert.throws(() => rimrafWindowsSync(path, {}), { code: 'FOO' })
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafWindows(path, {}), { code: 'FOO' })
  })
})

describe('throw unexpected readdir errors', () => {
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/readdir-or-error.js'),
          await mockImport(
            () => import('../src/readdir-or-error.js'),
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
                    ...FS.promises,
                    readdir: async () => {
                      throw Object.assign(new Error('cannot readdir'), {
                        code: 'FOO',
                      })
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          ),
        ],
      ],
    ))
  })
  test('sync', () => {
    // nest to clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    assert.throws(() => rimrafWindowsSync(path, {}), { code: 'FOO' })
  })
  test('async', async () => {
    // nest to clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafWindows(path, {}), { code: 'FOO' })
  })
})

test('readdir ENOENT means the dir is already gone', async () => {
  const enoent = () =>
    Object.assign(new Error('no such dir'), { code: 'ENOENT' })
  const { rimrafWindows, rimrafWindowsSync } = await mockImport(
    () => import('../src/rimraf-windows.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          readdirSync: () => {
            throw enoent()
          },
          promises: {
            ...FS.promises,
            readdir: async () => {
              throw enoent()
            },
          },
        } as unknown as typeof FS,
      ],
    ],
  )
  const path = testdir(fixture)
  assert.equal(rimrafWindowsSync(path, {}), true)
  assert.equal(await rimrafWindows(path, {}), true)
  // the readdir is the mock, so nothing removed the dir
  assert(statSync(path).isDirectory())
})

describe('handle EPERMs on unlink by trying to chmod 0o666', () => {
  const CHMODS: unknown[] = []
  let threwAsync = false
  let threwSync = false
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/fix-eperm.js'),
          await mockImport(
            () => import('../src/fix-eperm.js'),
            [
              [
                () => import('../src/fs.js'),
                {
                  chmodSync: (path: string, mode: Mode) => {
                    CHMODS.push(['chmodSync', path, mode])
                    return FS.chmodSync(path, mode)
                  },
                  promises: {
                    ...FS.promises,
                    chmod: async (path: string, mode: Mode) => {
                      CHMODS.push(['chmod', path, mode])
                      return FS.promises.chmod(path, mode)
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          ),
        ],
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return FS.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'EPERM',
              })
            },
            promises: {
              ...FS.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return FS.promises.unlink(path)
                }
                threwAsync = true
                throw Object.assign(new Error('cannot unlink'), {
                  code: 'EPERM',
                })
              },
            },
          } as unknown as typeof FS,
        ],
      ],
    ))
  })

  afterEach(() => (CHMODS.length = 0))

  test('sync', () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    rimrafWindowsSync(path, {})
    assert.snapshot(CHMODS.length, 'chmods')
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await rimrafWindows(path, {})
    assert.snapshot(CHMODS.length, 'chmods')
  })
})

describe('handle EPERMs, chmod returns ENOENT', () => {
  const CHMODS: unknown[] = []
  let threwAsync = false
  let threwSync = false
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/fix-eperm.js'),
          await mockImport(
            () => import('../src/fix-eperm.js'),
            [
              [
                () => import('../src/fs.js'),
                {
                  chmodSync: (path: string, mode: Mode) => {
                    CHMODS.push(['chmodSync', path, mode])
                    try {
                      FS.unlinkSync(path)
                    } catch {}
                    return FS.chmodSync(path, mode)
                  },
                  promises: {
                    ...FS.promises,
                    chmod: async (path: string, mode: Mode) => {
                      CHMODS.push(['chmod', path, mode])
                      try {
                        FS.unlinkSync(path)
                      } catch {}
                      return FS.promises.chmod(path, mode)
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          ),
        ],
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return FS.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'EPERM',
              })
            },
            promises: {
              ...FS.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return FS.promises.unlink(path)
                }
                threwAsync = true
                throw Object.assign(new Error('cannot unlink'), {
                  code: 'EPERM',
                })
              },
            },
          } as unknown as typeof FS,
        ],
      ],
    ))
  })

  afterEach(() => (CHMODS.length = 0))

  test('sync', () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    rimrafWindowsSync(path, {})
    assert.snapshot(CHMODS.length, 'chmods')
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await rimrafWindows(path, {})
    assert.snapshot(CHMODS.length, 'chmods')
  })
})

describe('handle EPERMs, chmod raises something other than ENOENT', () => {
  const CHMODS: unknown[] = []
  let threwAsync = false
  let threwSync = false
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
      [
        [
          () => import('../src/fix-eperm.js'),
          await mockImport(
            () => import('../src/fix-eperm.js'),
            [
              [
                () => import('../src/fs.js'),
                {
                  chmodSync: (path: string, mode: Mode) => {
                    CHMODS.push(['chmodSync', path, mode])
                    try {
                      FS.unlinkSync(path)
                    } catch {}
                    throw Object.assign(new Error('cannot chmod'), {
                      code: 'FOO',
                    })
                  },
                  promises: {
                    ...FS.promises,
                    chmod: async (path: string, mode: Mode) => {
                      CHMODS.push(['chmod', path, mode])
                      try {
                        FS.unlinkSync(path)
                      } catch {}
                      throw Object.assign(new Error('cannot chmod'), {
                        code: 'FOO',
                      })
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          ),
        ],
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return FS.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'EPERM',
              })
            },
            promises: {
              ...FS.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return FS.promises.unlink(path)
                }
                threwAsync = true
                throw Object.assign(new Error('cannot unlink'), {
                  code: 'EPERM',
                })
              },
            },
          } as unknown as typeof FS,
        ],
      ],
    ))
  })

  afterEach(() => (CHMODS.length = 0))

  test('sync', () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    assert.throws(() => rimrafWindowsSync(path, {}), { code: 'EPERM' })
    assert.snapshot(CHMODS.length, 'chmods')
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafWindows(path, {}), { code: 'EPERM' })
    assert.snapshot(CHMODS.length, 'chmods')
  })
})

describe('rimraffing root, do not actually rmdir root', () => {
  let ROOT: string | undefined = undefined
  let rimrafWindows: typeof import('../src/rimraf-windows.js').rimrafWindows
  let rimrafWindowsSync: typeof import('../src/rimraf-windows.js').rimrafWindowsSync
  beforeAll(async () => {
    ;({ rimrafWindows, rimrafWindowsSync } = await mockImport(
      () => import('../src/rimraf-windows.js'),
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
    await rimrafWindows(ROOT, { preserveRoot: false })
    assert.equal(
      FS.statSync(ROOT).isDirectory(),
      true,
      'root still present',
    )
    assert.deepEqual(FS.readdirSync(ROOT), [], 'entries all gone')
  })
  test('sync', async () => {
    ROOT = testdir(fixture)
    rimrafWindowsSync(ROOT, { preserveRoot: false })
    assert.equal(
      FS.statSync(ROOT).isDirectory(),
      true,
      'root still present',
    )
    assert.deepEqual(FS.readdirSync(ROOT), [], 'entries all gone')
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
      assert.throws(() => rimrafWindowsSync(d, { signal }), Error)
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
      assert.throws(() => rimrafWindowsSync(d, opt), { message: 'done' })
    })
    test('async', async () => {
      const d = testdir(fixture)
      const ac = new AbortController()
      const { signal } = ac
      const p = assert.rejects(() => rimrafWindows(d, { signal }), Error)
      ac.abort(new Error('aborted rimraf'))
      await p
    })
    test('async, pre-aborted', async () => {
      const ac = new AbortController()
      const { signal } = ac
      const d = testdir(fixture)
      ac.abort(new Error('aborted rimraf'))
      await assert.rejects(() => rimrafWindows(d, { signal }), Error)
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
          saw.push(relative(dir, p).replace(/\\/g, '/'))
          return basename(p) !== f
        }
        rimrafWindowsSync(dir, { filter })
        assert.snapshot(
          [saw.sort((a, b) => a.localeCompare(b, 'en'))],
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
          saw.push(relative(dir, p).replace(/\\/g, '/'))
          return basename(p) !== f
        }
        await rimrafWindows(dir, { filter })
        assert.snapshot(
          [saw.sort((a, b) => a.localeCompare(b, 'en'))],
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
          saw.push(relative(dir, p).replace(/\\/g, '/'))
          await new Promise(setImmediate)
          return basename(p) !== f
        }
        await rimrafWindows(dir, { filter })
        assert.snapshot(
          [saw.sort((a, b) => a.localeCompare(b, 'en'))],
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
  test('sync', () => {
    const d = testdir(fixture)
    symlinkSync('../z', d + '/x/y')
    assert.equal(rimrafWindowsSync(d + '/x', {}), true)
    statSync(d + '/z')
    statSync(d + '/z/a')
    statSync(d + '/z/b/c')
  })
  test('async', async () => {
    const d = testdir(fixture)
    symlinkSync('../z', d + '/x/y')
    assert.equal(await rimrafWindows(d + '/x', {}), true)
    statSync(d + '/z')
    statSync(d + '/z/a')
    statSync(d + '/z/b/c')
  })
})
