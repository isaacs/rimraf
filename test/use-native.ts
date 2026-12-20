import { assert, mockImport, stub, test } from 'ubqtest'

for (const [platform, version, expect] of [
  ['darwin', 'v14.14.0', true],
  ['darwin', 'v14.13.9', false],
  ['win32', 'v14.14.0', false],
  ['win32', 'v14.13.9', false],
] as const) {
  test(`${platform} ${version}`, async () => {
    stub(process, 'platform', platform)
    stub(process, 'version', version)
    const { useNative, useNativeSync } = (await mockImport(
      () => import('../src/use-native.js'),
      // an empty mock of the module gives a new instance of it
      [[() => import('../src/use-native.js'), {}]],
    )) as typeof import('../src/use-native.js')
    if (expect) {
      // always need manual if a signal is passed in
      const { signal } = new AbortController()
      assert.equal(useNative({ signal }), false)
      assert.equal(useNativeSync({ signal }), false)
      // always need manual if a filter is provided
      assert.equal(useNative({ filter: () => true }), false)
      assert.equal(useNativeSync({ filter: () => true }), false)
    }
    assert.equal(useNative(), expect)
    assert.equal(useNativeSync(), expect)
  })
}
