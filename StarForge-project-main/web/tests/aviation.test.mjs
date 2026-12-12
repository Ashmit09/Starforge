import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { sampleFlight } from '../src/journey/aviationScene.js'
import { aircraftPosition, turnStart } from '../src/journey/flightPaths.js'

const travel = 1 - 1 / 7.4

test('the orbit, flight and pullback replay in either scroll direction', () => {
  const state = {}
  const stops = [5.3, 5.76, 6, 6.2, 6.4, 6.54, 6.69, 6.78, 6.9, 7]
  const sample = time => {
    sampleFlight(time, travel, state)
    return { ...state }
  }
  const forward = stops.map(sample)
  assert.equal(forward[0].orbitBlend, 0)
  assert.ok(forward[1].orbitBlend > 0 && forward[1].orbitBlend < 1)
  assert.equal(forward[2].aviationProgress, 0)
  assert.equal(forward.at(-1).pullback, 1)
  assert.deepEqual(stops.reverse().map(sample), forward.reverse())
})

test('each scientific example can be viewed in isolation', () => {
  const state = {}
  for (const [progress, expected] of [
    [.067, [0,0,0]], [.268, [1,0,0]], [.474, [0,1,0]], [.628, [0,0,1]], [.86, [0,0,0]],
  ]) {
    sampleFlight(6 + progress * travel, travel, state)
    assert.deepEqual([state.hf, state.navigation, state.radiation], expected)
  }
})

test('alternative routes share the polar track before the turn and stay above Earth', () => {
  const routes = ['polar', 'high', 'lower']
  let previous
  for (let i = 0; i <= 200; i++) {
    const state = {}
    sampleFlight(6 + travel * i / 200, travel, state)
    const points = routes.map(route => aircraftPosition(state.routeAngle, new Vector3(), route))
    points.forEach((point, index) => {
      assert.ok(point.length() > 1)
      if (previous) assert.ok(point.distanceTo(previous[index]) < .08)
      if (state.routeAngle <= turnStart) assert.deepEqual(point, points[0])
    })
    previous = points
  }
  const [polar, high, lower] = previous.map(point => point.normalize().y)
  assert.ok(polar > high && high > lower)
})
