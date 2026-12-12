import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group,
  LineSegments, Mesh, PlaneGeometry, Points, ShaderMaterial, Vector3,
} from 'three'

const TAU = Math.PI * 2
const sourceNormal = new Vector3(.34, .74, .58).normalize()
const flightAxis = new Vector3(.91, .26, .32).normalize()
const xAxis = new Vector3(1, 0, 0)
const basisAcross = new Vector3().crossVectors(new Vector3(0, 1, 0), sourceNormal).normalize()
const basisUp = new Vector3().crossVectors(sourceNormal, basisAcross)
const glow = { transparent: true, depthWrite: false, blending: AdditiveBlending }

function geometry(attributes, index) {
  const result = new BufferGeometry()
  for (const [key, [values, size]] of Object.entries(attributes)) {
    result.setAttribute(key, new BufferAttribute(new Float32Array(values), size))
  }
  if (index) result.setIndex(index)
  return result
}

function layer(Type, buffer, vertexShader, fragmentShader, uniforms) {
  const material = new ShaderMaterial({
    ...glow, uniforms, vertexShader, fragmentShader, side: DoubleSide, forceSinglePass: true,
  })
  const object = new Type(buffer, material)
  object.frustumCulled = false
  return object
}

const loopPath = `
  uniform float progress;
  vec3 loopPoint(float s, vec2 style) {
    float a = (s - .5) * style.x * .86;
    float arc = sin(3.141593 * s);
    float root = sin(style.y * 67.) * .20;
    vec3 surface = normalize(vec3(a + root, style.y * .34 + a * .35, 1.));
    float lift = arc * (.10 + style.x * (.24 + .59 * progress));
    surface *= 1.001 + lift;
    surface.xy += vec2(.15, .20) * arc * progress * style.x;
    surface.y += .035 * arc * sin(s * 13. + style.y * 32.);
    return surface;
  }
`

function prominence(mobile, uniforms) {
  const positions = [], styles = [], indices = []
  const segments = mobile ? 38 : 60
  const sides = 4
  for (let i = 0; i < (mobile ? 13 : 23); i++) {
    const base = positions.length / 3
    const scale = .33 + .82 * ((i * .618034) % 1)
    const seed = ((i * .381966 + .22) % 1) - .5
    for (let j = 0; j <= segments; j++) {
      for (let k = 0; k <= sides; k++) {
        positions.push(j / segments, k / sides * TAU, 0)
        styles.push(scale, seed)
        if (!j || !k) continue
        const v = base + j * (sides + 1) + k
        indices.push(v - sides - 2, v - 1, v, v - sides - 2, v, v - sides - 1)
      }
    }
  }
  return layer(Mesh, geometry({ position: [positions, 3], style: [styles, 2] }, indices), `
    attribute vec2 style;
    varying vec3 ribbon;
    ${loopPath}
    void main() {
      float s = position.x;
      vec3 p = loopPoint(s, style);
      vec3 tangent = normalize(loopPoint(s + .001, style) - p);
      vec3 side = normalize(cross(tangent, vec3(0.,1.,0.)));
      float width = (.003 + style.x * .006) * (.2 + .8 * sin(s*3.141593));
      p += width * (cos(position.y) * side + sin(position.y) * cross(tangent, side));
      ribbon = vec3(s, style.y, style.x);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
    }`, `
    uniform float intensity, progress, seconds;
    varying vec3 ribbon;
    void main() {
      float pulse = .5 + .5*sin(ribbon.x*29. - progress * 41. + ribbon.y*22. + seconds*.54);
      float strands = .52 + .48*sin(ribbon.x*107. + progress*19. + ribbon.y*60.);
      vec3 tint = mix(vec3(1.,.14,.027),vec3(1.,.70,.40),pulse * pulse);
      gl_FragColor = vec4(tint, intensity * (.20 + .40*pulse) * (.67 + .33*strands));
    }`, uniforms)
}

function flarePatch(uniforms) {
  const patch = layer(Mesh, new PlaneGeometry(.8, .59), `
    varying vec2 patchUv;
    void main() {
      patchUv = uv * 2. - 1.;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
    }`, `
    uniform float progress, intensity;
    varying vec2 patchUv;
    void main() {
      vec2 p = patchUv;
      p.y += .31*sin(p.x * 5.);
      float r = length(p * vec2(1.05,1.9));
      float veins = .65 + .35*sin(p.x*47. + p.y*32. + progress*14.);
      float core = exp(-r*r*15.) * veins;
      float scatter = exp(-r*r*4.8) * .73;
      float envelope = (1.-smoothstep(.68,1.,length(patchUv)));
      gl_FragColor = vec4(mix(vec3(1.,.24,.04),vec3(1.,.96,.8),core),
        envelope * intensity * (scatter + .68*core));
    }`, uniforms)
  patch.position.z = 1.009
  return patch
}

const pointVertex = `
  vec4 eye = modelViewMatrix * vec4(p,1.);
  gl_Position = projectionMatrix * eye;
  gl_PointSize = clamp(pixels * pointSize / max(1.,-eye.z), 1., 7.);
`
function loopSparks(count, uniforms) {
  const seeds = []
  for (let i = 0; i < count; i++) {
    seeds.push((i * .618034) % 1, .33 + .82 * ((i * .754878) % 1), ((i * .381966) % 1) - .5)
  }
  return layer(Points, geometry({ position: [seeds, 3] }), `
    ${loopPath}
    uniform float pixels;
    varying float brightness;
    void main() {
      float s = fract(position.x + progress * (1.3 + position.y));
      vec3 p = loopPoint(s, position.yz);
      brightness = sin(s*3.141593);
      float pointSize = 11. + position.y * 5.;
      ${pointVertex}
    }`, `
    uniform float intensity;
    varying float brightness;
    void main() {
      float glow = 1.-smoothstep(.06,.5,length(gl_PointCoord-.5));
      gl_FragColor = vec4(1.,.55,.22,glow * brightness * intensity);
    }`, uniforms)
}

// The hollow fronts and entrained particles share this surface in local CME coordinates.
const frontShape = `
  vec3 front(float a, float t, float shell) {
    float arch = sin(t * 1.92);
    float ripple = 1. + .11*sin(3.*a + t*5. + shell) + .07*sin(a*9. - t*7.);
    float depth = 1.13 * cos(t*1.93) + .18*sin(a*3. + t*4.)*arch - shell*.29;
    return vec3(depth, cos(a)*arch*ripple*(1.09-shell*.10),
      sin(a)*arch*ripple*(.76-shell*.06) + .19*t*t);
  }
`

function cmeFronts(mobile, uniforms) {
  const positions = [], indices = []
  const around = mobile ? 36 : 64, radial = mobile ? 14 : 26
  for (let shell = 0; shell < (mobile ? 2 : 3); shell++) {
    const base = positions.length / 3
    for (let j = 0; j <= radial; j++) {
      for (let i = 0; i <= around; i++) {
        positions.push(i / around * TAU, .008 + .992*j / radial, shell)
        if (!i || !j) continue
        const v = base + j * (around + 1) + i
        indices.push(v - around - 2, v - 1, v, v - around - 2, v, v - around - 1)
      }
    }
  }
  return layer(Mesh, geometry({ position: [positions, 3] }, indices), `
    ${frontShape}
    varying vec4 shape;
    varying vec3 local, viewNormal, viewRay;
    uniform float progress;
    vec3 billow(float a, float t, float shell) {
      vec3 p = front(a,t,shell);
      p.y += sin(a*4. + t*7. - progress*10.)*.07*t;
      return p;
    }
    void main() {
      local = billow(position.x,position.y,position.z);
      vec3 da = billow(position.x+.012,position.y,position.z) - local;
      vec3 dt = billow(position.x,position.y+.012,position.z) - local;
      viewNormal = normalize(normalMatrix * cross(da,dt));
      vec4 eye = modelViewMatrix*vec4(local,1.);
      viewRay = -eye.xyz;
      shape = vec4(cos(position.x),sin(position.x),position.yz);
      gl_Position = projectionMatrix*eye;
    }`, `
    uniform float intensity, progress, seconds;
    varying vec4 shape;
    varying vec3 local, viewNormal, viewRay;
    void main() {
      float rim = pow(1.-abs(dot(normalize(viewNormal),normalize(viewRay))),2.1);
      float swirl = sin(local.y*14. + local.x*6. + progress*8. + seconds*.18) *
        cos(local.z*17. - local.x*8. + progress*5.);
      float threads = sin(shape.z*77. + shape.x*12. + swirl*2.7 + shape.w*4. + progress*6.);
      float cells = sin(dot(local,vec3(17.,21.,9.)) + swirl*3.) * cos(local.z*31. - local.y*12.);
      float body = smoothstep(-.52,.86,swirl*.60 + cells*.4);
      float edge = (1.-smoothstep(.64,1.,shape.z))*smoothstep(.012,.19,shape.z);
      float density = (.13 + body*.58 + .27*smoothstep(.12,1.,threads)) * edge;
      float thin = mix(1.,.72,progress);
      vec3 tint = mix(vec3(.94,.16,.045), vec3(1.,.74,.43), .28*body + .55*rim);
      gl_FragColor = vec4(tint,intensity * density * (.23 + .91*rim) * thin / (1. + shape.w*.43));
    }`, uniforms)
}

function cmeDust(count, uniforms) {
  const seeds = []
  for (let i = 0; i < count; i++) {
    seeds.push((i * .618034) % 1, (i * .754878) % 1, (i * .569840) % 1)
  }
  return layer(Points, geometry({ position: [seeds, 3] }), `
    ${frontShape}
    uniform float progress, pixels;
    varying float brightness;
    void main() {
      float t = fract(position.y + progress*.28);
      vec3 p = front(position.x*6.283185 + progress*1.8,t,position.z*2.);
      p += .14 * vec3(sin(position.x*78.),sin(progress*8.+position.z*24.),cos(position.y*91.));
      float pointSize = 21. + position.z*34.;
      brightness = sin(t*3.141593) * (.22 + .78 * position.z);
      ${pointVertex}
    }`, `
    uniform float intensity;
    varying float brightness;
    void main() {
      float r = length(gl_PointCoord-.5);
      gl_FragColor = vec4(1.,.45,.17,(1.-smoothstep(.02,.5,r))*brightness*intensity*.83);
    }`, uniforms)
}

// Analytic lanes let every particle retrace its position when the scroll direction changes.
export function energeticStreams(mobile, uniforms) {
  const segments = []
  for (let i = 0; i < (mobile ? 115 : 270); i++) {
    const seed = (i * .618034) % 1
    const lane = ((i % 11) - 5) / 5
    segments.push(seed,lane,0, seed,lane,1)
  }
  return layer(LineSegments, geometry({ position: [segments, 3] }), `
    uniform float progress;
    varying float trail, brightness;
    void main() {
      float seed = position.x;
      float lane = position.y;
      float speed = .83 + .65*fract(seed*11.17);
      float f = (progress - seed*.66) * speed;
      float d = max(0., f - position.z * (.004 + .016 * seed)) * 34.;
      vec3 p = vec3(d, d*(.09+lane*.15) + sin(d*.24+lane+seed*8.)*d*.028,
        d*(lane*.145 - .13) + sin(d*.19+lane*2.+seed*5.)*d*.046);
      p.y += sin(seed*121.)*.16;
      p.z += cos(seed*75.)*.23;
      trail = 1.-position.z;
      brightness = smoothstep(0.,.04,f)*(1.-smoothstep(.84,1.04,f))*(.42+.58*seed);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
    }`, `
    uniform float intensity;
    varying float trail, brightness;
    void main() {
      gl_FragColor = vec4(.40+.45*trail,.76+.20*trail,1.,trail*brightness*intensity);
    }`, uniforms)
}

export function createDisturbance(mobile) {
  const root = new Group()
  const eruption = new Group(), cloud = new Group()
  eruption.quaternion.setFromRotationMatrix(eruption.matrix.makeBasis(basisAcross, basisUp, sourceNormal))
  const uniformSet = () => ({ progress: { value: 0 }, intensity: { value: 0 }, pixels: { value: 1 }, seconds: { value: 0 } })
  const solar = uniformSet(), cme = uniformSet(), particles = uniformSet()
  eruption.add(flarePatch(solar), prominence(mobile, solar), loopSparks(mobile ? 90 : 210, solar))
  cloud.add(cmeFronts(mobile, cme), cmeDust(mobile ? 360 : 920, cme))
  const streams = energeticStreams(mobile, particles)
  cloud.quaternion.setFromUnitVectors(xAxis, flightAxis)
  root.add(eruption, cloud, streams)
  const flareAnchor = new Vector3(), prominenceAnchor = new Vector3(), cloudAnchor = new Vector3(), particleAnchor = new Vector3()

  return {
    root, flareAnchor, prominenceAnchor, cloudAnchor, particleAnchor,
    update(sun, state, pixels, seconds) {
      const scale = sun.scale.x
      eruption.position.copy(sun.position)
      eruption.scale.setScalar(scale)
      flareAnchor.copy(sourceNormal).multiplyScalar(scale * 1.02).add(sun.position)
      prominenceAnchor.set(.04, .22, 1.44).applyQuaternion(eruption.quaternion).multiplyScalar(scale).add(sun.position)
      const spread = state.cmeProgress
      cloud.position.copy(flareAnchor)
      cloud.position.x += .07 + 17.5 * spread ** 3.35
      cloud.position.y += .18 + 2.49 * spread ** 1.35
      cloud.position.z += .07 + 2.0 * spread - 5.1 * spread ** 2.4
      cloud.scale.set(.26 + 2.15*spread, .33 + 2.11*spread, .32 + 2.34*spread)
      cloudAnchor.set(.12,.51,0).multiply(cloud.scale).applyQuaternion(cloud.quaternion).add(cloud.position)
      streams.position.copy(flareAnchor)
      particleAnchor.set(1.4 + state.particleProgress*13, .12 + state.particleProgress*.67, -1.8).add(flareAnchor)

      eruption.visible = state.eruptionIntensity > .002
      cloud.visible = state.cmeOpacity > .002
      streams.visible = state.particleOpacity > .002
      solar.progress.value = state.eruptionProgress
      solar.intensity.value = state.eruptionIntensity
      solar.pixels.value = pixels
      solar.seconds.value = seconds
      cme.progress.value = spread
      cme.intensity.value = state.cmeOpacity
      cme.pixels.value = pixels
      cme.seconds.value = seconds
      particles.progress.value = state.particleProgress
      particles.intensity.value = state.particleOpacity * .77
    },
  }
}
