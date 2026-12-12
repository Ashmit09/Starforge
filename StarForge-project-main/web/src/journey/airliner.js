import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Mesh, ShaderMaterial,
} from 'three'

// Side artwork in airframe metres, projected on both sides of the lofted fuselage.
function livery(coarse) {
  const canvas = document.createElement('canvas')
  canvas.width = coarse ? 1024 : 2048
  canvas.height = canvas.width / 8
  const ctx = canvas.getContext('2d')
  const scale = canvas.width / 64
  ctx.setTransform(scale, 0, 0, scale, 32 * scale, 4 * scale)
  ctx.fillStyle = '#eef3f7'
  ctx.fillRect(-32, -4, 64, 8)
  function panel(points, color) {
    ctx.beginPath()
    for (const [x, y] of points) ctx.lineTo(x, y)
    ctx.closePath()
    ctx.fillStyle = color
    ctx.fill()
  }
  panel([[-32,-3],[-20,1.2],[6,1.65],[24,1.45],[31,1.1],[32,4],[-32,4]], '#ed913b')
  panel([[-32,-2.45],[-20,1.48],[5,1.82],[24,1.58],[31,1.15],[32,4],[-32,4]], '#172f4b')
  const doors = [-21, -9.4, 9, 22.5]
  ctx.lineWidth = .046
  ctx.strokeStyle = '#6e7b87'
  for (const x of doors) {
    ctx.beginPath()
    ctx.roundRect(x - .52, -1.16, 1.04, 2.1, .15)
    ctx.stroke()
    ctx.fillStyle = '#39465a'
    ctx.fillRect(x + .12, -.09, .21, .055)
  }
  for (let i = 0; i < 58; i++) {
    const x = -20.06 + .74 * i
    if (doors.some(door => Math.abs(door - x) < .77)) continue
    ctx.fillStyle = '#14243b'
    ctx.beginPath()
    ctx.roundRect(x - .17, -.69, .34, .46, .14)
    ctx.fill()
  }
  // Windshield panels narrow towards the centre post.
  panel([[25.3,-1.12],[26.45,-1.34],[26.56,-.51],[25.29,-.51]], '#19283a')
  panel([[26.58,-1.36],[27.74,-1.39],[28.24,-.55],[26.7,-.51]], '#172536')
  panel([[27.85,-1.4],[28.62,-1.34],[30.5,-.29],[28.4,-.56]], '#21364c')
  ctx.font = 'bold 1.06px Helvetica, Arial, sans-serif'
  ctx.fillStyle = '#132943'
  ctx.fillText('H E L I O S E N T R Y', 10.6, -1.06)
  const texture = new CanvasTexture(canvas)
  texture.anisotropy = 4
  return texture
}

// One indexed draw for a twin-aisle jet. Local +X is the nose and +Y is up.
export function airliner(coarse) {
  const positions = [], colors = [], indices = []
  const paint = new Color()
  function grid(rows, columns, point, tint) {
    const start = positions.length / 3
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j <= columns; j++) {
        positions.push(...point(i, j / columns))
        // The shader works in display space like the surrounding Earth material.
        paint.set(typeof tint === 'function' ? tint(i, j / columns) : tint).convertLinearToSRGB()
        colors.push(paint.r, paint.g, paint.b)
        if (!i || !j) continue
        const a = start + i * (columns + 1) + j
        indices.push(a - columns - 2, a - 1, a, a - columns - 2, a, a - columns - 1)
      }
    }
  }
  function loft(stations, y, z, color, sides = 20) {
    grid(stations.length, sides, (i, v) => {
      const [x, radius, rise = 0, breadth = radius] = stations[i]
      const angle = v * Math.PI * 2
      return [x, y - radius * Math.cos(angle) + rise, z + breadth * Math.sin(angle)]
    }, color)
  }
  loft([
    [-32,.08,1.71],[-31,.52,1.65],[-28,1.23,1.35],[-25,1.92,.86],[-21,2.58,.32],
    [-17,2.93,.03],[-14,2.98],[19,2.98],[23,2.94],[25,2.76,-.09],[26.6,2.45,-.24],
    [27.8,2.04,-.46],[29.2,1.46,-.78],[30,1.12,-.88],[30.7,.69,-.88],[31,.1,-.93],
  ], 0, 0, 0xffffff, coarse ? 32 : 56)
  const hullVertices = positions.length / 3

  // Span station, leading edge, trailing edge, dihedral and airfoil thickness.
  function foil(stations, side, tint, fin = false) {
    const section = [[0,0],[.035,.33],[.24,.6],[.60,.39],[.8,.2],[1,0],[.65,-.16],[.24,-.33],[.035,-.24],[0,0]]
    grid(stations.length, section.length - 1, (i, v) => {
      const [span, lead, trail, height, thickness] = stations[i]
      const [chord, rise] = section[Math.round(v * (section.length - 1))]
      const x = lead + chord * (trail - lead)
      return fin ? [x, span, rise * thickness * side] : [x, height + thickness * rise, span * side]
    }, tint)
  }
  const wing = [
    [1.7,6,-9,-1.11,1.62],[5,3.85,-9,-.85,1.32],[10,.6,-8.85,-.33,1],
    [18,-4.55,-10.5,.35,.67],[26,-9.56,-13.15,1.34,.38],
    [29,-11.5,-14.05,2,.24],[31.2,-13.3,-14.86,2.97,.15],[32,-14.5,-15.07,4.07,.06],
  ]
  for (const side of [-1, 1]) {
    foil(wing, side, (i, v) => i >= 6 ? 0xe08b40 : v < .14 ? 0x95aabb : v > .42 ? 0xb9c8d7 : 0xe5eef5)
    foil([[.65,-20,-28.8,1.3,.85],[5,-23.3,-29.4,1.9,.49],[10.9,-28.2,-30.8,2.75,.1]], side, 0xcad7e2)
    // Narrow control-surface gaps and three streamlined flap track fairings.
    for (const chord of [.23, .76]) {
      grid(wing.length - 1, 1, (i, v) => {
        const [span, lead, trail, height, thickness] = wing[i]
        return [lead + (trail - lead)*chord + v*.052, height + thickness*(chord < .5 ? .607 : .25), span*side]
      }, 0x758697)
    }
    for (const i of [2,3,4]) {
      const [span, , x, y] = wing[i]
      loft([[x-1.4,.01],[x-.6,.2],[x+.65,.26],[x+2,.03]], y-.24, span*side, 0xa4b1c2, 8)
    }

    // Pylon, rolled intake lip, recessed fan, turbine cone and exhaust.
    const z = 10.45 * side
    loft([[-3,.12],[-.8,1.25],[2.35,.91],[3.8,.1]], -1.03, z, 0x97a8b9, 10)
    const y = -2.97
    const sides = coarse ? 22 : 36
    loft([[-1.46,1.53],[.1,1.92],[2.7,2.02],[4.1,1.99],[4.38,1.88]], y, z, 0xdee8ed, sides)
    loft([[4.09,1.99],[4.38,1.89],[4.49,1.76],[4.34,1.63],[3.81,1.58]], y, z, 0x98aabc, sides)
    loft([[3.88,1.59],[3.7,1.59],[3.64,.01]], y, z, 0x101824, sides)
    loft([[-3.2,.22],[-2.34,.91],[-1.98,1.15],[-.74,1.35]], y, z, 0x566478)
    loft([[-1.49,.98],[-1.47,1.54]], y, z, 0x1a2535)
    loft([[3.68,.42],[4,.29],[4.15,.04]], y, z, 0x8694a2)
    for (let blade = 0; blade < 20; blade++) {
      grid(3, 1, (i, v) => {
        const angle = blade * Math.PI / 10 + i*.29 + v*.113
        const r = .37 + i*.58
        return [3.73 + .035*v, y + r*Math.sin(angle), z + r*Math.cos(angle)]
      }, 0x38465a)
    }
  }
  foil([[1.55,-15,-29.8,0,1.6],[4.2,-20.2,-30.1,0,1.2],[11.9,-26.4,-30.9,0,.43],[12.23,-26.85,-30.88,0,.13]], 1, 0x163250, true)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return new Mesh(geometry, new ShaderMaterial({
    uniforms: { paint: { value: livery(coarse) }, hullVertices: { value: hullVertices } },
    side: DoubleSide, vertexColors: true,
    vertexShader: `
      uniform int hullVertices;
      varying vec3 p, n, viewDir, tint;
      varying float hull;
      void main() {
        p = position;
        tint = color;
        hull = gl_VertexID < hullVertices ? 1. : 0.;
        n = normal;
        vec4 eye = modelViewMatrix * vec4(position,1.);
        // Uniform scale drops out when the fragment normalizes the view vector.
        viewDir = -eye.xyz * mat3(modelViewMatrix);
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      uniform sampler2D paint;
      varying vec3 p, n, viewDir, tint;
      varying float hull;
      void main() {
        vec3 v = normalize(viewDir);
        vec3 normal = normalize(n);
        if (dot(normal,v) < 0.) normal = -normal;
        vec3 base = tint;
        if (hull > .5) {
          base = texture2D(paint, vec2(p.x/64.,p.y/8.)+.5).rgb;
        } else if (p.y > 3. && abs(p.z) < 1.) {
          vec2 q = p.xy - vec2(-26.8,7.6);
          float orbit = length(vec2(q.x*.86, (q.y + .52*q.x)*3.5));
          if (abs(length(q)-1.97)<.25 || abs(orbit-3.3)<.29 || p.y>11.77) base = vec3(1.,.64,.26);
        }
        vec3 key = normalize(vec3(.50,.72,-.52));
        float sun = max(0.,dot(key,normal));
        float sky = smoothstep(-.82,.97,normal.y);
        float wing = (1.-smoothstep(4.,9.,abs(p.x + .53*abs(p.z) - 2.)));
        float shadow = wing * (1.-smoothstep(-2.,-.42,p.y)) * smoothstep(2.,6.,abs(p.z));
        float occlusion = (1.-smoothstep(2.65,5.,abs(p.z))) * (1.-smoothstep(0.,2.,abs(p.y+1.)));
        vec3 fill = mix(vec3(.095,.18,.32),vec3(.55,.71,.90),sky);
        float specular = pow(max(0.,dot(normal,normalize(key+v))),54.);
        float rim = pow(1.-max(0.,dot(normal,v)),3.);
        vec3 lit = base * (fill + sun * vec3(.72,.53,.34)) * (1.-shadow*.44-occlusion*.32);
        lit += vec3(1.,.86,.7) * specular*.45 + vec3(.6,.79,1.) * rim * (.08+.24*sky);
        gl_FragColor = vec4(lit,1.);
      }`,
  }))
}
