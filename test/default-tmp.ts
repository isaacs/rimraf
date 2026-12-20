import {
  assert,
  beforeAll,
  describe,
  mockImport,
  stub,
  test,
} from 'ubqtest'

import { tmpdir } from 'os'
import { win32 } from 'path'
import type { promises, statSync } from '../src/fs.js'

test('posix platform', async () => {
  stub(process, 'platform', 'posix' as NodeJS.Platform)
  const { defaultTmp, defaultTmpSync } = (await mockImport(
    () => import('../src/default-tmp.js'),
    // an empty mock of the module gives a new instance of it
    [[() => import('../src/default-tmp.js'), {}]],
  )) as typeof import('../src/default-tmp.js')
  assert.equal(defaultTmpSync('anything'), tmpdir())
  assert.equal(await defaultTmp('anything').then(t => t), tmpdir())
})

describe('windows', () => {
  const tempDirCheck = (path: string) => {
    switch (path.toLowerCase()) {
      case 'd:\\temp':
        return { isDirectory: () => true }
      case 'e:\\temp':
        return { isDirectory: () => false }
      default:
        throw Object.assign(new Error('no ents here'), { code: 'ENOENT' })
    }
  }
  let defaultTmp: typeof import('../src/default-tmp.js').defaultTmp
  let defaultTmpSync: typeof import('../src/default-tmp.js').defaultTmpSync
  beforeAll(async () => {
    stub(process, 'platform', 'win32')
    ;({ defaultTmp, defaultTmpSync } = await mockImport(
      () => import('../src/default-tmp.js'),
      [
        [() => import('os'), { tmpdir: () => 'C:\\Windows\\Temp' }],
        [() => import('path'), win32],
        [
          () => import('../src/fs.js'),
          {
            statSync: tempDirCheck as unknown as typeof statSync,
            promises: {
              stat: async (path: string) => tempDirCheck(path),
            } as unknown as typeof promises,
          },
        ],
      ],
    ))
  })

  const expect = {
    'c:\\some\\path': 'C:\\Windows\\Temp',
    'C:\\some\\path': 'C:\\Windows\\Temp',
    'd:\\some\\path': 'd:\\temp',
    'D:\\some\\path': 'D:\\temp',
    'e:\\some\\path': 'e:\\',
    'E:\\some\\path': 'E:\\',
    'f:\\some\\path': 'f:\\',
    'F:\\some\\path': 'F:\\',
  }

  for (const [path, tmp] of Object.entries(expect)) {
    test(`${path} -> ${tmp}`, async () => {
      assert.equal(defaultTmpSync(path), tmp, 'sync')
      assert.equal(await defaultTmp(path), tmp, 'async')
    })
  }

  test('relative path uses the root of its resolved path', async () => {
    const abs = win32.resolve('some\\path')
    const tmp = defaultTmpSync(abs)
    assert.notEqual(tmp, '')
    assert.equal(defaultTmpSync('some\\path'), tmp, 'sync')
    assert.equal(await defaultTmp('some\\path'), tmp, 'async')
  })
})
