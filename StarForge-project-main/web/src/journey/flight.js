import { openingMotion, openingPose } from './opening.js'
import { createSun } from './sun.js'
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, Group, Line, LineBasicMaterial, Mesh,
  MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Points, Scene,
  ShaderMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
} from 'three'

const clamp = (v, low = 0, high = 1) => Math.max(low, Math.min(high, v))
const smooth = t => { const x = clamp(t); return x * x * (3 - 2 * x) }
const mix = (a, b, x) => a + (b - a) * x

// Each tuple defines camera distance, Sun x/y and scale, then Earth x/y and scale.
const poses = [
  [6.8, 1.16, -.1, 1.75, 2.9, .1, .03],
  [4.7, .75, -.25, 1.77, 3.1, .45, .03],
  [3.65, .8, -.78, 1.6, 2.8, .4, .05],
  [6.45, .87, .02, 1.44, 2.6, .4, .12],
  [10.5, -3.8, .65, .45, 2.3, .18, .93],
  [5.55, -9, .9, .28, .94, -.06, 1.42],
  [6.1, -10, .9, .24, .61, .05, 1.30],
]

const sphereVertex = `
  varying vec2 coords;
  varying vec3 normalView;
  void main() {
    coords = uv;
    normalView = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`
const earthFragment = `
  uniform sampler2D map;
  varying vec2 coords;
  varying vec3 normalView;
  void main() {
    vec3 n = normalize(normalView);
    float light = smoothstep(-.30, .85, dot(n, normalize(vec3(-.65, .4, .74))));
    vec3 color = texture2D(map, coords).rgb;
    float rim = pow(1. - max(0., n.z), 4.);
    color = color * (.14 + .94 * light) + vec3(.04, .22, .55) * rim * (.5 + light * .5);
    gl_FragColor = vec4(color, 1.);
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
  uniform float time;
  uniform float solar;
  varying vec2 point;
  void main() {
    float r = length(point);
    if (r < .58 || r > 1.) discard;
    float altitude = r - .59;
    float theta = atan(point.y, point.x);
    float rays = .65 + .16 * sin(theta * 17. + time * .06) + .14 * cos(theta * 41. - time * .09);
    float decay = mix(55., 15., solar);
    float haze = exp(-decay * max(0., altitude)) * smoothstep(.58, .60, r);
    haze *= mix(1., rays, solar) * (1. - smoothstep(.87, 1., r));
    gl_FragColor = vec4(tint, haze * mix(.84, .60, solar));
  }
`
const flowVertex = `
  attribute float seed;
  uniform float time;
  uniform float phase;
  uniform float pixels;
  varying float fade;
  void main() {
    float f = fract(seed + time * .14 + phase * .67);
    vec3 p = position;
    p.x += f * 8.4;
    p.y += sin(f * 5. + seed * 10.) * (.2 + seed * .3);
    fade = sin(f * 3.14159);
    vec4 eye = modelViewMatrix * vec4(p, 1.);
    gl_Position = projectionMatrix * eye;
    gl_PointSize = max(1., 45. * pixels / -eye.z * (.14 + .21 * seed));
  }
`
const flowFragment = `
  uniform float intensity;
  varying float fade;
  void main() {
    float dist = length(gl_PointCoord - .5);
    gl_FragColor = vec4(1., .48, .20, (1. - smoothstep(.06, .5, dist)) * fade * intensity);
  }
`

function starField(mobile) {
  const count = mobile ? 2100 : 4600
  const coords = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  let seed = 89
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296)
  for (let i = 0; i < count; i++) {
    const z = 6 + random() * 47
    coords[i * 3] = (random() - .5) * z * 3.45
    coords[i * 3 + 1] = (random() - .5) * z * 1.89
    coords[i * 3 + 2] = -z
    seeds[i] = random()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(coords, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1))
  // A single point batch includes the sparse, nearer motes in the opening.
  return new Points(geometry, new ShaderMaterial({
    uniforms: { seconds: { value: 0 }, pixels: { value: 1 }, opening: { value: 1 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      attribute float seed;
      uniform float seconds, pixels, opening;
      varying float luminosity, dust;
      void main() {
        dust = step(.966,seed) * opening;
        vec3 p = position;
        p.xy += dust * vec2(sin(seed*820.+seconds*.11), cos(seed*490.+seconds*.09)) * .72;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
        gl_PointSize = pixels * (1.1 + 1.6*seed*seed + dust*2.3);
        luminosity = .24 + .55*seed*seed + .075*sin(165.*seed + seconds*.45);
      }`,
    fragmentShader: `
      varying float luminosity, dust;
      void main() {
        float r = length(gl_PointCoord - .5);
        vec3 hue = mix(vec3(.72,.79,1.), vec3(1.,.52,.2), dust);
        gl_FragColor = vec4(hue, luminosity*(1.-smoothstep(0.,.5,r))*(1.-dust*.48));
      }`,
  }))
}

function corona(color, solar) {
  return new Mesh(new PlaneGeometry(3.43, 3.43), new ShaderMaterial({
    vertexShader: coronaVertex, fragmentShader: coronaFragment,
    uniforms: { time: { value: 0 }, tint: { value: new Color(color) }, solar: { value: solar } },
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
  orbit.add(curve(100, t => {
    const angle = t * Math.PI * 2
    return new Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, 0)
  }, 0x74c6fa, .38))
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
  return { orbit, relay, radius }
}

function particleStream(mobile) {
  const count = mobile ? 100 : 230
  const coords = new Float32Array(count * 3)
  const seeds = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    seeds[i] = (i * .618033989) % 1
    coords[i * 3] = -4.5 + (i % 7) * .11
    coords[i * 3 + 1] = Math.sin(i * 9.1) * (i % 13) * .065
    coords[i * 3 + 2] = Math.cos(i * 3.7) * (i % 11) * .11
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(coords, 3))
  geometry.setAttribute('seed', new BufferAttribute(seeds, 1))
  const points = new Points(geometry, new ShaderMaterial({
    vertexShader: flowVertex, fragmentShader: flowFragment,
    uniforms: { time: { value: 0 }, phase: { value: 0 }, intensity: { value: 0 }, pixels: { value: 1 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
  }))
  points.frustumCulled = false
  return points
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

export function mountFlight(canvas, root, controls) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' })
  if (!gl) return null
  const renderer = new WebGLRenderer({ canvas, context: gl })
  renderer.setClearColor(0x050508, 1)
  renderer.outputColorSpace = SRGBColorSpace
  const scene = new Scene()
  const camera = new PerspectiveCamera(44, 1, .05, 120)
  const mobile = matchMedia('(pointer: coarse)').matches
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
  const globe = new Mesh(geometry, new ShaderMaterial({
    vertexShader: sphereVertex, fragmentShader: earthFragment, uniforms: { map: { value: world } },
  }))
  globe.visible = false
  const disk = new Mesh(geometry, new MeshBasicMaterial({ color: 0x13325c }))
  earth.add(disk, globe)
  // Pull the placeholder slightly inside the textured sphere to avoid z-fighting.
  disk.scale.setScalar(.995)
  const earthHalo = corona(0x2f97ff, 0)
  earth.add(earthHalo)
  const fields = fieldLines(earth)
  const { orbit, relay, radius } = satelliteOrbit(earth)
  const stars = starField(mobile)
  const flow = particleStream(mobile)
  scene.add(sun, earth, stars, flow)

  let active = false, frame = 0, previous = 0, elapsed = 0
  const opening = openingMotion()
  function onPointer(event) {
    if (active && controls.timeline.current < 1 && event.pointerType === 'mouse') {
      opening.point(event.clientX * 2 / width - 1, event.clientY * 2 / height - 1)
    }
  }
  const center = () => opening.point(0, 0)
  window.addEventListener('pointermove', onPointer, { passive: true })
  document.addEventListener('pointerleave', center)
  let width = 1, height = 1
  const resize = new ResizeObserver(() => {
    width = Math.max(canvas.clientWidth, 1)
    height = Math.max(canvas.clientHeight, 1)
    const pixels = Math.min(devicePixelRatio, mobile ? 1.2 : 1.65, Math.sqrt(2000000 / (width * height)))
    renderer.setPixelRatio(pixels)
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    camera.updateProjectionMatrix()
    stars.material.uniforms.pixels.value = pixels
    flow.material.uniforms.pixels.value = pixels
  })
  resize.observe(canvas)

  function draw(ms) {
    if (!active) return
    frame = requestAnimationFrame(draw)
    if (!ready || document.hidden || ms - previous < (mobile ? 32 : 14)) return
    const dt = Math.min((ms - previous) / 1000, .06)
    elapsed += dt
    previous = ms
    const timeline = clamp(controls.timeline.current || 0, 0, 5.99)
    canvas.dataset.flight = timeline.toFixed(2)
    const phase = Math.floor(timeline)
    const pct = smooth(timeline % 1)
    const a = poses[phase], b = poses[phase + 1]
    const [distance, sx, sy, ss, ex, ey, es] = a.map((value, i) => mix(value, b[i], pct))
    const narrow = width < 740
    const weight = phase === 0 ? 1 - pct : 0
    const pose = opening.step(dt, controls.opening.current.zoom)
    solar.settings.scale = ss * (narrow ? .87 : width > 1450 ? 1.09 : 1)
    let z = distance * (narrow ? 1.24 : 1)
    if (weight > 0) {
      const entry = openingPose(width, height, camera.fov, solar.settings.scale, pose.zoom)
      z = mix(z, entry.distance, weight)
      camera.setViewOffset(width, height, weight * (entry.shiftX - pose.x * width * .012),
        weight * (entry.shiftY - pose.y * height * .014), width, height)
    } else if (camera.view?.enabled) camera.clearViewOffset()
    camera.position.set(0, 0, z)
    camera.lookAt(0, 0, 0)
    sun.position.set(sx * (narrow ? .28 : 1) * (1 - weight), (sy + (narrow ? .72 : 0)) * (1 - weight), 0)
    stars.material.uniforms.seconds.value = elapsed
    stars.material.uniforms.opening.value = weight
    stars.position.x = -.55 * pose.x * weight
    stars.position.y = .33 * pose.y * weight
    earth.position.set(ex * (narrow ? .37 : 1), ey + (narrow ? .67 : 0), 0)
    earth.scale.setScalar(es * (narrow ? .83 : 1))
    earth.visible = timeline > 3.2
    sun.visible = timeline < 5.3
    const flare = smooth((timeline - 1.08) * 4.2) * (1 - smooth((timeline - 2.02) * 2.9))
    solar.settings.rotation = elapsed * .026 + timeline * .12 + weight * pose.x * .047
    solar.settings.flareIntensity = (.9 + flare * .9) * mix(1, smooth(elapsed / .86), weight)
    solar.update(dt, flow.material.uniforms.pixels.value)
    globe.rotation.y = elapsed * .11 + timeline * .38 + controls.rotation.current
    flow.material.uniforms.time.value = elapsed
    flow.material.uniforms.phase.value = timeline
    flow.material.uniforms.intensity.value = .85 * flare + smooth((timeline - 3.05) * 2.1) * (1 - smooth((timeline - 4.83) * 2.4))
    flow.position.x = timeline < 3 ? 2.2 : 0
    orbit.visible = timeline > 4.5
    const bearing = elapsed * .44 + timeline * 1.2
    relay.position.set(Math.cos(bearing) * radius, Math.sin(bearing) * radius, 0)
    relay.rotation.z = bearing
    fields.visible = timeline > 4.25
    fields.children.forEach(line => { line.material.opacity = smooth((timeline - 4.25) * 1.8) * .44 })
    stars.rotation.z = timeline * .023
    renderer.render(scene, camera)
    canvas.style.opacity = '1'
    if (!rendering) { rendering = true; controls.setRendering(true) }
    positionMarkers(root.querySelector('[data-region-markers]'), sun, camera, timeline >= 2.12 && timeline < 3.05 && !narrow)
    positionMarkers(root.querySelector('[data-earth-markers]'), earth, camera, timeline >= 4.65 && timeline < 5.94 && !narrow)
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
  }
  canvas.addEventListener('webglcontextlost', lost)
  return () => {
    window.removeEventListener('pointermove', onPointer)
    document.removeEventListener('pointerleave', center)
    destroyed = true
    lost()
    resize.disconnect()
    observer.disconnect()
    canvas.removeEventListener('webglcontextlost', lost)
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
