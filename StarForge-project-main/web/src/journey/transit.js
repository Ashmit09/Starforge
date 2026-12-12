import { CatmullRomCurve3, Vector3 } from 'three'

export const clamp = value => Math.max(0, Math.min(1, value))
export const ramp = (value, start, end) => {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

export const SUN_POSITION = new Vector3(.87, .02, 0)
export const EARTH_POSITION = new Vector3(24, .42, -11)
export const SUN_SCALE = 1.44
export const EARTH_SCALE = 1.42

const vectors = points => points.map(point => new Vector3(...point))

// World-space rails begin at the existing solar camera and join the Earth chapter.
const positionRail = new CatmullRomCurve3(vectors([
  [0, 0, 6.45], [.6, .62, 8.9], [4.1, 1.25, 9.4],
  [10.4, 1.55, 5.4], [16.5, 1.34, .65], [20.45, .82, -3.7], [23.06, .48, -5.45],
]))
const targetRail = new CatmullRomCurve3(vectors([
  [0, 0, 0], [4.12, 1.37, .1], [8.65, 1.90, -.9],
  [16.65, 1.65, -2.7], [21.25, .66, -7.0], [22.5, .38, -10.5], [23.06, .48, -11],
]))

export function transitCamera(timeline, narrow, position, target) {
  const t = clamp((timeline - 3) / 2)
  positionRail.getPoint(t, position)
  targetRail.getPoint(t, target)
  if (narrow) {
    const transition = ramp(t, 0, .19)
    position.z += 1.548
    const follow = ramp(t, .01, .115) * (1 - ramp(t, .28, .52))
    target.x += .69 * ramp(t, .33, 1) + 2.55 * follow
    target.y += .83 * follow - 1.55 * transition
    position.y -= 1.52 * ramp(t, .23, 1)
  }
}

export function sampleDisturbance(timeline, state) {
  state.eruptionProgress = ramp(timeline, 1.06, 1.85)
  state.eruptionIntensity = ramp(timeline, 1.06, 1.36) * (1 - ramp(timeline, 1.82, 2.72))
  state.cmeProgress = ramp(timeline, 1.56, 4.31)
  state.cmeOpacity = ramp(timeline, 1.56, 1.96) * (1 - ramp(timeline, 3.72, 4.30))
  state.particleProgress = clamp((timeline - 1.85) / 2.56)
  state.particleOpacity = ramp(timeline, 1.85, 2.21) * (1 - ramp(timeline, 3.91, 4.35))
  state.transitionProgress = clamp((timeline - 3) / 2)
}
