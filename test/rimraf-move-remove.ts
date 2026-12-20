import {
  afterEach,
  assert,
  beforeAll,
  describe,
  mockImport,
  test,
  testdir,
} from 'ubqtest'
import type { Dirent, Mode, Stats } from 'fs'
import { statSync, symlinkSync } from 'fs'
import type * as PATH from 'path'
import { basename, parse, relative } from 'path'
import * as FS from '../src/fs.js'
import {
  rimrafMoveRemove,
  rimrafMoveRemoveSync,
} from '../src/rimraf-move-remove.js'

const formatSnapshot = (calls: unknown[][]) =>
  calls.map(args =>
    args.map(arg =>
      String(arg)
        .split(process.cwd())
        .join('{CWD}')
        .replace(/\\/g, '/')
        .replace(/.*\/(\.[a-z]\.)[^/]*$/, '{tmpfile}'),
    ),
  )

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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type MockFs = (...args: any[]) => Promise<any>
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  type MockFsSync = (...args: any[]) => any
  const fsMock: {
    [k in Exclude<keyof typeof FS, 'promises'>]: MockFsSync
  } & {
    promises: Record<keyof typeof FS.promises, MockFs>
  } = {
    ...FS,
    promises: {
      ...(FS.promises as Record<keyof typeof FS.promises, MockFs>),
    },
  }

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
      setTimeout(() => void unlink(path).then(res, res))
    })
    danglers.push(p)
  }
  fsMock.unlinkSync = (path: string) => unlinkLater(path)
  fsMock.promises.unlink = async (path: string) => unlinkLater(path)

  // but actually do wait to clean them up, though
  afterEach(() => Promise.all(danglers))

  let rimrafPosix: typeof import('../src/rimraf-posix.js').rimrafPosix
  let rimrafPosixSync: typeof import('../src/rimraf-posix.js').rimrafPosixSync
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafPosix, rimrafPosixSync } = await mockImport(
      () => import('../src/rimraf-posix.js'),
      [[() => import('../src/fs.js'), fsMock as unknown as typeof FS]],
    ))
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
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
    rimrafMoveRemoveSync(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
    assert.equal(
      rimrafMoveRemoveSync(path, {}),
      true,
      'deleting a second time is OK',
    )
  })

  test('async', async () => {
    const path = testdir(fixture)
    await rimrafMoveRemove(path, {})
    assert.throws(() => statSync(path), { code: 'ENOENT' }, 'deleted')
    assert.equal(
      await rimrafMoveRemove(path, {}),
      true,
      'deleting a second time is OK',
    )
  })
})

describe('throw unlink errors', () => {
  const fs = FS
  let threwAsync = false
  let threwSync = false
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
      [
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return fs.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'FOO',
              })
            },
            promises: {
              ...fs.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return fs.promises.unlink(path)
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
    assert.throws(() => rimrafMoveRemoveSync(path, {}), { code: 'FOO' })
  })
  test('async', async () => {
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafMoveRemove(path, {}), { code: 'FOO' })
  })
})

describe('ignore ENOENT unlink errors', () => {
  const fs = FS
  const threwAsync = false
  let threwSync = false
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
      [
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              fs.unlinkSync(path)
              if (threwSync) {
                return
              }
              threwSync = true
              fs.unlinkSync(path)
            },
            promises: {
              ...fs.promises,
              unlink: async (path: string) => {
                fs.unlinkSync(path)
                if (threwAsync) {
                  return
                }
                threwSync = true
                fs.unlinkSync(path)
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
    assert.equal(
      rimrafMoveRemoveSync(path, {}),
      true,
      'enoent no problems',
    )
  })
  test('async', async () => {
    const path = testdir({ test: fixture }) + '/test'
    assert.equal(
      await rimrafMoveRemove(path, {}),
      true,
      'enoent no problems',
    )
  })
})

describe('throw rmdir errors', () => {
  const fs = FS
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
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
              ...fs.promises,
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
    assert.throws(() => rimrafMoveRemoveSync(path, {}), { code: 'FOO' })
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafMoveRemove(path, {}), { code: 'FOO' })
  })
})

describe('throw unexpected readdir errors', () => {
  const fs = FS
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
      [
        [
          () => import('../src/readdir-or-error.js'),
          (await mockImport(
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
                    ...fs.promises,
                    readdir: async () => {
                      throw Object.assign(new Error('cannot readdir'), {
                        code: 'FOO',
                      })
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          )) as typeof import('../src/readdir-or-error.js'),
        ],
      ],
    ))
  })
  test('sync', () => {
    // nest to clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    assert.throws(() => rimrafMoveRemoveSync(path, {}), { code: 'FOO' })
  })
  test('async', async () => {
    // nest to clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafMoveRemove(path, {}), { code: 'FOO' })
  })
})

test('readdir ENOENT means the dir is already gone', async () => {
  const enoent = () =>
    Object.assign(new Error('no such dir'), { code: 'ENOENT' })
  const { rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
    () => import('../src/rimraf-move-remove.js'),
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
  assert.equal(rimrafMoveRemoveSync(path, {}), true)
  assert.equal(await rimrafMoveRemove(path, {}), true)
  // the readdir is the mock, so nothing removed the dir
  assert(statSync(path).isDirectory())
})

test('refuse to delete the root dir', async () => {
  const path = await import('path')
  const { rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
    () => import('../src/rimraf-move-remove.js'),
    [
      [
        () => import('path'),
        { dirname: (p: string) => p } as unknown as typeof path,
      ],
    ],
  )

  const d = testdir({})

  // not brave enough to pass the actual c:\\ here...
  assert.throws(() => rimrafMoveRemoveSync(d, { tmp: d }), {
    message: 'cannot delete temp directory used for deletion',
  })
  await assert.rejects(() => rimrafMoveRemove(d, { tmp: d }), {
    message: 'cannot delete temp directory used for deletion',
  })

  // the same folder, with one of the two paths relative
  const rel = relative(process.cwd(), d)
  for (const [path, tmp] of [
    [rel, d],
    [d, rel],
  ] as const) {
    assert.throws(() => rimrafMoveRemoveSync(path, { tmp }), {
      message: 'cannot delete temp directory used for deletion',
    })
    await assert.rejects(() => rimrafMoveRemove(path, { tmp }), {
      message: 'cannot delete temp directory used for deletion',
    })
    assert.equal(statSync(d).isDirectory(), true)
  }
})

describe('handle EPERMs on unlink by trying to chmod 0o666', () => {
  const fs = FS
  const CHMODS: unknown[] = []
  let threwAsync = false
  let threwSync = false
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
      [
        [
          () => import('../src/fix-eperm.js'),
          (await mockImport(
            () => import('../src/fix-eperm.js'),
            [
              [
                () => import('../src/fs.js'),
                {
                  chmodSync: (path: string, mode: Mode) => {
                    CHMODS.push(['chmodSync', path, mode])
                    return fs.chmodSync(path, mode)
                  },
                  promises: {
                    ...fs.promises,
                    chmod: async (path: string, mode: Mode) => {
                      CHMODS.push(['chmod', path, mode])
                      return fs.promises.chmod(path, mode)
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          )) as typeof import('../src/fix-eperm.js'),
        ],
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return fs.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'EPERM',
              })
            },
            promises: {
              ...fs.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return fs.promises.unlink(path)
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
    rimrafMoveRemoveSync(path, {})
    assert.snapshot(formatSnapshot(CHMODS as unknown[][]))
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await rimrafMoveRemove(path, {})
    assert.snapshot(formatSnapshot(CHMODS as unknown[][]))
  })
})

describe('handle EPERMs, chmod returns ENOENT', () => {
  const fs = FS
  const CHMODS: unknown[] = []
  let threwAsync = false
  let threwSync = false
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
      [
        [
          () => import('../src/fix-eperm.js'),
          (await mockImport(
            () => import('../src/fix-eperm.js'),
            [
              [
                () => import('../src/fs.js'),
                {
                  chmodSync: (path: string, mode: Mode) => {
                    CHMODS.push(['chmodSync', path, mode])
                    try {
                      fs.unlinkSync(path)
                    } catch {}
                    return fs.chmodSync(path, mode)
                  },
                  promises: {
                    ...fs.promises,
                    chmod: async (path: string, mode: Mode) => {
                      CHMODS.push(['chmod', path, mode])
                      try {
                        fs.unlinkSync(path)
                      } catch {}
                      return fs.promises.chmod(path, mode)
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          )) as typeof import('../src/fix-eperm.js'),
        ],
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return fs.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'EPERM',
              })
            },
            promises: {
              ...fs.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return fs.promises.unlink(path)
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
    rimrafMoveRemoveSync(path, {})
    assert.snapshot(formatSnapshot(CHMODS as unknown[][]))
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await rimrafMoveRemove(path, {})
    assert.snapshot(formatSnapshot(CHMODS as unknown[][]))
  })
})

describe('handle EPERMs, chmod raises something other than ENOENT', () => {
  const fs = FS
  const CHMODS: unknown[] = []
  let threwAsync = false
  let threwSync = false
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
      [
        [
          () => import('../src/fix-eperm.js'),
          (await mockImport(
            () => import('../src/fix-eperm.js'),
            [
              [
                () => import('../src/fs.js'),
                {
                  chmodSync: (path: string, mode: Mode) => {
                    CHMODS.push(['chmodSync', path, mode])
                    try {
                      fs.unlinkSync(path)
                    } catch {}
                    throw Object.assign(new Error('cannot chmod'), {
                      code: 'FOO',
                    })
                  },
                  promises: {
                    ...fs.promises,
                    chmod: async (path: string, mode: Mode) => {
                      CHMODS.push(['chmod', path, mode])
                      try {
                        fs.unlinkSync(path)
                      } catch {}
                      throw Object.assign(new Error('cannot chmod'), {
                        code: 'FOO',
                      })
                    },
                  },
                } as unknown as typeof FS,
              ],
            ],
          )) as typeof import('../src/fix-eperm.js'),
        ],
        [
          () => import('../src/fs.js'),
          {
            unlinkSync: (path: string) => {
              if (threwSync) {
                return fs.unlinkSync(path)
              }
              threwSync = true
              throw Object.assign(new Error('cannot unlink'), {
                code: 'EPERM',
              })
            },
            promises: {
              ...fs.promises,
              unlink: async (path: string) => {
                if (threwAsync) {
                  return fs.promises.unlink(path)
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
    assert.throws(() => rimrafMoveRemoveSync(path, {}), { code: 'EPERM' })
    assert.snapshot(formatSnapshot(CHMODS as unknown[][]))
  })
  test('async', async () => {
    // nest it so that we clean up the mess
    const path = testdir({ test: fixture }) + '/test'
    await assert.rejects(rimrafMoveRemove(path, {}), { code: 'EPERM' })
    assert.snapshot(formatSnapshot(CHMODS as unknown[][]))
  })
})

describe('rimraffing root, do not actually rmdir root', () => {
  const fs = FS
  let ROOT: undefined | string = undefined
  let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
  let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
  beforeAll(async () => {
    ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
      () => import('../src/rimraf-move-remove.js'),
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
          } as unknown as typeof PATH,
        ],
      ],
    ))
  })
  test('async', async () => {
    ROOT = testdir(fixture)
    await rimrafMoveRemove(ROOT, { preserveRoot: false })
    assert.equal(
      fs.statSync(ROOT).isDirectory(),
      true,
      'root still present',
    )
    assert.deepEqual(fs.readdirSync(ROOT), [], 'entries all gone')
  })
  test('sync', async () => {
    ROOT = testdir(fixture)
    rimrafMoveRemoveSync(ROOT, { preserveRoot: false })
    assert.equal(
      fs.statSync(ROOT).isDirectory(),
      true,
      'root still present',
    )
    assert.deepEqual(fs.readdirSync(ROOT), [], 'entries all gone')
  })
})

describe(
  'abort if the signal says to',
  {
    skip: typeof AbortController === 'undefined' && 'no AbortController',
  },
  () => {
    let rimrafMoveRemove: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemove
    let rimrafMoveRemoveSync: typeof import('../src/rimraf-move-remove.js').rimrafMoveRemoveSync
    beforeAll(async () => {
      ;({ rimrafMoveRemove, rimrafMoveRemoveSync } = await mockImport(
        () => import('../src/rimraf-move-remove.js'),
        [],
      ))
    })
    test('sync', () => {
      const ac = new AbortController()
      const { signal } = ac
      ac.abort(new Error('aborted rimraf'))
      const d = testdir(fixture)
      assert.throws(() => rimrafMoveRemoveSync(d, { signal }), Error)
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
      assert.throws(() => rimrafMoveRemoveSync(d, opt), {
        message: 'done',
      })
    })
    test('async', async () => {
      const ac = new AbortController()
      const { signal } = ac
      const d = testdir(fixture)
      const p = assert.rejects(
        () => rimrafMoveRemove(d, { signal }),
        Error,
      )
      ac.abort(new Error('aborted rimraf'))
      await p
    })
    test('async, pre-aborted', async () => {
      const ac = new AbortController()
      const { signal } = ac
      const d = testdir(fixture)
      ac.abort(new Error('aborted rimraf'))
      await assert.rejects(() => rimrafMoveRemove(d, { signal }), Error)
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
        rimrafMoveRemoveSync(dir, { filter })
        assert.snapshot(
          formatSnapshot([saw.sort((a, b) => a.localeCompare(b, 'en'))]),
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
        await rimrafMoveRemove(dir, { filter })
        assert.snapshot(
          formatSnapshot([saw.sort((a, b) => a.localeCompare(b, 'en'))]),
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
        await rimrafMoveRemove(dir, { filter })
        assert.snapshot(
          formatSnapshot([saw.sort((a, b) => a.localeCompare(b, 'en'))]),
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
  const symlinkFixture = () => {
    const d = testdir(fixture)
    symlinkSync('../z', d + '/x/y')
    return d
  }
  test('sync', () => {
    const d = symlinkFixture()
    assert.equal(rimrafMoveRemoveSync(d + '/x', {}), true)
    statSync(d + '/z')
    statSync(d + '/z/a')
    statSync(d + '/z/b/c')
  })
  test('async', async () => {
    const d = symlinkFixture()
    assert.equal(await rimrafMoveRemove(d + '/x', {}), true)
    statSync(d + '/z')
    statSync(d + '/z/a')
    statSync(d + '/z/b/c')
  })
})
