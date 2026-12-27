import { readFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { validateBytes } from 'gltf-validator'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import * as T from 'three'
import { launch, output } from './browser.mjs'
import { inspect } from './inspect.mjs'
import { features, targets } from '../src/faces/head.ts'
import { duration } from './acting.js'

await mkdir('.work/characters', { recursive: true })
const browser = await launch()
try {
  const page = await browser.open(1440, 900)
  const show = async (options) => page.evaluate((opts) => window.study.show(opts), options)
  const reference = page.getByRole('combobox', { name: 'Reference face' })
  const hasPrevious = await page.evaluate(() => window.study.lab.hasPrevious)
  assert.equal(await reference.isEnabled(), hasPrevious)
  if (hasPrevious) {
    await show({ time: 3.2, angle: -0.35, expression: 'Doubt' })
    await reference.selectOption('Previous')
    await page.waitForFunction(() => {
      const { lab, state } = window.study
      const [a, b] = lab.pair(state.seat, state.reference)
      return (
        state.reference === 'Previous' &&
        a.rig.root.visible &&
        a.expressive &&
        b === lab.pair(state.seat)[1]
      )
    })
    const { time, angle, expression } = await page.evaluate(() => window.study.state)
    assert.deepEqual([time, angle, expression], [3.2, -0.35, 'Doubt'])
    await reference.selectOption('Original')
    await show({ angle: 0.158 })
  }
  for (let i = 0; i < 6; i++) {
    const action = ['Idle', 'Carry', 'Run', 'Cheer', 'Idle', 'Carry'][i]
    await show({ seat: i, action, time: 1.6, expression: 'Sequence' })
    const coords = await page.evaluate(() => {
      const { lab, state } = window.study
      const [a, b] = lab.pair(state.seat)
      const compare = ['Mitten', 'Boot', 'Sleeve', 'Thigh'].map((key) => {
        const before = a.rig.root.getObjectsByProperty('name', key)
        const after = b.rig.root.getObjectsByProperty('name', key)
        return (
          before.length === 2 && before.every((m, j) => m.matrixWorld.equals(after[j].matrixWorld))
        )
      })
      const info = lab.renderer.info.render
      return { compare, triangles: info.triangles, draws: info.calls }
    })
    assert.ok(coords.compare.every(Boolean))
    const saved = page.waitForEvent('download')
    await page.locator('#save').click()
    const download = await saved
    const path = (i ? '.work/characters' : output) + '/' + download.suggestedFilename()
    await download.saveAs(path)
    const bytes = await readFile(path)
    const check = await validateBytes(new Uint8Array(bytes))
    if (check.issues.numErrors || check.issues.numWarnings)
      console.log(check.issues.messages.slice(0, 4))
    assert.equal(check.issues.numErrors, 0)
    assert.equal(check.issues.numWarnings, 0)
    const info = await inspect(path)
    assert.equal(info.clips, 1)
    assert.equal(info.weightChannels, 2)
    assert.deepEqual(
      info.morphs.map((x) => x.names),
      [features, targets],
    )
    const parsed = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '')
    const mixer = new T.AnimationMixer(parsed.scene)
    const clip = parsed.animations[0]
    assert.equal(clip.duration, duration)
    mixer.clipAction(clip).play()
    const eyes = parsed.scene.getObjectByName(info.morphs[1].mesh)
    mixer.setTime(1.6)
    assert.ok(eyes.morphTargetInfluences[eyes.morphTargetDictionary.Alarm] > 0.95)
    mixer.setTime(1.067)
    assert.ok(eyes.morphTargetInfluences[eyes.morphTargetDictionary.Blink] > 0.94)
    console.log(
      path,
      info.bytes,
      info.triangles,
      coords.draws,
      check.issues.numWarnings,
      'warnings',
    )
  }
  // Exercise the public controls as well as the clock used for captures.
  await page.keyboard.press('1')
  await page.getByRole('button', { name: 'Wink', exact: true }).click()
  await page.getByRole('button', { name: 'Carry', exact: true }).click()
  await page.locator('#solo').click()
  const state = () => page.evaluate(() => window.study.state)
  const selected = await state()
  assert.equal(selected.seat, 0)
  assert.equal(selected.solo, true)
  assert.equal(selected.action, 'Carry')
  assert.equal(selected.view, 'Full body')
  assert.equal(selected.expression, 'Wink')
  await page.keyboard.press('ArrowLeft')
  assert((await state()).angle < selected.angle)
  await page.locator('#reset').click()
  assert.equal((await state()).angle, selected.angle)
  await page.getByRole('button', { name: 'Chase', exact: true }).click()
  assert.equal((await state()).view, 'Chase')
  await page.locator('#solo').click()
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [768, 580],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height })
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  console.log('Studio controls and narrow screens passed')
} finally {
  await browser.close()
}
