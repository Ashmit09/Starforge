import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cameraStep, drawingSize, FRAME_RADIUS, MAX_PITCH, orbitPosition,
  prominenceBuffers, ZOOM_MAX, ZOOM_MIN,
} from '../src/solar/surface.js'

const initial = () => ({ yaw: 0, pitch: 0, zoom: 1 })

test('orbit stays on a sphere and cannot flip through either pole', () => {
  const view = initial()
  for (const sign of [-1, 1]) {
    cameraStep(view, { yaw: sign * Math.PI, pitch: sign * 5, zoom: 1 }, .016, true)
    assert.equal(view.pitch, sign * MAX_PITCH)
    assert.ok(Math.abs(Math.hypot(...orbitPosition(view)) - 4) < 1e-6)
    assert.ok(orbitPosition(view)[2] < 0)
  }
})

test('damped camera converges without overshoot and resets exactly', () => {
  const view = initial()
  const target = { yaw: 1.1, pitch: -.53, zoom: 1.25 }
  for (let i = 0; i < 100; i++) {
    const last = view.zoom
    cameraStep(view, target, 1/60)
    assert.ok(view.zoom >= last && view.zoom <= target.zoom)
    if (i === 0) assert.ok(view.zoom < target.zoom)
  }
  assert.deepEqual(view, target)
  for (let i = 0; i < 100; i++) cameraStep(view, initial(), 1/60)
  assert.deepEqual(view, initial())
})

test('reduced motion uses immediate input and respects zoom bounds', () => {
  const view = initial()
  cameraStep(view, { yaw: .5, pitch: .2, zoom: 10 }, 0, true)
  assert.deepEqual(view, { yaw: .5, pitch: .2, zoom: ZOOM_MAX })
  cameraStep(view, { ...initial(), zoom: -1 }, 0, true)
  assert.equal(view.zoom, ZOOM_MIN)
  assert.ok(FRAME_RADIUS / ZOOM_MAX > 1.4, 'canvas leaves space for prominences')
})

test('square drawing buffer follows resizing with separate mobile and desktop caps', () => {
  assert.equal(drawingSize(0, false), 1)
  assert.equal(drawingSize(320.5, true), 321)
  assert.equal(drawingSize(2160, true), 900)
  assert.equal(drawingSize(2160, false), 1440)
})

for (const coarse of [true, false]) {
  test('finite, indexed paths and bounded particles on ' + (coarse ? 'touch' : 'desktop'), () => {
    const { ribbons, sparks } = prominenceBuffers(coarse)
    for (const batch of [ribbons, sparks]) {
      const count = batch.seed.length
      assert.equal(batch.position.length, 3 * count)
      assert.equal(batch.path.length, 4 * count)
      assert.equal(batch.bearing.length, count)
      for (const values of Object.values(batch)) assert.ok(values.every(Number.isFinite))
      assert.ok(batch.seed.every(s => s > 0 && s < 1))
    }
    assert.ok(ribbons.seed.length < 65536)
    assert.ok(ribbons.index.every(i => i >= 0 && i < ribbons.seed.length))
    assert.equal(ribbons.index.length % 6, 0)
    assert.ok(sparks.seed.length > 0 && sparks.seed.length <= (coarse ? 210 : 610))
    assert.ok(sparks.seed.every(s => ribbons.seed.includes(s)))
    assert.ok(new Set(sparks.bearing).size > 3)
  })
}

test('shared geometry and outstanding loads are disposed only once', async t => {
  let three
  try { three = await import('three') }
  catch (e) {
    if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e
    return t.skip('Requires installed web dependencies')
  }
  const { createSun } = await import('../src/journey/sun.js')
  let complete, ready = 0
  const texture = new three.Texture()
  const solar = createSun({
    loader: { load(_url, done) { complete = done; return texture } },
    onReady: () => ready++,
  })
  const scene = new three.Scene()
  scene.add(solar.group)
  const resources = new Set([texture])
  solar.group.traverse(node => {
    if (node.geometry) resources.add(node.geometry)
    if (node.material) resources.add(node.material)
  })
  assert.equal(resources.size, 8)
  let count = 0
  for (const item of resources) item.addEventListener('dispose', () => count++)
  solar.dispose()
  solar.dispose()
  complete()
  assert.equal(ready, 0)
  assert.equal(scene.children.length, 0)
  assert.equal(count, resources.size)
})
