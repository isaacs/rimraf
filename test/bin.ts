import { spawn, spawnSync } from 'child_process'
import { Dirent, readdirSync, statSync } from 'fs'
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  mockImport,
  spyOn,
  stub,
  test,
  testdir,
} from 'ubqtest'
import type { RimrafOptions } from '../src/index.js'
import { basename, resolve } from 'path'
import { loadPackageJson } from 'package-json-from-dist'

const { version } = loadPackageJson(
  import.meta.url,
  '../package.json',
) as {
  version: string
}

// A child process runs in plain node, which does not load the
// './index.js' import of src/bin.mts from index.ts. So the tests that
// spawn the bin run the build.
const binDist = '../dist/esm/bin.mjs'
const spawnSyncBin = (args: string[]) =>
  spawnSync(
    process.execPath,
    [resolve(import.meta.dirname, binDist), ...args],
    {
      encoding: 'utf8',
      timeout: 10_000,
    },
  )
const spawnBin = (args: string[]) => {
  const child = spawn(
    process.execPath,
    [resolve(import.meta.dirname, binDist), ...args],
    {
      stdio: 'pipe',
      signal: AbortSignal.timeout(10_000),
    },
  )
  child.stdout.setEncoding('utf8')
  child.stderr.setEncoding('utf8')
  return child
}
const mockBin = async (
  argv: string[],
  indexMock: Partial<typeof import('../src/index.js')>,
): Promise<number> =>
  new Promise(res => {
    stub(process, 'argv', [process.execPath, basename(binDist), ...argv])
    stub(process, 'exit', ((code: number) =>
      res(code)) as typeof process.exit)
    void mockImport(
      () => import('../src/bin.mjs'),
      [[() => import('../src/index.js'), indexMock]],
    )
  })

// replace a console method, and return a function that gives the
// args of each call since the last time it was called
const capture = (key: 'log' | 'error') => {
  const s = spyOn(console, key, () => {})
  return () => s.calls.splice(0).map(c => c.args)
}

describe('basic arg parsing stuff', () => {
  const impls = new Map([
    ['rimraf', 'rimraf'],
    ['native', 'native'],
    ['manual', 'manual'],
    ['posix', 'posix'],
    ['windows', 'windows'],
    ['moveRemove', 'move-remove'],
  ])

  const CALLS: [string, string | string[], RimrafOptions][] = []
  afterEach(() => (CALLS.length = 0))
  const { rimraf, ...mocks } = [...impls.entries()].reduce<
    Record<
      string,
      (path: string | string[], opt: RimrafOptions) => Promise<number>
    >
  >((acc, [k, v]) => {
    acc[k] = async (path, opt) => CALLS.push([v, path, opt])
    return acc
  }, {})
  let logs: () => unknown[][]
  let errs: () => unknown[][]
  beforeEach(() => {
    logs = capture('log')
    errs = capture('error')
  })
  const bin = (...argv: string[]) =>
    mockBin(argv, {
      rimraf: Object.assign(rimraf!, mocks),
      ...mocks,
    } as unknown as Partial<typeof import('../src/index.js')>)

  describe('binary version', () => {
    const cases = [['--version'], ['a', 'b', '--version', 'c']]
    for (const c of cases) {
      test(c.join(' '), async () => {
        assert.equal(await bin(...c), 0)
        assert.deepEqual(logs(), [[version]])
        assert.deepEqual(errs(), [])
        assert.deepEqual(CALLS, [])
      })
    }
  })

  describe('helpful output', () => {
    const cases = [['-h'], ['--help'], ['a', 'b', '--help', 'c']]
    for (const c of cases) {
      test(c.join(' '), async () => {
        assert.equal(await bin(...c), 0)
        const l = logs()
        assert.equal(l.length, 1)
        assert.contains(l[0]![0] as string, `rimraf version ${version}`)
        assert.deepEqual(errs(), [])
        assert.deepEqual(CALLS, [])
      })
    }
  })

  test('no paths', async () => {
    assert.equal(await bin(), 1)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [
      ['rimraf: must provide a path to remove'],
      ['run `rimraf --help` for usage information'],
    ])
  })

  test('unnecessary -rf', async () => {
    assert.equal(await bin('-rf', 'foo'), 0)
    assert.equal(await bin('-fr', 'foo'), 0)
    assert.equal(await bin('foo', '-rf'), 0)
    assert.equal(await bin('foo', '-fr'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [
      ['rimraf', ['foo'], {}],
      ['rimraf', ['foo'], {}],
      ['rimraf', ['foo'], {}],
      ['rimraf', ['foo'], {}],
    ])
  })

  test('verbose', async () => {
    assert.equal(await bin('-v', 'foo'), 0)
    assert.equal(await bin('--verbose', 'foo'), 0)
    assert.equal(await bin('-v', '-V', '--verbose', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    for (const c of CALLS) {
      assert.equal(c[0], 'rimraf')
      assert.deepEqual(c[1], ['foo'])
      assert.equal(typeof c[2].filter, 'function')
      assert.equal(c[2].filter?.('x', new Dirent()), true)

      assert.deepEqual(logs(), [['x']])
    }
  })

  test('silent', async () => {
    assert.equal(await bin('-V', 'foo'), 0)
    assert.equal(await bin('--no-verbose', 'foo'), 0)
    assert.equal(await bin('-V', '-v', '--no-verbose', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    for (const c of CALLS) {
      assert.equal(c[0], 'rimraf')
      assert.deepEqual(c[1], ['foo'])
      assert.equal(typeof c[2].filter, 'undefined')

      assert.deepEqual(logs(), [])
    }
  })

  test('glob true', async () => {
    assert.equal(await bin('-g', 'foo'), 0)
    assert.equal(await bin('--glob', 'foo'), 0)
    assert.equal(await bin('-G', '-g', 'foo'), 0)
    assert.equal(await bin('-g', '-G', 'foo'), 0)
    assert.equal(await bin('-G', 'foo'), 0)
    assert.equal(await bin('--no-glob', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [
      ['rimraf', ['foo'], { glob: true }],
      ['rimraf', ['foo'], { glob: true }],
      ['rimraf', ['foo'], { glob: true }],
      ['rimraf', ['foo'], { glob: false }],
      ['rimraf', ['foo'], { glob: false }],
      ['rimraf', ['foo'], { glob: false }],
    ])
  })

  test('dashdash', async () => {
    assert.equal(await bin('--', '-h'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['-h'], {}]])
  })

  test('no preserve root', async () => {
    assert.equal(await bin('--no-preserve-root', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['foo'], { preserveRoot: false }]])
  })
  test('yes preserve root', async () => {
    assert.equal(await bin('--preserve-root', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['foo'], { preserveRoot: true }]])
  })
  test('yes preserve root, remove root', async () => {
    assert.equal(await bin('/'), 1)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [
      [`rimraf: it is dangerous to operate recursively on '/'`],
      ['use --no-preserve-root to override this failsafe'],
    ])
    assert.deepEqual(CALLS, [])
  })
  test('no preserve root, remove root', async () => {
    assert.equal(await bin('/', '--no-preserve-root'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['/'], { preserveRoot: false }]])
  })

  test('--tmp=<path>', async () => {
    assert.equal(await bin('--tmp=some-path', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['foo'], { tmp: 'some-path' }]])
  })

  test('--backoff=n', async () => {
    assert.equal(await bin('--backoff=1.3', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['foo'], { backoff: 1.3 }]])
  })

  test('--max-retries=n', async () => {
    assert.equal(await bin('--max-retries=100', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['foo'], { maxRetries: 100 }]])
  })

  test('--retry-delay=n', async () => {
    assert.equal(await bin('--retry-delay=100', 'foo'), 0)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [])
    assert.deepEqual(CALLS, [['rimraf', ['foo'], { retryDelay: 100 }]])
  })

  test('--uknown-option', async () => {
    assert.equal(await bin('--unknown-option=100', 'foo'), 1)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [
      ['unknown option: --unknown-option=100'],
      ['run `rimraf --help` for usage information'],
    ])
    assert.deepEqual(CALLS, [])
  })

  test('--impl=asdf', async () => {
    assert.equal(await bin('--impl=asdf', 'foo'), 1)
    assert.deepEqual(logs(), [])
    assert.deepEqual(errs(), [
      ['unknown implementation: asdf'],
      ['run `rimraf --help` for usage information'],
    ])
    assert.deepEqual(CALLS, [])
  })

  test('native cannot do filters', async () => {
    assert.equal(await bin('--impl=native', '-v', 'foo'), 1)
    assert.deepEqual(errs(), [
      ['native implementation does not support -v or -i'],
      ['run `rimraf --help` for usage information'],
    ])
    assert.deepEqual(errs(), [])
    assert.equal(await bin('--impl=native', '-i', 'foo'), 1)
    assert.deepEqual(errs(), [
      ['native implementation does not support -v or -i'],
      ['run `rimraf --help` for usage information'],
    ])
    assert.deepEqual(CALLS, [])
    assert.deepEqual(logs(), [])
    // ok to turn it on and back off though
    assert.equal(await bin('--impl=native', '-i', '-I', 'foo'), 0)
    assert.deepEqual(CALLS, [['native', ['foo'], {}]])
  })

  for (const impl of impls.values()) {
    test(`--impl=${impl}`, async () => {
      assert.equal(await bin('foo', `--impl=${impl}`), 0)
      assert.deepEqual(logs(), [])
      assert.deepEqual(errs(), [])
      assert.deepEqual(CALLS, [[impl, ['foo'], {}]])
    })
  }
})

test('actually delete something with it', async () => {
  const path = testdir({
    a: {
      b: {
        c: '1',
      },
    },
  })
  const res = spawnSyncBin([path])
  assert.throws(() => statSync(path), Error)
  assert.equal(res.status, 0)
})

test('print failure when impl throws', async () => {
  const path = testdir({
    a: {
      b: {
        c: '1',
      },
    },
  })
  const err = new Error('simulated rimraf failure')
  const logs = capture('log')
  const errs = capture('error')
  const code = await mockBin([path], {
    rimraf: Object.assign(async () => {
      throw err
    }, {}) as unknown as typeof import('../src/index.js').rimraf,
  })
  assert.deepEqual(logs(), [])
  assert.deepEqual(errs(), [[err]])
  assert.equal(code, 1)
  assert.equal(statSync(path).isDirectory(), true)
})

describe('interactive deletes', () => {
  const scripts = [
    ['a'],
    ['y', 'YOLO', 'no', 'quit'],
    ['hehaha', 'yes i think so', '', 'A'],
    ['no', 'n', 'N', 'N', 'Q'],
  ]
  const fixture = {
    a: { b: '', c: '', d: '' },
    b: { c: '', d: '', e: '' },
    c: { d: '', e: '', f: '' },
  }
  const verboseOpt = ['-v', '-V']

  const leftovers = (d: string) => {
    try {
      readdirSync(d)
      return true
    } catch {
      return false
    }
  }

  for (const verbose of verboseOpt) {
    describe(verbose, () => {
      for (const s of scripts) {
        const script = s.slice()
        test(script.join(', '), async () => {
          const d = testdir(fixture)
          const child = spawnBin(['-i', verbose, d])
          const out: string[] = []
          const err: string[] = []
          const last = ''
          child.stdout.on('data', (c: string) => {
            out.push(c.trim())
            const s = script.shift()
            if (s !== undefined) {
              out.push(s.trim())
              child.stdin.write(s + '\n')
            } else {
              // keep writing whatever the last option was
              child.stdin.write(last + '\n')
            }
          })
          child.stderr.on('data', (c: string) => err.push(c))
          return new Promise<void>(res => {
            child.on(
              'close',
              (code: number | null, signal: NodeJS.Signals | null) => {
                assert.deepEqual(err, [], 'should not see any stderr')
                assert.equal(code, 0, 'code')
                assert.equal(signal, null, 'signal')
                assert.snapshot(leftovers(d), 'had any leftover')
                res()
              },
            )
          })
        })
      }
    })
  }
})
