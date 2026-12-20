import { statSync } from 'node:fs'
import { assert, cleanup, test, testdir } from 'ubqtest'
import {
  manual,
  manualSync,
  moveRemove,
  moveRemoveSync,
  native,
  nativeSync,
  posix,
  posixSync,
  rimraf,
  rimrafSync,
  windows,
  windowsSync,
} from '../src/index.js'

const fixture = { a: { b: { c: { d: { e: '' } } } } }

// Windows does not let a process remove its working directory.
const isWindows = process.platform === 'win32'
const cwdBusy = { code: /^(EBUSY|EPERM)$/ }

// make the fixture, and work in it until the test ends
const chdirFixture = () => {
  const cwd = process.cwd()
  const dir = testdir(fixture)
  process.chdir(dir)
  cleanup(() => process.chdir(cwd))
  return dir
}

for (const [name, impl] of Object.entries({
  rimraf,
  manual,
  native,
  posix,
  windows,
  moveRemove,
})) {
  test(name, async () => {
    const dir = chdirFixture()
    assert.equal(statSync('a/b/c/d/e').isFile(), true)
    await impl('a/b/c/../.')
    assert.throws(() => statSync('a/b'), { code: 'ENOENT' })
    await impl('a/.')
    assert.throws(() => statSync('a'), { code: 'ENOENT' })
    await assert.rejects(impl(''), { code: 'ENOENT' })
    assert.equal(statSync(dir).isDirectory(), true)
    if (isWindows) {
      await assert.rejects(impl('.'), cwdBusy)
      assert.equal(statSync(dir).isDirectory(), true)
    } else {
      await impl('.')
      assert.throws(() => statSync(dir), { code: 'ENOENT' })
    }
  })
}

for (const [name, impl] of Object.entries({
  rimrafSync,
  manualSync,
  nativeSync,
  posixSync,
  windowsSync,
  moveRemoveSync,
})) {
  test(name, () => {
    const dir = chdirFixture()
    assert.equal(statSync('a/b/c/d/e').isFile(), true)
    impl('a/b/c/../.')
    assert.throws(() => statSync('a/b'), { code: 'ENOENT' })
    impl('a/.')
    assert.throws(() => statSync('a'), { code: 'ENOENT' })
    assert.throws(() => impl(''), { code: 'ENOENT' })
    assert.equal(statSync(dir).isDirectory(), true)
    if (isWindows) {
      assert.throws(() => impl('.'), cwdBusy)
      assert.equal(statSync(dir).isDirectory(), true)
    } else {
      impl('.')
      assert.throws(() => statSync(dir), { code: 'ENOENT' })
    }
  })
}
