import assert from 'node:assert/strict'
import { afterEach, describe, test } from 'vitest'
import { COMPACTION_POLICY_HOOK, reserveGeometry } from '../../src/client/reserve'

const slot = globalThis as Record<PropertyKey, unknown>
const install = (value: unknown): void => { slot[COMPACTION_POLICY_HOOK] = value }

afterEach(() => { Reflect.deleteProperty(globalThis, COMPACTION_POLICY_HOOK) })

describe('effective compaction policy hook', () => {
  test('an installed resolver receives the routed model and window and supplies the displayed geometry', () => {
    let received: unknown
    const geometry = { threshold: 320_000, headroom: 614_464, output: 65_536, showTrigger: true }
    install({ resolve(request: unknown) { received = request; return geometry } })
    assert.deepEqual(reserveGeometry(1_000_000, 65_536, { provider: 'chatgpt', model: 'gpt-6.3-astra' }), geometry)
    assert.deepEqual(received, { contextWindow: 1_000_000, maxOutputTokens: 65_536, provider: 'chatgpt', model: 'gpt-6.3-astra' })
  })

  test('a resolver may omit target identity and explicitly hide a boundary trigger', () => {
    let received: unknown
    install({ resolve(request: unknown) { received = request; return { threshold: 400_000, headroom: 65_536, output: 65_536, showTrigger: false } } })
    assert.deepEqual(reserveGeometry(1_000_000, 65_536), { threshold: 400_000, headroom: 65_536, output: 65_536 })
    assert.deepEqual(received, { contextWindow: 1_000_000, maxOutputTokens: 65_536 })
  })

  test('effective geometry can use the whole remaining window without the default headroom', () => {
    install({ resolve: () => ({ threshold: 40_000, headroom: 0, output: 60_000 }) })
    assert.deepEqual(reserveGeometry(100_000, 60_000), { threshold: 40_000, headroom: 0, output: 60_000 })
    assert.deepEqual(reserveGeometry(100_000, 200_000), { threshold: 40_000, headroom: 0, output: 60_000 })
    install({ resolve: () => ({ threshold: 100_000, headroom: 0, output: 0 }) })
    assert.deepEqual(reserveGeometry(100_000, undefined), { threshold: 100_000, headroom: 0, output: 0 })
  })

  test('missing, malformed, throwing or non-object hooks leave the shipped estimate in place', () => {
    const expected = { threshold: 800_000, headroom: 65_536, output: 8_000 }
    for (const value of [undefined, null, 1, 'hook', {}, { resolve: true }, { resolve() { return null } }]) {
      install(value)
      assert.deepEqual(reserveGeometry(1_000_000, 8_000), expected)
    }
    install({ resolve() { throw new Error('unavailable') } })
    assert.deepEqual(reserveGeometry(1_000_000, 8_000), expected)
  })

  test('a malformed geometry is ignored as a whole', () => {
    const expected = { threshold: 800_000, headroom: 65_536, output: 8_000 }
    const valid = { threshold: 400_000, headroom: 65_536, output: 65_536, showTrigger: true }
    const malformed: unknown[] = [
      null,
      1,
      'geometry',
      [],
      { ...valid, threshold: '400000' },
      { ...valid, threshold: Number.NaN },
      { ...valid, threshold: 400_000.5 },
      { ...valid, threshold: -1 },
      { ...valid, threshold: 1_000_001 },
      { ...valid, output: '65536' },
      { ...valid, output: Number.POSITIVE_INFINITY },
      { ...valid, output: 0.5 },
      { ...valid, output: -1 },
      { ...valid, output: 1_000_001 },
      { ...valid, headroom: '65536' },
      { ...valid, headroom: Number.NaN },
      { ...valid, headroom: 0.5 },
      { ...valid, headroom: -1 },
      { ...valid, headroom: 1_000_001 },
      { ...valid, showTrigger: 'yes' },
    ]
    for (const geometry of malformed) {
      install({ resolve: () => geometry })
      assert.deepEqual(reserveGeometry(1_000_000, 8_000), expected, JSON.stringify(geometry))
    }
  })

  test('an invalid window still has no reserve even with a resolver installed', () => {
    let calls = 0
    install({ resolve() { calls += 1; return { threshold: 1, headroom: 0, output: 0 } } })
    assert.equal(reserveGeometry(undefined, 8_000), undefined)
    assert.equal(reserveGeometry(0, 8_000), undefined)
    assert.equal(reserveGeometry(-1, 8_000), undefined)
    assert.equal(reserveGeometry(Number.NaN, 8_000), undefined)
    assert.equal(reserveGeometry(Number.POSITIVE_INFINITY, 8_000), undefined)
    assert.equal(calls, 0)
  })
})
