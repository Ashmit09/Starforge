import { Group, Matrix4, Quaternion, Vector3 } from 'three'
import { createShapScene } from './shapScene.js'
import { stages } from './engineData.js'
import { clamp, ramp } from './transit.js'
import { aperture, calibration, currents, ensemble, featureStack, observatory } from './engineGeometry.js'

const mix = (a,b,t) => a+(b-a)*t

export function sampleEngine(timeline, travel, output) {
  const p = clamp((timeline-8)/travel)
  output.progress = p
  output.entry = ramp(timeline,7.87,8)
  output.stage = Math.min(stages.length-1,Math.floor(p*stages.length))
  output.features = ramp(p,.132,.255)
  output.models = ramp(p,.34,.463)
  output.calibrate = ramp(p,.54,.663)
  output.forecast = ramp(p,.739,.865)
  return output
}

// The story uses the same normalized section coordinate as the previous
// chapters. Screen position is measured only on layout changes, never on scroll.
export function createEngineScene(scene, story, mobile) {
  const view=story.firstElementChild
  const dial=view.querySelector('.instrument')
  const sections=Array.from(view.querySelectorAll('[data-inference-step]'))
  const buttons=Array.from(view.querySelectorAll('nav button'))
  let travel, cx, cy, size
  function resize() {
    travel=Math.max(.01,1-view.offsetHeight/story.offsetHeight)
    cx=dial.offsetLeft/view.offsetWidth
    cy=dial.offsetTop/view.offsetHeight
    size=Math.max(1,dial.offsetWidth)
  }
  const observer=new ResizeObserver(resize)
  for (const el of [story,view,dial]) observer.observe(el)
  resize()
  let current=-1, previousProgress=-1
  function showStage(index) {
    if (current===index) return
    current=index
    sections.forEach((el,i)=>{
      el.setAttribute('aria-hidden',String(index!==i))
      el.inert=index!==i
      if (i===index) buttons[i].setAttribute('aria-current','step')
      else buttons[i].removeAttribute('aria-current')
    })
  }
  const root=new Group()
  scene.add(root)
  const layers={}
  function replace(key,layer) {
    layers[key]?.dispose()
    layers[key]=layer
    if (layer) root.add(layer.root)
  }
  replace('orbits',observatory(mobile))
  replace('currents',currents(mobile))
  let last
  function refresh(data) {
    if (!data || data===last) return
    if (last?.trace!==data.trace || last?.index!==data.index || last?.architecture!==data.architecture) {
      replace('features',data.trace && featureStack(data))
    }
    if (!last || last.trace!==data.trace || last.architecture!==data.architecture) {
      replace('models',data.trace && ensemble(data))
      replace('curve',data.trace && calibration(data))
    }
    if (!last || last.forecast?.probability!==data.forecast?.probability) {
      replace('gauge',aperture(mobile,data.forecast?.probability))
    }
    last=data
  }
  const basis=new Matrix4(), direction=new Vector3(), normal=new Vector3(0,1,0)
  const tilt=new Quaternion(), side=new Vector3(1,0,0)
  const pose={}
  let explanation
  function update(timeline,state,camera,solar,width,height,seconds,pixels,data,shap) {
    const {progress:p,stage,entry,features,models,calibrate,forecast}=sampleEngine(timeline,travel,pose)
    state.engineProgress=p
    state.engineStage=stage
    root.visible=entry>0
    showStage(stage)
    if (!root.visible) return
    refresh(data)
    // Inherit the outgoing Earth pose and dolly to the optical axis of the
    // instruments. One local unit projects to the radius of the DOM dial.
    basis.lookAt(camera.position,state.cameraTarget,camera.up)
    root.quaternion.setFromRotationMatrix(basis)
    const distance=2*height/(size*2*Math.tan(camera.fov*Math.PI/360))
    const incoming=camera.position.distanceTo(state.cameraTarget)
    direction.set(0,-Math.max(9,.92*distance),0).applyQuaternion(root.quaternion)
    root.position.copy(state.cameraTarget).add(direction)
    state.cameraTarget.addScaledVector(direction,entry)
    const yaw=-.17*Math.sin(p*5*Math.PI)*(1-calibrate)
    tilt.setFromAxisAngle(side,-.13*Math.sin(p*4*Math.PI)*(1-calibrate))
    direction.set(0,0,mix(incoming,distance,entry)).applyQuaternion(tilt)
      .applyAxisAngle(normal,yaw).applyQuaternion(root.quaternion)
    camera.position.copy(state.cameraTarget).add(direction)
    camera.setViewOffset(width,height,mix(camera.view.offsetX,(.5-cx)*width,entry),
      mix(camera.view.offsetY,(.5-cy)*height,entry),width,height)
    const scale=pixels*size/600*distance/3.6
    const clock=seconds*.25+p*2
    if (!explanation && timeline>8.7) explanation=createShapScene(root,story.nextElementSibling,mobile)
    const ring=explanation?.update(timeline,state,shap,clock,scale,seconds) ?? 1
    const {orbits,currents:sky,features:stack,models:branches,curve,gauge}=layers
    sky.root.rotation.set(.18*Math.sin(p*8),.19*Math.cos(p*9),p*3.4+seconds*.021)
    sky.update(entry*(.92-.52*models+.54*forecast),clock*.58,scale)
    orbits.root.rotation.set(.03,.15,-seconds*.018-p*1.9)
    orbits.update(entry*(1-features),clock,scale)
    if (stack) {
      stack.root.rotation.set(.36+.12*Math.sin(p*12),stack.angle+.96*(p-.3),-.13,'ZXY')
      stack.root.scale.setScalar(.3+.68*features-.4*models)
      stack.update(features*(1-models),clock,scale)
    }
    if (branches) {
      branches.root.rotation.y=(1-models)*.79+calibrate*.98
      branches.update(models*(1-calibrate),clock,scale)
    }
    if (curve) {
      curve.root.rotation.y=-(1-calibrate)*.87-forecast*.75
      curve.update(calibrate*(1-forecast),clock,scale)
    }
    if (gauge) {
      gauge.root.rotation.x=(1-forecast)*1.19
      gauge.update(forecast*ring,clock,scale)
    }
    solar.group.position.copy(root.position)
    solar.group.visible=features<.99
    solar.settings.scale=.55*(1-features)
    solar.settings.flareIntensity=.38
    if (previousProgress!==p) {
      previousProgress=p
      const edge=Math.abs(p*stages.length-Math.round(p*stages.length))
      const fade=p<.1 || p>.9 ? 1 : ramp(edge,0,.155)
      story.style.setProperty('--copy-alpha',String(.65+.35*fade))
      story.style.setProperty('--arrival',String(forecast))
    }
  }
  function resetLabels() {
    current=-1
    explanation?.reset()
    sections.forEach((el,i)=>{
      el.removeAttribute('aria-hidden')
      el.inert=false
      buttons[i].removeAttribute('aria-current')
    })
    story.style.removeProperty('--arrival')
    story.style.removeProperty('--copy-alpha')
  }
  return {
    update, resetLabels,
    dispose() {
      observer.disconnect()
      explanation?.dispose()
      Object.values(layers).forEach(layer=>layer?.dispose())
      root.removeFromParent()
    },
  }
}
