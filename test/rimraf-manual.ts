import { assert, mockImport, stub, test } from 'ubqtest'
import { rimrafPosix, rimrafPosixSync } from '../src/rimraf-posix.js'
import { rimrafWindows, rimrafWindowsSync } from '../src/rimraf-windows.js'

for (const platform of ['win32', 'posix']) {
  test(platform, async () => {
    stub(process, 'platform', platform as NodeJS.Platform)
    const { rimrafManual, rimrafManualSync } = (await mockImport(
      () => import('../src/rimraf-manual.js'),
      // an empty mock of the module gives a new instance of it
      [[() => import('../src/rimraf-manual.js'), {}]],
    )) as typeof import('../src/rimraf-manual.js')

    const [expectManual, expectManualSync] =
      platform === 'win32'
        ? [rimrafWindows, rimrafWindowsSync]
        : [rimrafPosix, rimrafPosixSync]

    assert.equal(rimrafManual, expectManual, 'got expected implementation')
    assert.equal(
      rimrafManualSync,
      expectManualSync,
      'got expected implementation',
    )
  })
}
