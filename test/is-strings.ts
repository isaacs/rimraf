import { assert, test } from 'ubqtest'
import { isStrings } from '../src/is-strings.js'

test('isStrings', () => {
  assert.equal(isStrings('asdf'), true)
  assert.equal(isStrings('asdf'.split('')), true)
  assert.equal(isStrings([]), true)
  //@ts-expect-error
  assert.equal(isStrings([{ x: 1 }]), false)
  //@ts-expect-error
  assert.equal(isStrings({ x: 1 }), false)
})
