import { test } from 'node:test'
import assert from 'node:assert/strict'
import { openingMotion, openingPose } from '../src/journey/opening.js'

for (const [width, height, compact] of [[1440,900,false], [1280,720,false], [768,1024,true], [390,844,true], [320,568,true], [667,375,false]]) {
  test(`Hero framing at ${width} × ${height}`, () => {
    const radius = 1.75
    const pose = openingPose(width, height, 44, radius)
    const focal = height / (2 * Math.tan(22 * Math.PI / 180))
    const projected = focal * radius / Math.sqrt(pose.distance ** 2 - radius ** 2)
    const centerX = width / 2 - pose.shiftX
    const centerY = height / 2 - pose.shiftY
    if (compact) {
      assert.ok(centerY + projected < height * .52)
      assert.ok(projected > width * .29)
    } else {
      assert.ok(centerX - projected > width * .50)
      assert.ok(projected > height * .2)
    }
    const zoom = openingPose(width, height, 44, radius, 1.14)
    assert.ok(zoom.distance < pose.distance && zoom.distance > radius * 1.65)
  })
}

test('pointer damping, zoom and recentering remain bounded', () => {
  const motion = openingMotion()
  motion.point(3, -4)
  const start = motion.step(.016, 1.14)
  assert.ok(start.x > 0 && start.x < 1 && start.y < 0 && start.y > -1)
  let state
  for (let i = 0; i < 240; i++) state = motion.step(1/60, 1.14)
  assert.ok(Math.abs(state.zoom - 1.14) < .0001)
  motion.point(0,0)
  for (let i = 0; i < 240; i++) state = motion.step(1/60, 1)
  assert.ok(Math.abs(state.x) + Math.abs(state.y) + Math.abs(state.zoom - 1) < .0001)
})
