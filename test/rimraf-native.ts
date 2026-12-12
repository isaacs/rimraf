import { assert, mockImport, test } from 'ubqtest'
import type {
  RimrafAsyncOptions,
  RimrafSyncOptions,
} from '../src/index.js'

const CALLS: any[] = []
const fs = {
  rmSync: (path: string, options: any) => {
    CALLS.push(['rmSync', path, options])
  },
  promises: {
    rm: async (path: string, options: any) => {
      CALLS.push(['rm', path, options])
    },
  },
}

const { rimrafNative, rimrafNativeSync } = await mockImport(
  () => import('../src/rimraf-native.js'),
  [
    [
      () => import('../src/fs.js'),
      fs as unknown as typeof import('../src/fs.js'),
    ],
  ],
)

test('calls the right node function', async () => {
  await rimrafNative('path', { x: 'y' } as unknown as RimrafAsyncOptions)
  rimrafNativeSync('path', { a: 'b' } as unknown as RimrafSyncOptions)
  assert.snapshot(CALLS)
})
