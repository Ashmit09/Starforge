import {
  Group, IcosahedronGeometry, InstancedMesh, Mesh, Object3D, PlaneGeometry, ShaderMaterial, Vector2, Vector3,
} from 'three'
import { ramp } from './transit.js'

function random(seed) {
  return () => ((seed = (Math.imul(seed,1664525)+1013904223) >>> 0) / 4294967296)
}

function hash(n) {
  n = Math.imul(n ^ n>>>16, 0x7feb352d)
  n = Math.imul(n ^ n>>>15, 0x846ca68b)
  return ((n ^ n>>>16) >>> 0) / 4294967296 - .5
}

const lerp = (a,b,t) => a+(b-a)*t
function relief(x,y,z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
  const u = x-i, v = y-j, w = z-k
  const n = i+j*193+k*1223
  const slice = h => lerp(lerp(hash(h),hash(h+1),u),lerp(hash(h+193),hash(h+194),u),v)
  return lerp(slice(n),slice(n+1223),w)
}

// Sample in 3D on the original unit sphere so duplicated face vertices never split.
export function stoneGeometry(detail, seed) {
  const rand = random(seed)
  const pits = Array.from({length:detail>10 ? 23 : 4}, () => ({
    axis: new Vector3(rand()-.5,rand()-.5,rand()-.5).normalize(),
    width: .004+.048*rand(),
  }))
  const geometry = new IcosahedronGeometry(1,detail)
  const vertices = geometry.attributes.position
  const normal = new Vector3()
  for (let i=0;i<vertices.count;i++) {
    normal.fromBufferAttribute(vertices,i)
    const { x,y,z } = normal
    let r = .98
    for (let scale=1.6;scale<40;scale*=2.27) {
      r += relief(scale*x+seed,scale*y,scale*z)*.63/scale
    }
    for (const {axis,width} of pits) {
      const t = (1-normal.dot(axis))/width
      if (t < 1) r -= Math.sqrt(width)*.45*(1-t)*(1-t)
    }
    r = Math.min(r, .85/Math.max(.12,.48*x-.75*y+.46*z), .89/Math.max(.1,-.76*x+.6*y+.25*z))
    vertices.setXYZ(i,1.17*r*x,.83*r*y,.93*r*z)
  }
  geometry.computeVertexNormals()
  return geometry
}

const vertex = `
  uniform vec2 offset;
  varying vec3 point, n, view;
  void main() {
    point = position;
    #ifdef USE_INSTANCING
      n = normalMatrix*mat3(instanceMatrix)*normal;
      vec4 eye = modelViewMatrix*instanceMatrix*vec4(position,1.);
    #else
      n = normalMatrix*normal;
      vec4 eye = modelViewMatrix*vec4(position,1.);
    #endif
    view = -eye.xyz;
    gl_Position = projectionMatrix*eye;
    gl_Position.xy += offset*gl_Position.w;
  }
`

const mineral = `
  uniform sampler2D noiseMap;
  uniform float alpha;
  varying vec3 point, n, view;
  float mineral(vec3 p) {
    vec2 uv = (p.xy+p.z*vec2(.71,-.53))/256.;
    return .59*texture2D(noiseMap,uv).r+.41*texture2D(noiseMap,(p.zy-.65*p.x)/256.).r;
  }
  vec3 perturb(vec3 normal, float h) {
    vec3 dx = dFdx(-view), dy = dFdy(-view);
    vec3 a = cross(dy,normal), b = cross(normal,dx);
    float det = dot(dx,a);
    vec3 grad = sign(det)*(dFdx(h)*a+dFdy(h)*b);
    return normalize(abs(det)*normal-grad);
  }
`

const basalt = mineral + `
  void main() {
    vec3 normal = normalize(n);
    vec3 v = normalize(view);
    float body = mineral(point*4.);
    float grain = mineral(point*37.);
    #ifdef DISTANT
      float height = grain*.012;
    #else
      vec3 vug = point.yzx + vec3(.83,-.34,.31)*body*.13;
      float rifts = abs(mineral(vug*10.+grain*.18)-.5);
      float grit = mineral(point.zxy*113.+grain*.32);
      float height = .032*rifts+.008*grain+.0026*grit+.0011*mineral(point*312.);
    #endif
    #ifdef SURVIVOR
      height *= .15;
    #endif
    vec3 bumped = perturb(normal, height);
    vec3 sun = normalize(vec3(-.79,.58,.18));
    float diffuse = max(0.,dot(sun,bumped));
    float occlusion = smoothstep(-.4,.4,dot(normal,sun));
    float rim = pow(1.-max(0.,dot(v,normal)),3.);
    float bounce = max(0.,dot(normal,normalize(vec3(.82,-.3,.16))));
    float glint = pow(max(0.,dot(bumped,normalize(sun+v))),28.);
    vec3 base = mix(vec3(.31,.28,.26),vec3(.91,.83,.73),body)*(.56+.72*grain);
    vec3 lit = base*(vec3(1.,.91,.79)*diffuse*occlusion*1.34+vec3(.056,.064,.082));
    lit += vec3(.13,.22,.36)*bounce*(.29+rim*1.4);
    lit += vec3(1.,.85,.69)*occlusion*(glint*.21+rim*.18);
    #ifdef SURVIVOR
      lit = (lit*.61+vec3(.062,.049,.039)) * smoothstep(-.76,-.12,point.y);
    #endif
    gl_FragColor = vec4(lit,alpha);
  }
`

// A magnified view of a possible survivor, resting on a patch of rough ground.
const soil = mineral + `
  void main() {
    vec3 q = point*vec3(1.,1.,.4);
    float grains = mineral(q*95.);
    float pebbles = mineral(q*22.);
    float h = .058*mineral(q*3.)+.017*pebbles+.004*grains;
    vec3 normal = perturb(normalize(n),h*.15);
    float light = max(0.,dot(normal,normalize(vec3(-.83,.45,.2))));
    float contact = length(q.xy*vec2(.86,1.32));
    float shadow = smoothstep(.28,.57,contact);
    shadow *= .36+.64*smoothstep(.26,.62,length((q.xy-vec2(.46,0.))*vec2(.71,1.6)));
    vec3 color = mix(vec3(.086,.072,.066),vec3(.68,.52,.37),light*grains+.1*pebbles);
    color *= .18+.82*shadow;
    float haze = smoothstep(.7,3.2,point.y);
    color = mix(color,vec3(.26,.19,.155),haze);
    gl_FragColor = vec4(color,alpha*(1.-smoothstep(2.1,3.5,point.y)));
  }
`

// Bring the horizon into view before revealing the sample. This keeps the
// magnified survivor from being silhouetted against the globe during the cut.
function horizon(noiseMap) {
  return new Mesh(new PlaneGeometry(2,2),new ShaderMaterial({
    uniforms: { noiseMap:{value:noiseMap}, alpha:{value:0}, height:{value:0} },
    transparent:true, depthTest:false, depthWrite:false,
    vertexShader:`
      varying vec2 coords;
      void main() {
        coords = uv;
        gl_Position = vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 coords;
      uniform float alpha, height;
      uniform sampler2D noiseMap;
      float ridge(float x) {
        return texture2D(noiseMap,vec2(x,.5)/256.).r;
      }
      void main() {
        float x = coords.x;
        float v = coords.y-height;
        float hills = ridge(21.*x)*.035+ridge(54.*x)*.013+ridge(112.*x)*.005;
        vec3 haze = vec3(.7,.34,.14)*exp(-9.*abs(v-.025))*(1.-.76*x);
        vec3 color = vec3(.034,.065,.115)+haze;
        color = mix(vec3(.189,.143,.134)+haze*.39,color,smoothstep(.0,.006,v-hills));
        gl_FragColor = vec4(color,alpha);
      }`,
  }))
}

export function createStones(mobile, noiseMap) {
  const inSpace = new Group(), surface = new Group()
  const shape = stoneGeometry(mobile ? 21 : 37,11)
  const shards = [stoneGeometry(4,83),stoneGeometry(6,14)]
  const macroOffset = new Vector2()
  function material(defines={}, fragmentShader=basalt) {
    return new ShaderMaterial({
      vertexShader: vertex, fragmentShader, defines,
      uniforms: { noiseMap: {value:noiseMap}, alpha: {value:1},
        offset: {value:defines.SURVIVOR ? macroOffset : new Vector2()} },
      transparent:true,
    })
  }
  const main = new Mesh(shape,material())
  const distant = material({DISTANT:1})
  const rand = random(81)
  const small = Array.from({length:mobile ? 6 : 10},(_,i)=>{
    const piece = new Mesh(shards[i%2],distant)
    const scale = .041+.121*rand()
    piece.scale.setScalar(scale)
    inSpace.add(piece)
    return { piece, u:rand(), v:rand(), distance:2.6+rand()*6, motion:rand()-.5 }
  })
  inSpace.add(main)

  const survivor = new Mesh(shape,material({SURVIVOR:1}))
  survivor.scale.set(.446,.407,.437)
  survivor.position.y = -.038
  const sky = horizon(noiseMap)
  sky.renderOrder = 1
  const field = new PlaneGeometry(11,7, mobile ? 52 : 98, mobile ? 48 : 90)
  const vertices = field.attributes.position
  for (let i=0; i<vertices.count; i++) {
    const u=vertices.getX(i), v=vertices.getY(i)
    vertices.setZ(i, .07*relief(u*4,v*4,3)+.065*relief(u*1.7,v*2.,8))
  }
  field.computeVertexNormals()
  const ground = new Mesh(field,material({SURVIVOR:1},soil))
  ground.renderOrder = 2
  ground.rotation.x = -1.25
  ground.position.y = -.27
  survivor.renderOrder = 4
  surface.add(sky,ground,survivor)
  surface.scale.setScalar(.15)
  const gravel = material({DISTANT:1,SURVIVOR:1})
  const pebbles = new InstancedMesh(shards[0],gravel,mobile ? 18 : 42)
  const chip = new Object3D()
  for (let i=0;i<pebbles.count;i++) {
    const angle = rand()*Math.PI*2, radius = .53+rand()*1.25
    const z = Math.cos(angle)*radius
    chip.scale.setScalar(.01+.055*rand())
    chip.position.set(Math.sin(angle)*radius,-.263-.332*z,z)
    chip.rotation.set(rand(),0,angle)
    chip.updateMatrix()
    pebbles.setMatrixAt(i,chip.matrix)
  }
  pebbles.renderOrder = 3
  surface.add(pebbles)
  // The macro shot uses a centered lens, independent of the offset to Earth's limb.
  surface.children.forEach(mesh=>{mesh.frustumCulled=false})

  return {
    inSpace, surface,
    dispose() { pebbles.dispose() },
    update(shot, seconds, entryOrigin) {
      const {p, compact, aspect, land, screen} = shot
      const entry = ramp(p,.49,.592)
      const approach = ramp(p,.248,.453)
      const alpha = ramp(p,.235,.32)*(1-ramp(p,.581,.599))
      inSpace.visible = alpha>0
      if (inSpace.visible) {
        const depth = (2.48+4.1*(1-approach)) * (compact ? 1.48 : 1)
        const size = Math.min(1,aspect*1.18)
        const x = (compact ? .51 : .694)+.4*(1-approach)-entry*(compact ? .086 : .19)
        const y = (compact ? .338 : .46)-.17*(1-approach)-entry*(compact ? .137 : .075)
        screen(main.position,x,y,depth)
        // The unlit stone and the atmospheric wake meet at one 3D location.
        main.position.lerp(entryOrigin,ramp(p,.548,.588))
        main.rotation.set(.29+p*1.7, p*4.4+.135*Math.sin(.33*seconds), .42-p*1.7)
        main.scale.setScalar(size*(.525-.509*entry))
        main.material.uniforms.alpha.value = alpha
        distant.uniforms.alpha.value = alpha*(1-ramp(p,.46,.56))
        small.forEach(({piece,u,v,distance,motion},i) => {
          const d = distance+(p-.4)*motion*12
          // Two nearer fragments cross the edge of the field at different depths.
          if (i===0) screen(piece.position, .92-(p-.42)*.6, .26+(p-.42)*.54, 2.45)
          else if (i===1) screen(piece.position, (compact ? .17 : .459)+(p-.42)*.39, .59+(p-.42)*.6, 4.26)
          else screen(piece.position, u+(p-.41)*(.65+motion*2.2), v+(p-.41)*motion, d)
          piece.rotation.set(i+p*6,seconds*.08+i,p*7-i)
        })
      }
      surface.visible = land>0
      if (surface.visible) {
        const depth = surface.scale.x * (compact ? 3.4 : 2.62) / Math.min(1,aspect*1.22)
        surface.position.set(0,0,shot.range-depth)
        const center = (compact ? .331 : .482)+.16*(1-land)
        macroOffset.set(2*((compact ? .5 : .687)-shot.cx),2*(shot.cy-center))
        sky.material.uniforms.height.value = 1-center+.84/(depth/surface.scale.x+2.87)/shot.field
        sky.material.uniforms.alpha.value = ramp(land,0,.55)
        surface.rotation.y = (p-.85)*.93
        survivor.rotation.x = .24
        survivor.material.uniforms.alpha.value = ramp(land,.45,.947)
        ground.material.uniforms.alpha.value = ramp(land,.07,.65)
        gravel.uniforms.alpha.value = ramp(land,.34,.81)
      }
    },
  }
}
