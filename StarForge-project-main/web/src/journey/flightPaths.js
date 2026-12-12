import {
  AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, LineSegments,
  Mesh, ShaderMaterial, Vector2, Vector3,
} from 'three'
import { ramp } from './transit.js'

const extent = 1.18
const cruiseHeight = .054
const diversionHeight = .035
export const turnStart = .09
const turnEnd = .81
const amber = [1,.64,.29]
const cyan = [.33,.92,1]
const ivory = [.88,.92,1]
const courses = {
  polar: { tilt: .055, height: cruiseHeight, color: amber, pattern: 0 },
  high: { tilt: .46, height: diversionHeight, color: cyan, pattern: 51 },
  lower: { tilt: .87, height: diversionHeight, color: ivory, pattern: 94 },
}

// Angular distances are illustrative. All paths follow the sphere, including the turn south.
function routePoint(angle, inclination, target, height) {
  const across = Math.cos(angle)
  return target.set(Math.sin(angle), across * Math.cos(inclination), across * Math.sin(inclination))
    .multiplyScalar(1 + height)
}

export function aircraftPosition(angle, target, route = 'high') {
  const turn = ramp(angle, turnStart, turnEnd)
  const { tilt, height } = courses[route]
  return routePoint(angle, courses.polar.tilt + (tilt - courses.polar.tilt) * turn,
    target, cruiseHeight + (height - cruiseHeight) * turn)
}

// Transform a point on the polar arc into the aircraft's moving tangent frame.
function relativePosition(target, separation, radius, lateral) {
  return target.set(radius * Math.sin(separation), radius * Math.cos(separation) - 1 - cruiseHeight, lateral)
}

// A screen-space ribbon keeps stroke widths legible across the entire change in scale.
function stroke(point, color, resolution, pattern = 0, segments = 96) {
  const positions = [], tangents = [], coords = [], indices = []
  for (let i = 0; i <= segments; i++) {
    const t = i / segments
    const center = point(t)
    const tangent = point(t+.001).sub(point(t-.001)).multiplyScalar(500)
    for (const side of [-1, 1]) {
      positions.push(...center.toArray())
      tangents.push(...tangent.toArray())
      coords.push(t, side)
    }
    const k = 2*i
    if (i) indices.push(k-2,k-1,k, k,k-1,k+1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('tangent', new BufferAttribute(new Float32Array(tangents), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(coords), 2))
  geometry.setIndex(indices)
  const uniforms = {
    resolution: { value: resolution }, tint: { value: new Vector3(...color) }, pattern: { value: pattern },
    alpha: { value: 0 }, phase: { value: 0 }, loss: { value: 0 },
    endpoint: { value: new Vector3() },
  }
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms, transparent: true, side: DoubleSide, forceSinglePass: true, depthWrite: false,
    vertexShader: `
      attribute vec3 tangent;
      uniform vec2 resolution;
      uniform vec3 endpoint;
      varying vec2 coord;
      void main() {
        vec4 p = projectionMatrix*modelViewMatrix*vec4(position+uv.x*endpoint,1.);
        vec4 dir = projectionMatrix*modelViewMatrix*vec4(tangent+endpoint,0.);
        vec2 along = (dir.xy*p.w - p.xy*dir.w)*resolution;
        vec2 across = normalize(vec2(-along.y,along.x));
        coord = uv;
        p.xy += across * uv.y * 10. * p.w / resolution;
        gl_Position = p;
      }`,
    fragmentShader: `
      uniform float alpha, phase, loss, pattern;
      uniform vec3 tint;
      varying vec2 coord;
      void main() {
        float along = coord.x;
        float width = abs(coord.y);
        float head = abs(fract(along*2.-phase+.5)-.5);
        float pulse = 1.-smoothstep(.0,.055,head);
        float dash = pattern == 0. ? 1. : 1.-smoothstep(.44,.56,fract(along*pattern));
        float strength = 1.-loss*smoothstep(.28,.54,along);
        float core = 1.-smoothstep(.07+pulse*.19,.27+pulse*.21,width);
        vec3 color = mix(tint,vec3(1.),pulse*.85);
        float glow = (.21+pulse*.42)*exp(-4.*width*width);
        gl_FragColor = vec4(color,alpha*strength*(core*dash + glow));
      }`,
  }))
  function show(opacity, phase, loss = 0) {
    mesh.visible = opacity > .001
    uniforms.alpha.value = opacity
    uniforms.phase.value = phase
    uniforms.loss.value = loss
  }
  return { mesh, show, endpoint: uniforms.endpoint.value }
}

function precipitation(mobile) {
  const seeds = [], branches = []
  for (let i = 0; i < (mobile ? 90 : 190); i++) {
    const x = (i*.618034) % 1, z = (i*.754877) % 1
    // A subset of primary tracks produces a fan of secondaries in the atmosphere.
    const sides = i % 3 ? [0] : [0, -1, 1]
    for (const side of sides) {
      seeds.push(x, 0, z, x, 1, z)
      branches.push(side, side)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(seeds), 3))
  geometry.setAttribute('branch', new BufferAttribute(new Float32Array(branches), 1))
  const streaks = new LineSegments(geometry, new ShaderMaterial({
    uniforms: { phase: { value: 0 }, alpha: { value: 0 } },
    transparent: true, depthWrite: false, blending: AdditiveBlending,
    vertexShader: `
      uniform float phase;
      attribute float branch;
      varying float light;
      void main() {
        float seed = position.x;
        float progress = fract(seed*18. + phase*(2.+position.z*2.));
        float t = progress - position.y*(.03+.07*seed);
        float split = .48+.16*position.z;
        float spread = branch * max(0.,t-split);
        vec3 p = vec3((seed-.5)*.65+.065*(t-.5)+.14*spread,
          .32-.39*t,(position.z-.5)*.34+.08*spread);
        float gain = mix(1.,.85*smoothstep(split,split+.045,progress),abs(branch));
        light = gain*(1.-position.y)*smoothstep(.02,.18,progress)*(1.-smoothstep(.82,1.,progress));
        gl_Position = projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `
      uniform float alpha;
      varying float light;
      void main() { gl_FragColor = vec4(1.,.62,.28,light*alpha); }`,
  }))
  streaks.frustumCulled = false
  return streaks
}

export function flightPaths(mobile, relay) {
  const resolution = new Vector2()
  const routes = new Group(), signals = new Group()
  const tracks = Object.entries(courses).map(([id, {tilt, height, color, pattern}]) => {
    const sample = t => routePoint(extent * (2*t - 1), tilt, new Vector3(), height)
    const line = stroke(sample, color, resolution, pattern)
    routes.add(line.mesh)
    const branch = id === 'polar' ? null : stroke(t =>
      aircraftPosition(turnStart + (turnEnd - turnStart) * t, new Vector3(), id), color, resolution)
    if (branch) routes.add(branch.mesh)
    return { id, line, branch }
  })

  const radioPeak = new Vector3()
  const radio = stroke(t => new Vector3(0, .55*t*(1-t), 0), cyan, resolution)
  radio.mesh.frustumCulled = false
  const beacon = stroke(t => {
    const a = t*Math.PI*2
    return new Vector3(.012*Math.cos(a), .004, .012*Math.sin(a))
  }, ivory, resolution, 0, 40)
  signals.add(radio.mesh, beacon.mesh)

  const satellites = new Group()
  const links = [-1,0,1].map((side, i) => {
    // Share the current orbit model's geometry without changing its transform or materials.
    const source = relay.clone()
    source.rotation.set(.17, -.32, side*.28-.12)
    satellites.add(source)
    const link = stroke(() => new Vector3(), i === 2 ? amber : cyan, resolution, 0, 1)
    link.mesh.frustumCulled = false
    satellites.add(link.mesh)
    return { source, link, side }
  })
  const estimate = stroke(t => {
    const a = t*Math.PI*2
    return new Vector3(.021*Math.cos(a),0,.021*Math.sin(a))
  }, amber, resolution, 0, 48)
  const particles = precipitation(mobile)
  signals.add(satellites, estimate.mesh, particles)

  return {
    routes, signals,
    radioPeak, estimate: estimate.mesh.position,
    update(state, width, height, seconds) {
      resolution.set(width,height)
      const { aviationProgress: p, orbitBlend, hf, navigation, radiation, diversionProgress, routeAngle, route } = state
      const overview = ramp(p,.736,.826)
      const comparison = Math.max(1-ramp(orbitBlend,.48,.92),overview) * orbitBlend
      for (const { id, line, branch } of tracks) {
        const selected = route === id
        const opacity = id === 'polar'
          ? orbitBlend * (.6 + .39*overview - .48*Math.max(hf, navigation, radiation))
          : comparison
        line.show(opacity * (selected ? 1 : 1 - .37*overview), p*2.8)
        branch?.show(selected ? ramp(p,.735,.81) : 0, diversionProgress)
      }
      // This ground station stays at one Earth-fixed location as the aircraft passes.
      relativePosition(radio.endpoint, -.473 - routeAngle, Math.sqrt(1-.044**2), .044)
      beacon.mesh.position.copy(radio.endpoint)
      radioPeak.copy(radio.endpoint).multiplyScalar(.41)
      radioPeak.y += .55 * .41 * .59
      radio.show(hf, (p-.15)*16 + seconds*.67, ramp(p,.205,.312)*.99)
      beacon.show(hf, 0)
      satellites.visible = navigation > .01
      const error = ramp(p,.405,.50)
      links.forEach(({ source, link, side }, i) => {
        const bearing = -.14 + .15*side + (p-.44) * (.17 + side*.085)
        relativePosition(source.position, bearing - routeAngle, 1.235 - .025*Math.abs(side), -.041-.026*side)
        source.scale.setScalar(.221*navigation)
        link.mesh.position.copy(source.position)
        link.endpoint.copy(source.position).negate()
        link.show(navigation, p*19+i*.33+seconds*.78, i === 2 ? error*.97 : error*.23)
      })
      estimate.mesh.position.set(.013+.075*error, -.042, .025)
      estimate.mesh.scale.setScalar(.48+error*.83)
      estimate.show(navigation * error,0)
      particles.visible = radiation > .001
      particles.material.uniforms.alpha.value = radiation
      particles.material.uniforms.phase.value = (p-.52)*5+seconds*.19
    },
  }
}
