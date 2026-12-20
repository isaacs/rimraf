import * as PATH from 'path'
import { assert, mockImport, stub, test } from 'ubqtest'
import { inspect } from 'util'

for (const platform of ['win32', 'posix'] as const) {
  test(platform, async () => {
    stub(process, 'platform', platform as NodeJS.Platform)
    const path = PATH[platform] || PATH
    const { default: pathArg } = await mockImport(
      () => import('../src/path-arg.js'),
      [[() => import('path'), path]],
    )

    assert.equal(pathArg('a/b/c'), path.resolve('a/b/c'))
    assert.throws(() => pathArg('a\0b'), {
      message: 'path must be a string without null bytes',
    })
    if (platform === 'win32') {
      // see #325: the colon in a drive root like "C:" is fine, only the
      // part of the path after the root gets checked for bad characters
      const goodPaths = [
        'c:\\a\\b\\c',
        'C:\\Users\\name\\Documents',
        'C:/a/b',
        '\\\\server\\share\\a\\b',
        '\\\\?\\C:\\a\\b',
      ]
      for (const p of goodPaths) {
        assert.equal(pathArg(p), path.resolve(p), `accepts ${p}`)
      }
      const badPaths = [
        'c:\\a\\b:c',
        'c:\\a\\b*c',
        'c:\\a\\b?c',
        'c:\\a\\b<c',
        'c:\\a\\b>c',
        'c:\\a\\b|c',
        'c:\\a\\b"c',
      ]
      for (const path of badPaths) {
        assert.throws(() => pathArg(path), {
          message: 'Illegal characters in path.',
          path,
          code: 'EINVAL',
        })
      }
    }

    assert.throws(() => pathArg('/'), { code: 'ERR_PRESERVE_ROOT' })

    assert.throws(() => pathArg('/', { preserveRoot: undefined }), {
      code: 'ERR_PRESERVE_ROOT',
    })
    assert.equal(pathArg('/', { preserveRoot: false }), path.resolve('/'))

    //@ts-expect-error
    assert.throws(() => pathArg({}), {
      code: 'ERR_INVALID_ARG_TYPE',
      path: {},
      message:
        'The "path" argument must be of type string. ' +
        'Received an instance of Object',
      name: 'TypeError',
    })
    //@ts-expect-error
    assert.throws(() => pathArg([]), {
      code: 'ERR_INVALID_ARG_TYPE',
      path: [],
      message:
        'The "path" argument must be of type string. ' +
        'Received an instance of Array',
      name: 'TypeError',
    })
    //@ts-expect-error
    assert.throws(() => pathArg(Object.create(null) as object), {
      code: 'ERR_INVALID_ARG_TYPE',
      path: Object.create(null) as object,
      message:
        'The "path" argument must be of type string. ' +
        `Received ${inspect(Object.create(null))}`,
      name: 'TypeError',
    })
    //@ts-expect-error
    assert.throws(() => pathArg(true), {
      code: 'ERR_INVALID_ARG_TYPE',
      path: true,
      message:
        'The "path" argument must be of type string. ' +
        `Received type boolean true`,
      name: 'TypeError',
    })
  })
}
