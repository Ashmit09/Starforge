import { Group, Matrix4, Vector3 } from 'three'
import { airliner } from './airliner.js'
import { aircraftPosition, flightPaths, turnStart } from './flightPaths.js'
import { clamp, ramp } from './transit.js'

const worldUp = new Vector3(0,1,0)
const blend = (a,b,t) => a + (b-a)*t

// The last viewport belongs to the pullback. Complete the move before the sticky canvas unpins.
export function sampleFlight(timeline, travel, state) {
  const p = clamp((timeline - 6) / travel)
  state.orbitBlend = ramp(timeline,5.49,6.016)
  state.aviationProgress = p
  state.hf = ramp(p,.134,.201) * (1-ramp(p,.316,.369))
  state.navigation = ramp(p,.334,.405) * (1-ramp(p,.49,.55))
  state.radiation = ramp(p,.521,.596) * (1-ramp(p,.69,.75))
  state.diversionProgress = ramp(p,.74,.935)
  state.pullback = ramp(p,.855,1)
  state.routeAngle = -.51 + .84*p + .62*state.diversionProgress
}

export function createAviation(earth, relay, atmosphere, story, mobile) {
  const plane = airliner(mobile)
  const paths = flightPaths(mobile, relay)
  const mount = new Group()
  mount.add(plane, paths.signals)
  const layer = new Group()
  layer.add(paths.routes, mount)
  earth.add(layer)
  const matrix = new Matrix4()
  const up = new Vector3(), forward = new Vector3(), across = new Vector3()
  const eye = new Vector3(), aim = new Vector3(), scaledEye = new Vector3()
  const marker = new Vector3()
  const view = story.firstElementChild
  const label = story.querySelector('[data-air-label]')
  const stops = Array.from(story.querySelectorAll('[data-air-stop]'))
  const captions = Array.from(story.querySelectorAll('[data-air-copy]'))
  const breakpoints = stops.map(el => Number(el.dataset.airStop))
  let selected = -1

  let previousProgress, previousWidth, previousHeight
  function annotate(p, camera, width, height) {
    if (p === previousProgress && width === previousWidth && height === previousHeight) return
    previousProgress = p
    previousWidth = width
    previousHeight = height
    const compact = width <= height
    const index = breakpoints.findLastIndex(start => p >= start)
    if (index !== selected) {
      selected = index
      captions.forEach((el, i) => {
        el.setAttribute('aria-hidden', String(i !== index))
        if (i === index) stops[i].setAttribute('aria-current','step')
        else stops[i].removeAttribute('aria-current')
      })
    }
    story.style.setProperty('--distance', String(p))
    const start = breakpoints[index], end = breakpoints[index+1] ?? 1
    const show = p > start+.025 && p < end-.02 && index > 0 && index < 4
    label.hidden = !show
    if (!show) return
    if (index === 1) marker.copy(paths.radioPeak)
    if (index === 2) {
      if (p < .421) marker.set(.01,.007,0)
      else marker.copy(paths.estimate)
    }
    if (index === 3) marker.set(.053,compact ? .098 : .076,0)
    mount.localToWorld(marker).project(camera)
    const text = index === 1 ? (p < .244 ? 'HF skywave' : 'Polar absorption')
      : index === 2 ? (p < .421 ? 'GNSS receiver' : 'Estimated position') : 'Particle shower'
    if (label.textContent !== text) label.textContent = text
    label.style.left = (.5 + marker.x*.5)*width+'px'
    label.dataset.left = String(marker.x > (compact ? .05 : width < 900 ? .56 : .69))
    label.style.top = Math.max(compact ? 117 : 97, (.5 - marker.y*.5)*height)+'px'
    label.dataset.below = String(index === 2)
  }

  let travel = 1
  function resize() {
    travel = Math.max(.01, 1 - view.offsetHeight / story.offsetHeight)
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(story)
  let replayStart = -Infinity, replayProgress = 0
  function frame(timeline, state, camera, width, height, seconds) {
    sampleFlight(timeline,travel,state)
    const { aviationProgress: p, orbitBlend, hf, navigation, radiation, pullback } = state
    const compact = width <= height
    const aspect = width/height
    const overview = ramp(p,.697,.853)
    const close = orbitBlend*(1-overview)
    const widening = ramp(timeline,5.30,5.62) * (1-ramp(timeline,5.62,6))
    const departure = 1 - ramp(timeline,5.5,5.83)
    camera.position.z += widening * 1.1
    layer.visible = orbitBlend > 0
    atmosphere.sky.visible = layer.visible
    atmosphere.uniforms.atmosphere.value = orbitBlend*(1-.72*overview-.18*pullback)
    if (!layer.visible) {
      camera.up.copy(worldUp)
      return departure
    }

    // Once the camera is wide, replay a newly selected route from the fork.
    // Scrolling back immediately restores the scrubbed flight.
    const route = story.dataset.route
    if (state.route && state.route !== route && overview === 1) {
      replayStart = seconds
      replayProgress = p
    }
    if (p < replayProgress || overview < 1) replayStart = -Infinity
    state.route = route
    const replay = ramp(seconds-replayStart,0,1.35)
    const angle = blend(turnStart,state.routeAngle,replay)
    aircraftPosition(angle, mount.position, state.route)
    up.copy(mount.position).normalize()
    aircraftPosition(angle+.0005, forward, state.route).sub(mount.position)
    across.crossVectors(forward,up).normalize()
    forward.crossVectors(up,across).normalize()
    mount.quaternion.setFromRotationMatrix(matrix.makeBasis(forward,up,across))
    const bank = state.route === 'polar' ? 0 : .24*Math.sin(state.diversionProgress*replay*Math.PI)
    plane.rotation.x = -.115 + .17*Math.sin(p*10) - bank
    plane.rotation.z = .045 + .007*Math.sin(seconds*.86)*close
    const flightOpacity = 1-ramp(timeline,6.884,6.997)
    plane.visible = orbitBlend > .15 && flightOpacity > 0
    plane.scale.setScalar((.155 + overview*.066) / 63 * ramp(orbitBlend,.15,.7)*flightOpacity)
    paths.update(state,width,height,seconds)
    paths.routes.visible = flightOpacity > 0
    if (flightOpacity < 1) {
      paths.routes.children.forEach(track => { track.material.uniforms.alpha.value *= flightOpacity })
    }

    // Vary the shot in a local east/up/south frame. Interpolate distance independently
    // of direction so the descent never cuts through the Earth.
    const yaw = .36 + .48*Math.sin(p*8+.32) - .29*hf - .1*navigation
    const pitch = .48 + .15*Math.cos(p*10) - .12*hf - .09*navigation
    const shortScreen = compact ? 0 : 1-ramp(height,420,620)
    const framing = compact ? Math.max(1.16,.93/aspect) : Math.max(.88,1.55/aspect)*(1+.11*shortScreen)
    const range = (.256 + .392*hf + .452*navigation + .083*radiation)*framing
    eye.copy(up).multiplyScalar(Math.sin(pitch))
      .addScaledVector(forward,Math.cos(pitch)*Math.sin(yaw))
      .addScaledVector(across,Math.cos(pitch)*Math.cos(yaw))
      .multiplyScalar(range).add(mount.position)
    const wide = compact ? Math.max(4.75,2.85/aspect) + pullback*2 : (3.29+pullback*1.15)*Math.max(.92,1.51/aspect)
    scaledEye.set(.22,.94,.63).setLength(wide)
    eye.lerp(scaledEye,overview)
    const center = ramp(p,.749,.862)
    aim.copy(mount.position).lerp(marker.set(.12,.29,.17).multiplyScalar(1-pullback),center)
    scaledEye.copy(camera.position).sub(earth.position).divideScalar(earth.scale.x)
    const radius = blend(scaledEye.length(),eye.length(),orbitBlend)
    scaledEye.normalize().lerp(eye.normalize(),orbitBlend).setLength(radius)
    atmosphere.uniforms.observer.value.copy(scaledEye)
    camera.position.copy(scaledEye).multiplyScalar(earth.scale.x).add(earth.position)
    state.cameraTarget.lerp(aim.multiplyScalar(earth.scale.x).add(earth.position),orbitBlend)
    camera.up.copy(worldUp).lerp(up,close).normalize()
    // Leave room for the near wing and the caption on landscape phones.
    const inset = .176 + .038*shortScreen
    const offsetX = compact ? 0 : -blend(inset,.128,overview)
    const offsetY = compact ? .145 - .066*navigation - .033*hf : .012 - .072*navigation - .023*hf
    camera.setViewOffset(width,height,offsetX*width*orbitBlend,offsetY*height*orbitBlend,width,height)
    atmosphere.uniforms.disturbance.value = hf + navigation*.73
    atmosphere.uniforms.phase.value = p + seconds*.016
    return departure
  }
  function resetLabels() {
    label.hidden = true
    stops.forEach(el => el.removeAttribute('aria-current'))
    captions.forEach(el => {
      el.removeAttribute('aria-hidden')
    })
  }
  return {
    frame, annotate, resetLabels,
    dispose() {
      observer.disconnect()
      plane.material.uniforms.paint.value.dispose()
    },
  }
}
