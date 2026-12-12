import {
  AdditiveBlending, BufferAttribute, BufferGeometry, Group, Mesh,
  PlaneGeometry, Points, ShaderMaterial, Vector2, Vector3,
} from 'three'
import { clamp, ramp } from './transit.js'

// Tangent to the visible limb. The thin atmospheric layer is enlarged for clarity.
// Both ends and the entire chord remain above the unit sphere.
export function entryPath(from, to, distance, aspect, secondary = false) {
  const z = 1/distance
  const span = Math.min(.35,aspect*.296)
  const x0 = -1.11*span, x1 = .47*span
  from.set(x0, Math.sqrt(1.20**2-z*z-x0*x0),z)
  to.set(x1, Math.sqrt(1.012**2-z*z-x1*x1),z)
  const angle = secondary ? .20 : -.134
  for (const point of [from,to]) {
    const {x,y} = point
    point.x = x*Math.cos(angle) - y*Math.sin(angle)
    point.y = x*Math.sin(angle) + y*Math.cos(angle)
  }
}

const pathVertex = `
  uniform vec3 origin, end;
  uniform vec2 screenSize;
  uniform float head;
  varying vec2 delta;
  varying float fraction;
  void main() {
    vec4 a = projectionMatrix*modelViewMatrix*vec4(origin,1.);
    vec4 b = projectionMatrix*modelViewMatrix*vec4(end,1.);
    vec2 ab = .5*screenSize*(b.xy/b.w-a.xy/a.w);
    float lengthPx = max(1.,length(ab));
    vec2 normal = vec2(-ab.y,ab.x)/lengthPx;
    float radius = clamp(screenSize.y*.075,28.,82.);
    float t = uv.x+(2.*uv.x-1.)*radius/lengthPx;
    vec4 q = mix(a,b,t);
    delta = vec2((t-head)*lengthPx,(uv.y*2.-1.)*radius);
    q.xy += normal*delta.y*q.w*2./screenSize;
    fraction = t;
    gl_Position = q;
  }
`

const pathFragment = `
  uniform float alpha, width, head;
  varying vec2 delta;
  varying float fraction;
  void main() {
    // Motion integrated along the direction of travel, with a short fading wake.
    float back = max(0.,head-fraction);
    float strength = exp(-3.9*back)*smoothstep(0.,.15,fraction)
      *(1.-smoothstep(0.,4.*width,delta.x));
    float y = abs(delta.y+.86*sin(27.*fraction)*back);
    float radial = length(delta);
    float trail = exp(-y/(width*(1.+back*.64)));
    float envelope = exp(-y/(width*(4.+9.*back)));
    float glow = exp(-radial/(width*11.));
    vec3 white = vec3(.84,.95,1.);
    vec3 hot = mix(vec3(.44,.77,1.),vec3(1.,.52,.25),smoothstep(.025,.39,back));
    vec3 color = (hot*(trail*1.72+envelope*.41)+white*pow(trail,3.)*1.5)*strength;
    color += hot*glow*.64 + white*(2.1*exp(-radial/(width*2.35)));
    color += vec3(.52,.74,1.)*exp(-length(delta*vec2(.25,1.2))/(width*2.))*.5;
    gl_FragColor = vec4(color,alpha);
  }
`

function trail(mobile, secondary) {
  const uniforms = {
    origin: {value:new Vector3()}, end: {value:new Vector3()},
    screenSize: {value:new Vector2()}, width: {value:1}, alpha: {value:0},
    head: {value:0}, seconds: {value:0}, pixels: {value:1},
  }
  const root = new Group()
  const wake = new Mesh(new PlaneGeometry(1,1),new ShaderMaterial({
    uniforms, transparent:true, blending:AdditiveBlending, depthWrite:false,
    vertexShader:pathVertex, fragmentShader:pathFragment,
  }))
  wake.frustumCulled = false
  root.add(wake)
  if (!secondary) {
    const geometry = new BufferGeometry()
    const count = mobile ? 35 : 76
    const seeds = new Float32Array(count*3)
    for(let i=0;i<count;i++) seeds.set([i/count,(i*.618034)%1,(i*.414214)%1],i*3)
    geometry.setAttribute('position',new BufferAttribute(seeds,3))
    const motes = new Points(geometry,new ShaderMaterial({
      uniforms,transparent:true,blending:AdditiveBlending,depthWrite:false,
      vertexShader:`
        uniform vec3 origin,end;
        uniform float head,seconds,pixels;
        varying float light;
        void main() {
          float age = fract(position.x+seconds*.49);
          float t = head-age*age*.27;
          vec3 p = mix(origin,end,max(0.,t));
          p.xy += (position.yz-.5)*age*age*.045;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
          gl_PointSize=pixels*(1.1+2.*position.y);
          light = smoothstep(0.,.05,t)*(1.-age)*.92;
        }`,
      fragmentShader:`
        varying float light;
        uniform float alpha;
        void main() {
          gl_FragColor = vec4(1.,.63,.29,light*alpha*(1.-smoothstep(.1,.5,length(gl_PointCoord-.5))));
        }`,
    }))
    motes.frustumCulled=false
    root.add(motes)
  }
  const anchor = new Vector3()
  return {
    root, anchor, origin:uniforms.origin.value,
    update(shot, seconds, pixels, width, height) {
      const {p,range,aspect,entry} = shot
      const time = secondary ? ((seconds+1.6)%6.3)/1.18 : entry
      const light = secondary
        ? ramp(p,.594,.631)*(1-ramp(p,.694,.751))*.66
        : 1
      const alpha = light*ramp(time,0,.18)*(1-ramp(time,.86,1.12))
      root.visible = alpha>.001
      const a = uniforms.origin.value, b = uniforms.end.value
      if (root.visible || (!secondary && p>.54 && p<.61)) entryPath(a,b,range,aspect,secondary)
      if (!root.visible) return
      const head = clamp(time)
      anchor.lerpVectors(a,b,head)
      uniforms.screenSize.value.set(width,height)
      uniforms.width.value = (secondary ? .53 : 1)*Math.max(.89,Math.min(1.72,height/630))
      uniforms.head.value = head
      uniforms.seconds.value = seconds
      uniforms.pixels.value = pixels
      uniforms.alpha.value = alpha
    },
  }
}

export function createMeteors(mobile) {
  const main = trail(mobile,false)
  const passing = trail(mobile,true)
  const root = new Group()
  root.add(main.root,passing.root)
  return {
    root, anchor:main.anchor, origin:main.origin,
    update(shot,seconds,pixels,width,height) {
      main.update(shot,seconds,pixels,width,height)
      passing.update(shot,seconds,pixels,width,height)
    },
  }
}
