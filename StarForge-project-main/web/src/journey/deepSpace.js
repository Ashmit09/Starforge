import { Group, Matrix4, Vector3 } from 'three'
import { clamp, ramp } from './transit.js'
import { createMeteors } from './meteors.js'
import { createStones } from './meteoroids.js'
import { nightSky, noiseTile } from './nightSky.js'

const mix = (a,b,t) => a+(b-a)*t

// Camera distances use the existing globe radius. The first sample inherits the
// incoming orbit distance and lens shift, including its portrait framing.
export function samplePassage(p, aspect, distance, x, y, shot) {
  const compact = aspect <= 1
  const away = ramp(p,0,.218)
  const coast = ramp(p,.207,.52)
  const approach = ramp(p,.451,.601)
  const returnToSky = ramp(p,compact ? .876 : .9,1)
  const land = ramp(p,.745,.809)*(1-ramp(p,.902,.955))
  const wide = mix(distance,12.18,away)
  const horizon = mix(wide,1.82,approach)
  shot.p = p
  shot.aspect = aspect
  shot.compact = compact
  shot.land = land
  shot.entry = (p-.588)/.136
  shot.range = mix(horizon,compact ? 10.2 : 6.35,returnToSky)
  shot.yaw = mix(.058*(1-away)*away-.19*coast,compact ? -.046 : 0,returnToSky)
  shot.pitch = mix(-.153*coast+.061*approach,compact ? .078 : 0,returnToSky)
  const center = mix(x, compact ? .763 : .878,away)
  shot.cx = mix(mix(center, compact ? .51 : .668,approach),compact ? .51 : .77,returnToSky)
  const low = mix(y, compact ? .625 : .734,away)
  shot.cy = mix(mix(low,compact ? 1.248 : 1.405,approach),compact ? .456 : .625,returnToSky)+land*.47
  shot.atmosphere = .1+.54*approach*(1-returnToSky)
  shot.starlight = (1-.65*approach*(1-returnToSky))*(1-land)
}

export function createDeepSpace(earth, story, mobile) {
  const tile = noiseTile()
  const sky = nightSky(mobile,tile)
  const stones = createStones(mobile,tile)
  const meteors = createMeteors(mobile)
  const frame = new Group(), orbit = new Group()
  frame.add(sky.far,sky.dust,orbit)
  orbit.add(stones.inSpace,stones.surface,meteors.root)
  earth.add(frame)
  const basis = new Matrix4()
  const eye = new Vector3(), anchor = new Vector3()
  const shot = {
    screen(point,x,y,depth) {
      const scale = shot.field*depth
      point.set((x-shot.cx)*scale*shot.aspect,(shot.cy-y)*scale,shot.range-depth)
    },
  }
  const view = story.firstElementChild
  let travel
  function resize() {
    travel = Math.max(.01,1-view.offsetHeight/story.offsetHeight)
  }
  resize()
  const observer = new ResizeObserver(resize)
  observer.observe(story)
  const copy = Array.from(story.querySelectorAll('[data-space-stop]'))
  const stops = copy.map(section=>Number(section.dataset.spaceStop))
  const buttons = Array.from(story.querySelectorAll('[data-space-button]'))
  const label = story.querySelector('.cosmos-label')
  let selected = -1, lastProgress, lastWidth, lastHeight
  function annotate(camera,width,height) {
    const {p} = shot
    if (lastProgress === p && lastWidth === width && lastHeight === height) return
    lastProgress = p
    lastWidth = width
    lastHeight = height
    const current = stops.findLastIndex(start=>p>=start)
    if (current !== selected) {
      selected = current
      copy.forEach((el,i)=>{
        el.setAttribute('aria-hidden',String(i!==current))
        if (i===current) buttons[i].setAttribute('aria-current','step')
        else buttons[i].removeAttribute('aria-current')
      })
    }
    story.style.setProperty('--passage',String(p))
    let text
    if (p>.116 && p<.273) {
      text = 'Spiral galaxy'
      const center = sky.center
      frame.localToWorld(anchor.set(center.x-.053,center.y+.042,-1).multiplyScalar(12).add(eye))
    } else if (p>.618 && p<.713) {
      text = 'Luminous wake'
      orbit.localToWorld(anchor.copy(meteors.anchor))
    }
    label.hidden = !text
    if (!text) return
    anchor.project(camera)
    const x = (1+anchor.x)*width*.5, y = (1-anchor.y)*height*.5
    label.hidden = y < 123 || x < 12 || x > width-12
    label.textContent = text
    label.style.left = x+'px'
    label.style.top = y+'px'
    label.dataset.left = String(x>width-145)
  }

  function update(timeline,state,camera,atmosphere,width,height,seconds,pixels) {
    const blend = ramp(timeline,6.9,7.028)
    frame.visible = blend > 0
    state.spaceProgress = clamp((timeline-7)/travel)
    if (!frame.visible) return
    // Express the passage in a tangent frame at the incoming camera. The shared
    // globe stays at its original world position for the entire flight.
    basis.lookAt(camera.position,earth.position,camera.up)
    frame.quaternion.setFromRotationMatrix(basis)
    const distance = earth.position.distanceTo(camera.position)/earth.scale.x
    const {offsetX,offsetY} = camera.view
    shot.field = 2*Math.tan(camera.fov*Math.PI/360)
    samplePassage(state.spaceProgress,width/height,distance,.5-offsetX/width,.5-offsetY/height,shot)
    orbit.rotation.set(shot.pitch,shot.yaw,0,'YXZ')
    eye.set(0,0,shot.range).applyQuaternion(orbit.quaternion)
    camera.up.set(0,1,0).applyQuaternion(orbit.quaternion).applyQuaternion(frame.quaternion)
    camera.position.copy(eye).applyQuaternion(frame.quaternion)
    atmosphere.uniforms.observer.value.copy(camera.position)
    atmosphere.uniforms.atmosphere.value = shot.atmosphere
    camera.position.multiplyScalar(earth.scale.x).add(earth.position)
    state.cameraTarget.copy(earth.position)
    camera.setViewOffset(width,height,(.5-shot.cx)*width,(.5-shot.cy)*height,width,height)
    const exposure = ramp(shot.p,.015,.16) * (1-.94*ramp(shot.p,.304,.512)) + .76*ramp(shot.p,.949,1)
    const pointSize = pixels*Math.min(1,Math.sqrt(height/750))
    sky.update(eye,shot,blend*shot.starlight*(1-ramp(timeline,7.87,8)),seconds,pointSize,exposure)
    meteors.update(shot,seconds,pixels,width,height)
    stones.update(shot,seconds,meteors.origin)
  }

  return {
    update, annotate,
    resetLabels() {
      label.hidden = true
      copy.forEach(el=>el.removeAttribute('aria-hidden'))
      buttons.forEach(el=>el.removeAttribute('aria-current'))
    },
    dispose() {
      observer.disconnect()
      stones.dispose()
      tile.dispose()
    },
  }
}
