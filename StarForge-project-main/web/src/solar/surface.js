// Art-directed solar illustration. No observed data or forecast values enter these shaders.
export const limit = (x, min, max) => Math.max(min, Math.min(max, x))
export const ZOOM_MIN = .8
export const ZOOM_MAX = 1.35
export const MAX_PITCH = 1.14
export const FRAME_RADIUS = 1.92

export function cameraStep(view, target, dt, instant = false) {
  const fraction = instant ? 1 : 1 - Math.exp(-14 * limit(dt, 0, .1))
  const approach = (a, b) => Math.abs(a - b) < .0001 ? b : a + (b - a) * fraction
  view.yaw = approach(view.yaw, target.yaw)
  view.pitch = approach(view.pitch, limit(target.pitch, -MAX_PITCH, MAX_PITCH))
  view.zoom = approach(view.zoom, limit(target.zoom, ZOOM_MIN, ZOOM_MAX))
}

export function orbitPosition({ yaw, pitch }, radius = 4) {
  const horizontal = radius * Math.cos(pitch)
  return [horizontal * Math.sin(yaw), radius * Math.sin(pitch), horizontal * Math.cos(yaw)]
}

export function drawingSize(width, coarse) {
  return Math.max(1, Math.min(coarse ? 900 : 1440, Math.ceil(width)))
}

export const surfaceVertex = `
  varying vec2 tex;
  varying vec3 eye, normalEye, sphere;
  void main() {
    tex = uv;
    sphere = position;
    vec4 p = modelViewMatrix * vec4(position, 1.);
    normalEye = normalMatrix * normal;
    eye = projectionMatrix[3][3] == 1. ? vec3(0.,0.,1.) : -p.xyz;
    gl_Position = projectionMatrix * p;
  }
`

export const surfaceFragment = `
  uniform sampler2D plasma;
  uniform float seconds;
  varying vec2 tex;
  varying vec3 eye, normalEye, sphere;
  void main() {
    vec3 view = normalize(eye);
    float mu = clamp(dot(normalize(normalEye), view), 0., 1.);
    float t = seconds * .18;
    // Domain warp the spherical noise at convection and granulation scales.
    float a = texture2D(plasma, tex).r;
    vec3 point = normalize(sphere);
    float b = texture2D(plasma, vec2(tex.x * 2. + .31,.5 + .37*point.y)).r;
    vec2 drift = vec2(sin(t + 7. * b + 2. * a), cos(t * .83 + 7. * a - 3. * b));
    vec2 uv = tex + drift * vec2(.00092, .00184);
    float network = texture2D(plasma, uv).r;
    // Two oblique detail scales hide the poles of the repeating noise map.
    vec2 q = vec2(point.x + point.z*.65, point.y - point.z*.43);
    vec2 fine = vec2(point.y + point.z*.54, point.x - point.z*.76);
    float cells = texture2D(plasma, q * vec2(.58,1.16) + drift*.003 + .33).r;
    float grain = texture2D(plasma, fine * vec2(1.41,2.82) + drift*.002 + .61).r;
    float w = smoothstep(.74,.98,abs(point.y));
    cells = mix(cells,network,w*.42);
    float heat = .39 + 1.34 * (network - .39) + .56 * (cells - .4) + .72 * (grain - .4);
    float bright = smoothstep(.5, .9, a + .32 * (b - .4));
    float lanes = 1. - smoothstep(.1, .29, cells * .7 + .3 * grain);
    heat += .19 * bright - lanes * .11;
    // A dark red interior to the lanes, amber convection cells and small hot cores.
    vec3 base = mix(vec3(.23,.028,.004), vec3(.95,.31,.032), smoothstep(-.15,.41,heat));
    base = mix(base,vec3(1.,.77,.21),smoothstep(.32,.87,heat));
    base = mix(base,vec3(1.,.97,.74),smoothstep(.77,1.25,heat));
    float edge = pow(1. - mu, 5.);
    base *= .67 + .33 * sqrt(mu);
    base += vec3(.64,.23,.035) * edge * (.72 + network);
    gl_FragColor = vec4(base,1.);
  }
`

export const haloVertex = `
  varying vec3 ray, center;
  varying float radius, ortho;
  void main() {
    ortho = projectionMatrix[3][3];
    center = modelViewMatrix[3].xyz;
    radius = length(modelViewMatrix[0].xyz);
    vec4 p = modelViewMatrix * vec4(position * 1.65, 1.);
    ray = p.xyz;
    gl_Position = projectionMatrix * p;
  }
`

// Use the actual distance from a view ray to the Sun's center. This keeps the
// corona glued to the limb when the perspective camera moves off-axis.
export const haloFragment = `
  uniform sampler2D plasma;
  uniform float seconds, activity;
  varying vec3 ray, center;
  varying float radius, ortho;
  void main() {
    vec3 dir = ortho == 1. ? vec3(0.,0.,-1.) : normalize(ray);
    vec3 radial = ortho == 1. ? vec3(ray.xy - center.xy, 0.) : dir * dot(center,dir) - center;
    float h = max(0., length(radial) / radius - 1.);
    float angle = atan(radial.y,radial.x) * .15915494;
    float t = seconds * .033;
    float band = texture2D(plasma, vec2(angle, .31 + h * .19 + .025*sin(t))).r;
    float curl = .014 * sin(20. * band + t) * h;
    float strand = texture2D(plasma,vec2(3.*angle + curl, .4 + h*.25 - t*.14)).r;
    float tuft = texture2D(plasma,vec2(6.*angle - curl, .18 + h*.93 - t*.42)).r;
    float plume = max(0., strand * .86 + band * .97 + tuft * .44 - .49);
    float burst = 1. + activity * .13 * sin(9.*band + t*3.);
    float inner = exp(-h * 100.) * (.38 + tuft);
    float middle = exp(-h * (26. - 13.*band)) * (.16 + plume*plume) * burst;
    float outer = exp(-h * 6.5) * (.1 + .23 * band);
    vec3 light = vec3(1.,.49,.085)*inner + vec3(1.,.255,.026)*middle + vec3(.98,.18,.015)*outer;
    float opacity = min(1., light.r * 2.) * (1. - smoothstep(.38,.64,h));
    gl_FragColor = vec4(light / max(.001, min(1.,light.r * 2.)), opacity);
  }
`

// Each path stores the longitude around the limb, height, span and tilt.
// All strands and the particles moving along them share the same deformation.
export const archPath = `
  attribute vec4 path;
  attribute float seed, bearing;
  uniform float seconds, activity;
  varying float power;
  vec3 strandAt(float u) {
    float t = seconds;
    float arch = sin(3.14159265 * u);
    float flutter = sin(seed*34. + t*.65 + u*18.) + .46*sin(u*41. - t + seed*9.);
    float pulse = pow(max(0., sin(t*.42 + path.x*5.)), 6.);
    float eruption = activity * (.22 + .65 * pulse);
    float rise = path.y * (.65 + seed*.48 + eruption + .075*flutter);
    float angle = path.x + path.z * ((2.*u-1.)*(1.+arch*.44) + arch*(.51*sin(t*.3+path.x) + .1*flutter + .26*seed));
    float depth = path.w + path.z * (.35*cos(u*3.14159) + .33*(seed-.5) + .12*flutter);
    vec3 unit = vec3(cos(angle)*cos(depth),sin(angle)*cos(depth),sin(depth));
    unit.xz = mat2(cos(bearing), -sin(bearing), sin(bearing), cos(bearing)) * unit.xz;
    return unit * (.994 + rise * arch);
  }
`

export const filamentVertex = archPath + `
  varying float across;
  void main() {
    float u = position.x;
    across = position.y;
    vec4 p = modelViewMatrix * vec4(strandAt(u),1.);
    vec3 tangent = mat3(modelViewMatrix) * (strandAt(u+.002) - strandAt(u-.002));
    vec2 side = vec2(-tangent.y,tangent.x) / max(length(tangent.xy),.000001);
    p.xy += side * across * (.005 + .067*path.y) * length(modelViewMatrix[0].xyz);
    power = (.48 + .45*seed) * (.76+.24*sin(24.*u - seconds*1.9 + seed*17.)) * activity;
    gl_Position = projectionMatrix * p;
  }
`
export const filamentFragment = `
  varying float across, power;
  void main() {
    float d = abs(across);
    float core = 1. - smoothstep(.0,.22,d);
    float haze = .24 * (1. - smoothstep(.0,1.,d));
    gl_FragColor = vec4(vec3(1.,.34,.046)*core + vec3(1.,.12,.012)*haze, power*.38);
  }
`
export const sparkVertex = archPath + `
  uniform float pixels;
  void main() {
    float u = fract(position.x + seconds * position.y);
    vec4 p = modelViewMatrix * vec4(strandAt(u),1.);
    power = sin(u * 3.14159) * activity;
    gl_Position = projectionMatrix * p;
    gl_PointSize = clamp(pixels * (1.5 + seed*2.8),1.,6.);
  }
`
export const sparkFragment = `
  varying float power;
  void main() {
    float r = length(gl_PointCoord-.5);
    gl_FragColor = vec4(1.,.53,.15,(1.-smoothstep(.0,.5,r))*power*.59);
  }
`

// Static vertex buffers. A single indexed strip batch and a single point batch
// replace per-strand draw calls. The large fans have asymmetric footpoints.
export function prominenceBuffers(coarse) {
  const segments = coarse ? 28 : 48
  const ribbons = { position: [], path: [], seed: [], bearing: [], index: [] }
  const sparks = { position: [], path: [], seed: [], bearing: [] }
  const fans = [
    [.49,.188,.124,.15,0], [2.15,.089,.052,.08,0], [3.42,.12,.145,.24,0], [5.07,.115,.072,.21,0],
    [.35,.148,.127,.16,1.55], [2.88,.096,.082,.22,1.58],
    [4.06,.149,.102,.08,-.85], [2.44,.133,.082,.15,.79],
  ]
  const largeFans = fans.length
  const tau = Math.PI * 2
  for (let i = 0; i < 38; i++) {
    const s = (i * .618034) % 1
    fans.push([tau * s, .017 + .049 * (i % 5) / 4, .015 + .042 * (i % 7) / 6, .12 + .22 * Math.sin(i*2), i % 3 === 0 ? i * 1.73 : 0])
  }
  function add(batch, path, seed, u, v) {
    batch.position.push(u, v, 0)
    batch.path.push(path[0], path[1], path[2], path[3])
    batch.bearing.push(path[4])
    batch.seed.push(seed)
  }
  fans.forEach((path, i) => {
    const count = i < largeFans ? (coarse ? 8 : 14) : (coarse ? 2 : 4)
    for (let j = 0; j < count; j++) {
      const seed = (j + .5) / count
      for (let k = 0; k <= segments; k++) {
        const a = ribbons.seed.length
        add(ribbons, path, seed, k / segments, -1)
        add(ribbons, path, seed, k / segments, 1)
        if (k) ribbons.index.push(a-2, a-1, a, a, a-1, a+1)
      }
      if (i < largeFans || j === 0) {
        for (let k = 0; k < (coarse ? 2 : 4); k++) {
          const start = ((i + 1) * .73 + k * .23 + seed) % 1
          add(sparks, path, seed, start, (i % 2 ? -1 : 1) * (.065 + seed * .095))
        }
      }
    }
  })
  return { ribbons, sparks }
}
