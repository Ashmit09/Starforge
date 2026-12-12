import { openingMotion, openingPose } from './opening.js'
import { createAviation } from './aviationScene.js'
import { createEngineScene } from './engineScene.js'
import { createDeepSpace } from './deepSpace.js'
import { createAtmosphere, flightDeck } from './atmosphere.js'
import { createSun } from './sun.js'
import { createDisturbance } from './disturbance.js'
import { EARTH_POSITION, EARTH_SCALE, SUN_POSITION, SUN_SCALE, ramp, sampleDisturbance, transitCamera } from './transit.js'
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Line, LineBasicMaterial, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
} from 'three'

const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v))
const smooth = t => { const x = clamp(t); return x * x * (3 - 2 * x) }
const mix = (a, b, x) => a + (b - a) * x

// Opening poses preserve the established framing until the world-space transit rail.
const poses = [
  [6.8, 1.16, -.1, 1.75],
  [4.7, .75, -.25, 1.77],
  [3.65, .8, -.78, 1.6],
  [6.45, SUN_POSITION.x, SUN_POSITION.y, SUN_SCALE],
]

const sphereVertex = `
  varying vec2 coords;
  varying vec3 normalView, ground, eyeRay;
  void main() {
    ground = position;
    eyeRay = -(modelViewMatrix * vec4(position,1.)).xyz;
    coords = uv;
    normalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const earthFragment = `
  ${flightDeck}
  uniform sampler2D map;
  uniform vec3 lightView;
  uniform float reveal;
  varying vec2 coords;
  varying vec3 normalView;
  void main() {
    vec3 n = normalize(normalView);
    float light = smoothstep(-.30, .85, dot(n, lightView));
    vec3 albedo = texture2D(map, coords).rgb;
    vec3 color = albedo;
    float rim = pow(1. - max(0., n.z), 4.);
    color = color * (.14 + .94 * light) + vec3(.04, .22, .55) * rim * (.5 + light * .5);
    if (atmosphere > .001) {
      color = mix(color,atmosphereColor(albedo,light,n),atmosphere);
    }
    gl_FragColor = vec4(color * reveal, 1.);
  }
`
const coronaVertex = `
  varying vec2 point;
  void main() {
    point = uv * 2. - 1.;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`
const coronaFragment = `
  uniform vec3 tint;
  uniform float solar;
  uniform float reveal;
  varying vec2 point;
  void main() {
    float r = length(point);
    if (r < .58 || r > 1.) discard;
    float altitude = r - .59;
    float theta = atan(point.y, point.x);
    float rays = .65 + .16 * sin(theta * 17.) + .14 * cos(theta * 41.);
    float decay = mix(55., 15., solar);
    float haze = exp(-decay * max(0., altitude)) * smoothstep(.58, .60, r);
    haze *= mix(1., rays, solar) * (1. - smoothstep(.87, 1., r));
    gl_FragColor = vec4(tint, haze * mix(.84, .60, solar) * reveal);
  }
`
function starField(mobile, deep = false) {
  const count = deep ? (mobile ? 980 : 2300) : (mobile ? 2100 : 4600)
  const coords = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  let seed = 89
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
  for (let i = 0; i < count; i++) {
    const z = 6 + random() * 47
    const x = random() - .5, y = random() - .5
    coords[i * 3] = deep ? 42 + x * 102 : x * z * 3.45
    coords[i * 3 + 1] = deep ? y * 68 : y * z * 1.89
    coords[i * 3 + 2] = deep ? -z * 1.35 + 13 : -z
    seeds[i] = random()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(coords, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1))
  // A single point batch includes the sparse, nearer motes in the opening.
  return new Points(geometry, new ShaderMaterial({
    uniforms: { seconds: { value: 0 }, pixels: { value: 1 }, opening: { value: 1 }, opacity: { value: deep ? 0 : 1 }, deep: { value: Number(deep) } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      attribute float seed;
      uniform float seconds, pixels, opening, deep;
      varying float luminosity, dust;
      void main() {
        dust = step(.966,seed) * opening;
        vec3 p = position;
        p.xy += dust * vec2(sin(seed*820.+seconds*.11), cos(seed*490.+seconds*.09)) * .72;
        vec4 eye = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * eye;
        float distance = -eye.z;
        float nearby = deep * clamp(1.-distance*.11,0.,1.);
        gl_PointSize = pixels * (1.1 + 1.6*seed*seed + dust*2.3 + nearby);

        luminosity = (.24 + .55*seed*seed + .075*sin(165.*seed + seconds*.45)) * (1.-nearby);
      }`,
    fragmentShader: `
      uniform float opacity;
      varying float luminosity, dust;
      void main() {
        float r = length(gl_PointCoord - .5);
        vec3 hue = mix(vec3(.72,.79,1.), vec3(1.,.52,.2), dust);
        gl_FragColor = vec4(hue, opacity*luminosity*(1.-smoothstep(0.,.5,r))*(1.-dust*.48));
      }`,
  }))
}

function corona(color, solar) {
  return new Mesh(new PlaneGeometry(3.43, 3.43), new ShaderMaterial({
    vertexShader: coronaVertex, fragmentShader: coronaFragment,
    uniforms: { tint: { value: new Color(color) }, solar: { value: solar }, reveal: { value: 1 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
}

function curve(samples, point, color, opacity) {
  const vertices = Array.from({ length: samples }, (_, i) => point(i / (samples - 1)))
  return new Line(new BufferGeometry().setFromPoints(vertices), new LineBasicMaterial({
    color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false,
  }))
}

function fieldLines(earth) {
  const lines = new Group()
  for (let i = 0; i < 11; i++) {
    const azimuth = i * Math.PI / 5.5
    const stretch = 1.45 + (i % 3) * .24
    lines.add(curve(72, t => {
      const theta = .53 + t * (Math.PI - 1.06)
      const r = stretch * Math.sin(theta) ** 2
      const offset = r * Math.sin(theta)
      return new Vector3(
        offset * Math.cos(azimuth) * (Math.cos(azimuth) > 0 ? 1.28 : .88),
        r * Math.cos(theta) * 1.78, offset * Math.sin(azimuth),
      )
    }, 0x47baff, .37))
  }
  lines.rotation.z = -.24
  earth.add(lines)
  return lines
}

function satelliteOrbit(earth) {
  const orbit = new Group()
  orbit.rotation.set(.82, -.22, -.23)
  const radius = 1.29
  const track = curve(100, t => {
    const angle = t * Math.PI * 2
    return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
  }, 0x74c6fa, .38)
  orbit.add(track)
  const relay = new Group()
  relay.add(new Mesh(new BoxGeometry(.048, .062, .035), new MeshBasicMaterial({ color: 0xf6e5c6 })))
  const panelGeometry = new BoxGeometry(.092, .024, .012)
  const panelMaterial = new MeshBasicMaterial({ color: 0x4cb2e9 })
  for (const direction of [-1, 1]) {
    const panel = new Mesh(panelGeometry, panelMaterial)
    panel.position.x = direction * .072
    relay.add(panel)
  }
  orbit.add(relay)
  earth.add(orbit)
  return { orbit, relay, track, radius }
}

const projection = new Vector3()
function positionMarkers(root, target, camera, active) {
  root?.querySelectorAll('[data-world-marker]').forEach(element => {
    if (!active) { element.style.visibility = 'hidden'; return }
    projection.set(Number(element.dataset.x), Number(element.dataset.y), Number(element.dataset.z))
    target.localToWorld(projection).project(camera)
    const visible = Math.abs(projection.x) < .95 && Math.abs(projection.y) < .9
    element.style.visibility = visible ? 'visible' : 'hidden'
    if (visible) {
      element.style.left = (projection.x * 50 + 50) + '%'
      element.style.top = (50 - projection.y * 50) + '%'
    }
  })
}

function positionNote(element, point, camera, active) {
  if (!element) return
  projection.copy(point).project(camera)
  const visible = active && projection.z > -1 && projection.z < 1 &&
    Math.abs(projection.x) < .93 && Math.abs(projection.y) < .85
  element.hidden = !visible
  if (visible) {
    element.dataset.side = projection.x > .42 || projection.x > -.53 && ['flare', 'cme'].includes(element.dataset.disturbanceNote) ? 'left' : 'right'
    element.style.left = (projection.x * 50 + 50) + '%'
    element.style.top = Math.max(14, 50 - projection.y * 50) + '%'
  }
}

export function mountFlight(canvas, root, controls) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const renderer = new WebGLRenderer({ canvas, context: gl })
  renderer.setClearColor(0x050508, 1)
  renderer.outputColorSpace = SRGBColorSpace
  const scene = new Scene()
  const camera = new PerspectiveCamera(44, 1, .05, 120)
  const mobile = matchMedia('(pointer: coarse), (max-width: 739px)').matches
  const geometry = new SphereGeometry(1, mobile ? 56 : 88, mobile ? 40 : 64)
  const earth = new Group()
  const loader = new TextureLoader()
  let ready = false, failed = false
  let rendering = false
  let destroyed = false
  const solar = createSun({
    coarse: mobile, loader,
    onReady: () => { ready = true },
    // Preserve the stage's existing static poster if the texture fails.
    onError: () => { failed = true; lost() },
  })
  const sun = solar.group
  const world = loader.load('/earth-texture.webp', () => { if (!destroyed) globe.visible = true })
  const sunlight = new Vector3()
  const atmosphere = createAtmosphere()
  atmosphere.sky.visible = false
  earth.add(atmosphere.sky)
  const globe = new Mesh(geometry, new ShaderMaterial({
    vertexShader: sphereVertex, fragmentShader: earthFragment,
    uniforms: {
      ...atmosphere.uniforms,
      map: { value: world }, lightView: { value: sunlight }, reveal: { value: 0 },
    },
  }))
  globe.visible = false
  const disk = new Mesh(geometry, new MeshBasicMaterial({ color: 0x13325c }))
  earth.add(disk, globe)
  // Pull the placeholder slightly inside the textured sphere to avoid z-fighting.
  disk.scale.setScalar(.995)
  const earthHalo = corona(0x2f97ff, 0)
  earth.add(earthHalo)
  const fields = fieldLines(earth)
  const { orbit, relay, track, radius } = satelliteOrbit(earth)
  let aviation, space, engine
  const stars = starField(mobile)
  const deepStars = starField(mobile, true)
  deepStars.frustumCulled = false
  const disturbance = createDisturbance(mobile)
  const state = {
    orbitBlend: 0, eruptionProgress: 0, eruptionIntensity: 0, cmeProgress: 0, cmeOpacity: 0,
    particleProgress: 0, particleOpacity: 0, transitionProgress: 0,
    cameraPosition: camera.position, cameraTarget: new Vector3(), earthPosition: EARTH_POSITION.clone(),
  }
  controls.flightState.current = state
  const notes = Array.from(root.querySelectorAll('[data-disturbance-note]'))
  const spaceAnchor = new Vector3(13, 2.3, -2.7)
  scene.add(sun, earth, stars, deepStars, disturbance.root)

  let active = false, frame = 0, previous = 0, elapsed = 0, orbitTime = 0
  const opening = openingMotion()
  function onPointer(event) {
    if (active && controls.timeline.current < 1 && event.pointerType === 'mouse') {
      opening.point(event.clientX * 2 / width - 1, event.clientY * 2 / height - 1)
    }
  }
  const center = () => opening.point(0, 0)
  window.addEventListener('pointermove', onPointer, { passive: true })
  document.addEventListener('pointerleave', center)
  let width = 1, height = 1, pixels = 1
  let lastReplay, lastGlobe
  const resize = new ResizeObserver(() => {
    lastReplay = null
    width = Math.max(canvas.clientWidth, 1)
    height = Math.max(canvas.clientHeight, 1)
    pixels = Math.min(devicePixelRatio, mobile ? 1.2 : 1.65, Math.sqrt(2000000 / (width * height)))
    renderer.setPixelRatio(pixels)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    stars.material.uniforms.pixels.value = pixels
    deepStars.material.uniforms.pixels.value = pixels
  })
  resize.observe(canvas)

  function draw(ms) {
    if (!active) return
    frame = requestAnimationFrame(draw)
    if (!ready || document.hidden || ms - previous < (mobile ? 32 : 14)) return
    const dt = Math.min((ms - previous) / 1000, .06)
    const replay = controls.replay?.current
    if (replay) {
      const delta = replay.target - controls.timeline.current
      // A paused replay has a fixed shader clock. Avoid drawing identical frames.
      if (!delta && replay === lastReplay && lastGlobe === globe.visible) return
      lastReplay = replay
      lastGlobe = globe.visible
      controls.timeline.current += Math.abs(delta) < .001 ? delta : delta * (1 - Math.exp(-dt * 4))
    }
    elapsed = replay ? replay.clock : elapsed + dt
    previous = ms
    const timeline = clamp(controls.timeline.current || 0, 0, 10)
    canvas.dataset.flight = timeline.toFixed(2)
    const narrow = width < 740
    const pose = opening.step(dt, controls.opening.current.zoom)
    let weight = 0
    if (timeline < 3) {
      const phase = Math.floor(timeline)
      const pct = smooth(timeline % 1)
      const [distance, sx, sy, ss] = poses[phase].map((value, i) => mix(value, poses[phase + 1][i], pct))
      const compose = 1 - ramp(timeline, 2.35, 3)
      weight = phase === 0 ? 1 - pct : 0
      solar.settings.scale = ss * mix(1, narrow ? .87 : width > 1450 ? 1.09 : 1, compose)
      const eruptionFrame = ramp(timeline, .92, 1.28) * (1 - ramp(timeline, 2.52, 3))
      let z = distance * (narrow ? 1.24 : 1) + eruptionFrame * (narrow ? 2.95 : 1.12)
      if (weight > 0) {
        const entry = openingPose(width, height, camera.fov, solar.settings.scale, pose.zoom)
        z = mix(z, entry.distance, weight)
        camera.setViewOffset(width, height, weight * (entry.shiftX - pose.x * width * .012),
          weight * (entry.shiftY - pose.y * height * .014), width, height)
      }
      camera.position.set(0, 0, z)
      state.cameraTarget.set(narrow ? .52 * eruptionFrame : .15 * eruptionFrame, 0, 0)
      sun.position.set(sx * (1 - (narrow ? .72 * compose : 0)) * (1 - weight),
        (sy + (narrow ? (.72 + .39 * eruptionFrame) * compose : -.11 * eruptionFrame)) * (1 - weight), 0)
    } else {
      solar.settings.scale = SUN_SCALE
      sun.position.copy(SUN_POSITION)
      transitCamera(timeline, narrow, camera.position, state.cameraTarget)
      const arrival = ramp(timeline, 5, 6)
      camera.position.x += .33 * arrival * (narrow ? .37 : 1)
      camera.position.z += .55 * arrival
      state.cameraTarget.x += .33 * arrival * (narrow ? .37 : 1)
    }
    earth.position.copy(EARTH_POSITION)
    earth.scale.setScalar(EARTH_SCALE * (narrow ? .83 : 1) * mix(1, .916, ramp(timeline, 5, 6)))
    if (timeline > 4.1 && !aviation) {
      aviation = createAviation(earth, relay, atmosphere, controls.aviationStory || root.querySelector('#aviation'), mobile)
    }
    const orbitOpacity = aviation?.frame(timeline, state, camera, width, height, elapsed) ?? 1
    if (timeline > 6.58 && !space) {
      space = createDeepSpace(earth,root.querySelector('#deep-space'),mobile)
    }
    space?.update(timeline,state,camera,atmosphere,width,height,elapsed,pixels)
    sampleDisturbance(timeline, state)
    sun.visible = timeline < 5.35
    solar.settings.flareIntensity = (.9 + state.eruptionIntensity * .7) * mix(1, smooth(elapsed / .86), weight)
    if (timeline > 7.6 && !engine) {
      engine = createEngineScene(scene,root.querySelector('#prediction-engine'),mobile)
    }
    engine?.update(timeline,state,camera,solar,width,height,elapsed,pixels,controls.engineRef.current,controls.shapRef.current)
    if (!weight && !state.orbitBlend && camera.view?.enabled) camera.clearViewOffset()
    camera.lookAt(state.cameraTarget)
    camera.updateMatrixWorld()
    sunlight.copy(SUN_POSITION).sub(EARTH_POSITION)
    sunlight.y += 16 * state.orbitBlend
    sunlight.transformDirection(camera.matrixWorldInverse)
    const reveal = ramp(timeline, 3.2, 3.82)
    earth.visible = reveal > 0 && timeline < 8
    globe.material.uniforms.reveal.value = reveal
    earthHalo.material.uniforms.reveal.value = reveal * (1 - state.orbitBlend)
    disk.material.color.setRGB(.006 * reveal, .032 * reveal, .107 * reveal)
    earthHalo.quaternion.copy(camera.quaternion)
    solar.settings.rotation = elapsed * .026 + timeline * .12 + weight * pose.x * .047
    if (replay) solar.settings.flareIntensity = replay.activity == null ? 0 : .2 + replay.activity * 1.8
    solar.update(dt, pixels, replay?.clock)
    disturbance.update(sun, state, pixels, elapsed)
    orbitTime = replay ? replay.clock : orbitTime + dt * orbitOpacity
    globe.rotation.y = orbitTime * .11 + Math.min(timeline, 6) * .38 + controls.rotation.current
    stars.material.uniforms.seconds.value = elapsed
    stars.material.uniforms.opening.value = weight
    stars.position.x = -.55 * pose.x * weight
    stars.position.y = .33 * pose.y * weight
    deepStars.visible = timeline > 3
    deepStars.material.uniforms.seconds.value = elapsed
    deepStars.material.uniforms.opening.value = .36
    deepStars.material.uniforms.opacity.value = .74 * ramp(timeline, 3, 3.62)
    orbit.visible = timeline > 4.5 && orbitOpacity > 0
    track.material.opacity = .38 * orbitOpacity
    relay.scale.setScalar(orbitOpacity)
    const bearing = orbitTime * .44 + timeline * 1.2
    relay.position.set(Math.cos(bearing) * radius, Math.sin(bearing) * radius, 0)
    relay.rotation.z = bearing
    fields.visible = timeline > 4.25 && orbitOpacity > 0
    fields.children.forEach(line => { line.material.opacity = smooth((timeline - 4.25) * 1.8) * .44 * orbitOpacity })
    stars.rotation.z = Math.min(timeline, 3) * .023
    renderer.render(scene, camera)
    if (state.orbitBlend > 0) aviation.annotate(state.aviationProgress, camera, width, height)
    if (timeline > 6.9) space.annotate(camera,width,height)
    canvas.style.opacity = '1'
    if (!rendering) { rendering = true; controls.setRendering(true) }
    positionMarkers(root.querySelector('[data-region-markers]'), sun, camera, timeline >= 2.12 && timeline < 3.05 && !narrow)
    positionMarkers(root.querySelector('[data-earth-markers]'), earth, camera, timeline >= 4.65 && timeline < 5.55 && !narrow)
    positionNote(notes[0], disturbance.flareAnchor, camera, timeline > 1.18 && timeline < 1.54)
    positionNote(notes[1], disturbance.prominenceAnchor, camera, timeline >= 1.54 && timeline < 2.04)
    positionNote(notes[2], disturbance.cloudAnchor, camera, timeline > 2.21 && timeline < 3.45)
    positionNote(notes[3], disturbance.particleAnchor, camera, timeline >= 3.45 && timeline < 3.71)
    positionNote(notes[4], spaceAnchor, camera, timeline > 3.70 && timeline < 4.16)
  }
  const observer = new IntersectionObserver(([entry]) => {
    active = !failed && entry.isIntersecting
    cancelAnimationFrame(frame)
    if (active) frame = requestAnimationFrame(draw)
  })
  observer.observe(canvas)
  const lost = () => {
    failed = true
    active = false
    cancelAnimationFrame(frame)
    canvas.style.opacity = '0'
    delete canvas.dataset.flight
    rendering = false
    controls.setRendering(false)
    root.querySelectorAll('[data-world-marker]').forEach(element => { element.style.visibility = 'hidden' })
    notes.forEach(element => { element.hidden = true })
    aviation?.resetLabels()
    space?.resetLabels()
    engine?.resetLabels()
  }
  canvas.addEventListener('webglcontextlost', lost)
  return () => {
    window.removeEventListener('pointermove', onPointer)
    document.removeEventListener('pointerleave', center)
    destroyed = true
    controls.flightState.current = null
    lost()
    resize.disconnect()
    observer.disconnect()
    canvas.removeEventListener('webglcontextlost', lost)
    aviation?.dispose()
    space?.dispose()
    engine?.dispose()
    atmosphere.uniforms.weather.value.dispose()
    solar.dispose()
    const resources = new Set([world])
    scene.traverse(object => {
      if (object.geometry) resources.add(object.geometry)
      if (object.material) resources.add(object.material)
    })
    resources.forEach(resource => resource.dispose())
    renderer.dispose()
  }
}
