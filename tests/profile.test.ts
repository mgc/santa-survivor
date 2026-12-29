import assert from 'node:assert/strict'
import test from 'node:test'
import { features, sculpt, skinColor, targets } from '../src/faces/head.ts'
import { compact } from '../src/faces/light.ts'
import {
  defaults,
  displayName,
  readProfile,
  sameFace,
  styles,
  traits,
} from '../src/game/profile.ts'

test('Only validated names and known customization choices enter the roster', () => {
  const p = { ...defaults[2], name: '  Etoile  d’Or ' }
  assert.deepEqual(readProfile({ ...p, unknown: 'ignored' }), { ...p, name: 'Etoile d’Or' })
  assert.equal(displayName('E\u0301toile'), 'Étoile')
  assert.equal(displayName('雪だるま'), '雪だるま')
  for (const name of [null, 8, '', '--', 'a'.repeat(15), '<i>Hi</i>', 'a"b', 'a\nb', 'a\u202eb'])
    assert.equal(readProfile({ ...p, name }), undefined)
  for (const key of ['base' as const, ...traits]) {
    const size = key === 'base' ? defaults.length : styles[key].length
    for (const value of [null, undefined, true, -1, '1', 0.1, NaN, Infinity, size])
      assert.equal(readProfile({ ...p, [key]: value }), undefined)
  }
})

test('A saved face is independent of name, clothing color and new seat assignments', () => {
  for (const p of defaults) {
    const saved = readProfile({ ...p, name: 'Robin', color: (p.color + 1) % defaults.length })!
    assert.equal(saved.base, p.base)
    assert(sameFace(saved, p))
    for (const key of traits) {
      if (key === 'color') continue
      assert(!sameFace(saved, { ...saved, [key]: (saved[key] + 1) % styles[key].length }))
    }
  }
})

test('The animated face supports every trait, including both green skins', () => {
  for (const name of ['Mint', 'Moss'] as const) {
    const c = skinColor(styles.skin.indexOf(name))
    assert(c.g > c.r && c.g > c.b)
  }
  for (let i = 0; i < Math.max(...traits.map((k) => styles[k].length)); i++) {
    const look = { ...defaults[i % defaults.length] }
    for (const key of traits) look[key] = i % styles[key].length
    const { geometry, apply } = compact(sculpt(look, true))
    apply(
      features.map(() => 0.25),
      targets.map((k) => Number(k === 'Blink')),
    )
    for (const key of ['position', 'normal', 'color']) {
      const attribute = geometry.attributes[key]
      assert.equal(attribute.count, geometry.attributes.position.count)
      assert(attribute.array.every(Number.isFinite))
    }
    assert(geometry.index!.array.every((index) => index < geometry.attributes.position.count))
    geometry.dispose()
  }
})
