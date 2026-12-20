import { assert, test, testdir } from 'ubqtest'
import {
  readdirOrError,
  readdirOrErrorSync,
} from '../src/readdir-or-error.js'

const path = testdir({
  file: 'file',
  empty: {},
  full: {
    x: 'x',
    y: 'y',
    z: 'z',
  },
})

// [path, expected]
const cases: [string, string[] | { code: string }][] = [
  ['file', { code: 'ENOTDIR' }],
  ['empty', []],
  ['full', ['x', 'y', 'z']],
]

for (const [c, expect] of cases) {
  test(c, async () => {
    const p = `${path}/${c}`
    const resAsync = await readdirOrError(p)
    const resSync = readdirOrErrorSync(p)
    if (Array.isArray(expect)) {
      if (!Array.isArray(resAsync)) {
        throw new Error('expected array async result')
      }
      if (!Array.isArray(resSync)) {
        throw new Error('expected array sync result')
      }
      assert.deepEqual(
        resAsync.map(e => e.name).sort(),
        expect.sort(),
        'got async result',
      )
      assert.deepEqual(
        resSync.map(e => e.name).sort(),
        expect.sort(),
        'got sync result',
      )
    } else {
      assert.match<unknown>(resAsync, expect, 'got async result')
      assert.match<unknown>(resSync, expect, 'got sync result')
    }
  })
}
