import { assert, mockImport, test } from 'ubqtest'

test('works if it works', async () => {
  const { fixEPERM, fixEPERMSync } = await mockImport(
    () => import('../src/fix-eperm.js'),
    [],
  )
  let res = null as null | number
  await fixEPERM(async () => (res = 1))('x')
  assert.equal(res, 1)
  fixEPERMSync(() => (res = 2))('x')
  assert.equal(res, 2)
})

test('throw non-EPERM just throws', async () => {
  const { fixEPERM, fixEPERMSync } = await mockImport(
    () => import('../src/fix-eperm.js'),
    [],
  )
  const fixed = fixEPERM(() => {
    throw new Error('oops')
  })
  await assert.rejects(fixed('x'), { message: 'oops' })
  const fixedSync = fixEPERMSync(() => {
    throw new Error('oops')
  })
  assert.throws(() => fixedSync('x'), { message: 'oops' })
})

test('throw ENOENT returns void', async () => {
  const er = Object.assign(new Error('no ents'), { code: 'ENOENT' })
  const { fixEPERM, fixEPERMSync } = await mockImport(
    () => import('../src/fix-eperm.js'),
    [],
  )
  const fixed = fixEPERM(async () => {
    throw er
  })
  await fixed('x').then(n => assert.equal(n, undefined))
  const fixedSync = fixEPERMSync(() => {
    throw er
  })
  assert.equal(fixedSync('x'), undefined)
})

test('chmod and try again', async () => {
  const seen = new Set<string>()
  const finished = new Set<string>()
  const eperm = Object.assign(new Error('perm'), { code: 'EPERM' })
  const method = (p: string) => {
    if (!seen.has(p)) {
      seen.add(p)
      throw eperm
    } else {
      assert.equal(chmods.has(p), true)
      assert.equal(finished.has(p), false)
      finished.add(p)
    }
  }
  const asyncMethod = async (p: string) => method(p)
  const chmods = new Set()
  const chmodSync = (p: string, mode: number) => {
    assert.equal(chmods.has(p), false)
    chmods.add(p)
    assert.equal(mode, 0o666)
  }
  const chmod = async (p: string, mode: number) => chmodSync(p, mode)
  const { fixEPERM, fixEPERMSync } = await mockImport(
    () => import('../src/fix-eperm.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          promises: { chmod },
          chmodSync,
        } as unknown as typeof import('../src/fs.js'),
      ],
    ],
  )
  const fixed = fixEPERM(asyncMethod)
  const fixedSync = fixEPERMSync(method)
  await fixed('async').then(n => assert.equal(n, undefined))
  assert.equal(fixedSync('sync'), undefined)
  assert.equal(chmods.size, 2)
  assert.equal(seen.size, 2)
  assert.equal(finished.size, 2)
})

test('chmod ENOENT is fine, abort', async () => {
  const seen = new Set<string>()
  const finished = new Set<string>()
  const eperm = Object.assign(new Error('perm'), { code: 'EPERM' })
  const method = (p: string) => {
    if (!seen.has(p)) {
      seen.add(p)
      throw eperm
    } else {
      assert.equal(chmods.has(p), true)
      assert.equal(finished.has(p), false)
      finished.add(p)
    }
  }
  const asyncMethod = async (p: string) => method(p)
  const chmods = new Set()
  const chmodSync = (p: string, mode: number) => {
    assert.equal(chmods.has(p), false)
    chmods.add(p)
    assert.equal(mode, 0o666)
    throw Object.assign(new Error('no ent'), { code: 'ENOENT' })
  }
  const chmod = async (p: string, mode: number) => chmodSync(p, mode)
  const { fixEPERM, fixEPERMSync } = await mockImport(
    () => import('../src/fix-eperm.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          promises: { chmod },
          chmodSync,
        } as unknown as typeof import('../src/fs.js'),
      ],
    ],
  )
  const fixed = fixEPERM(asyncMethod)
  const fixedSync = fixEPERMSync(method)
  await fixed('async').then(n => assert.equal(n, undefined))
  assert.equal(fixedSync('sync'), undefined)
  assert.equal(chmods.size, 2)
  assert.equal(seen.size, 2)
  assert.equal(finished.size, 0)
})

test('chmod other than ENOENT is failure', async () => {
  const seen = new Set()
  const finished = new Set()
  const eperm = Object.assign(new Error('perm'), { code: 'EPERM' })
  const method = (p: string) => {
    if (!seen.has(p)) {
      seen.add(p)
      throw eperm
    } else {
      assert.equal(chmods.has(p), true)
      assert.equal(finished.has(p), false)
      finished.add(p)
    }
  }
  const asyncMethod = async (p: string) => method(p)
  const chmods = new Set()
  const chmodSync = (p: string, mode: number) => {
    assert.equal(chmods.has(p), false)
    chmods.add(p)
    assert.equal(mode, 0o666)
    throw Object.assign(new Error('ent bro'), { code: 'OHNO' })
  }
  const chmod = async (p: string, mode: number) => chmodSync(p, mode)
  const { fixEPERM, fixEPERMSync } = await mockImport(
    () => import('../src/fix-eperm.js'),
    [
      [
        () => import('../src/fs.js'),
        {
          promises: { chmod },
          chmodSync,
        } as unknown as typeof import('../src/fs.js'),
      ],
    ],
  )
  const fixed = fixEPERM(asyncMethod)
  const fixedSync = fixEPERMSync(method)
  await assert.rejects(fixed('async'), { code: 'EPERM' })
  assert.throws(() => fixedSync('sync'), { code: 'EPERM' })
  assert.equal(chmods.size, 2)
  assert.equal(seen.size, 2)
  assert.equal(finished.size, 0)
})
