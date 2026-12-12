import { treeLayout } from './engineData.js'
import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, Group, LineSegments, Points, ShaderMaterial,
} from 'three'

const tau = Math.PI * 2
const gold = [1,.55,.23], ice = [.36,.8,1], lilac = [.72,.59,1], white = [1,.94,.82]
const family = { xr:gold, fl:ice, ar:lilac }
const polar = (r,a,z=0) => [r*Math.cos(a),r*Math.sin(a),z]
const mix = (a,b,p) => a.map((v,i)=>v+(b[i]-v)*p)

// One stroke batch and one luminous point batch per instrument. Phase travels
// along a path in model space, so projected light pulses retain perspective.
export function drawing() {
  const lines = [], dots = []
  function point(p, tint, size, gain=1, phase=-1) {
    dots.push(...p,...tint,size,gain,phase)
  }
  function line(a,b,tint,gain=.42,start=-1,end=start) {
    lines.push(...a,...tint,0,gain,start,...b,...tint,0,gain,end)
  }
  function path(n,fn,tint,gain,flow=false) {
    let previous = fn(0)
    for (let i=1;i<=n;i++) {
      const next = fn(i/n)
      line(previous,next,tint,gain,flow ? (i-1)/n : -1,flow ? i/n : -1)
      previous = next
    }
  }
  function circle(r,z,tint,gain,flow=false) {
    path(160,t=>polar(r,t*tau,z),tint,gain,flow)
  }
  function build() {
    const root = new Group()
    const uniforms = { alpha:{value:1}, clock:{value:0}, scale:{value:1} }
    for (const batch of [lines,dots]) {
      if (!batch.length) continue
      const points = batch===dots
      const geometry = new BufferGeometry()
      for (const [name,offset] of [['position',0],['tint',3],['style',6]]) {
        const values = []
        for (let i=offset;i<batch.length;i+=9) values.push(batch[i],batch[i+1],batch[i+2])
        geometry.setAttribute(name,new Float32BufferAttribute(values,3))
      }
      const material = new ShaderMaterial({
        uniforms, defines:points ? {DOT:1} : {}, blending:AdditiveBlending, transparent:true, depthWrite:false,
        vertexShader:`
          uniform float scale;
          attribute vec3 tint, style;
          varying vec3 tone;
          varying vec2 emission;
          void main() {
            vec4 eye = modelViewMatrix*vec4(position,1.);
            gl_Position = projectionMatrix*eye;
            tone = tint;
            emission = style.yz;
            #ifdef DOT
              gl_PointSize = clamp(style.x * scale * 3.6 / -eye.z, 1., 192.);
            #endif
          }`,
        fragmentShader:`
          uniform float alpha, clock;
          varying vec3 tone;
          varying vec2 emission;
          void main() {
            float band = abs(fract(emission.y - clock) - .5);
            float energy = emission.x * alpha;
            if (emission.y >= 0.) energy *= .68 + 2.3*exp(-530.*band*band);
            #ifdef DOT
              vec2 p = gl_PointCoord - .5;
              float r = dot(p,p);
              energy *= exp(-r*128.) + .24*exp(-r*28.);
            #endif
            gl_FragColor = vec4(tone*energy,1.);
          }`,
      })
      const object = points ? new Points(geometry,material) : new LineSegments(geometry,material)
      object.frustumCulled = false
      root.add(object)
    }
    return {
      root,
      update(alpha,clock,scale) {
        root.visible = alpha>.002
        uniforms.alpha.value = alpha
        uniforms.clock.value = clock
        uniforms.scale.value = scale
      },
      dispose() {
        root.removeFromParent()
        root.children.forEach(o=>{o.geometry.dispose(); o.material.dispose()})
      },
    }
  }
  return { point,line,path,circle,build }
}

export function observatory(mobile) {
  const d = drawing()
  for (const radius of [.69,.72,.82,.836,.96]) d.circle(radius,0,gold,radius===.82 ? .67 : .21,true)
  for (let i=0;i<240;i++) {
    const a = i*tau/240
    d.line(polar(.84,a),polar(i%10 ? .86 : .91,a),i%10 ? gold : white,i%10 ? .32 : .75)
    if (i%60===0) d.point(polar(.948,a),white,14)
  }
  // Fine orbital paths around the existing Sun, with arcs behind the limb.
  for (let j=0;j<3;j++) {
    const ring = t=>{
      const [x,y] = polar(1.08+j*.044,t*tau)
      return [x*.945-y*.1,x*.33+y*(.25+j*.04),y*.96]
    }
    d.path(180,ring,gold,.52,true)
    for (let i=0;i<(mobile?42:80);i++) d.point(ring(i/80),white,5,.54,i/80)
  }
  return d.build()
}

// A spoke starts at its family's baseline. Positive standardized values go
// outwards, negative ones inwards. The numeric readout keeps the full range.
export function featureStack(data) {
  const {trace,index,architecture} = data
  const d = drawing()
  const selected = architecture.features[index]
  const highlight = []
  Object.entries(family).forEach(([prefix,tint],layer)=>{
    const y = .48-layer*.48
    const position = (r,a,offset=0)=>[r*Math.cos(a),y+offset,r*Math.sin(a)]
    const fields = architecture.features.map((f,i)=>f.name.startsWith(prefix+'_') ? i : null).filter(i=>i!==null)
    for (const r of [.28,.51,.54,.73,.91,.93]) {
      d.path(156,t=>position(r,t*tau),tint,r===.54 ? .7 : .21,true)
    }
    for (let i=0;i<128;i++) {
      const a = i*tau/128
      d.line(position(.86,a),position(.9,a),tint,.35)
      if (i%8===0) d.line(position(.29,a),position(.86,a),tint,.13)
      if (layer && i%4===0) {
        d.line(position(.28,a),position(.28,a,.48),tint,.18,0,1)
        for (let j=0;j<8;j++) d.point(position(.28,a,j*.06),tint,7,.25,j/8)
      }
      d.line(position(.28,a),position(.73,a),tint,.046)
    }
    fields.forEach((k,i)=>{
      const a = i*tau/fields.length
      const z = trace.standardized[k]
      const end = .54 + Math.tanh(z*.61)*.31
      const active = k===index
      const color = active ? white : tint
      const head = position(end,a,.018)
      if (active) highlight.push(...head)
      const foot = position(.54,a,.018)
      d.line(foot,head,color,active ? 1 : .84)
      d.line(head,position(end,a,.1),color,.55)
      d.point(head,color,active ? 32 : 16,active ? 2.5 : 1.35)
      d.point(head,tint,active ? 128 : 72,active ? .60 : .32)
      d.point(foot,white,6,.75)
      for (let j=1;j<10;j++) d.point(mix(foot,head,j/10),color,6,.28)
    })
  })
  const group = d.build()
  group.angle = selected && highlight.length ? Math.atan2(highlight[2],highlight[0])-Math.PI/2 : 0
  return group
}

export function ensemble({architecture,trace}) {
  const d=drawing()
  const nodes = treeLayout(architecture.first_tree,trace.first_leaf)
  for (const {point,children,active} of nodes) {
    const tint = active ? white : gold
    d.point(point,tint,active ? 23 : 12,active ? 1.95 : 1.27)
    d.point(point,gold,active ? 65 : 28,active ? .26 : .14)
    for (const child of children) {
      d.line(point,child.point,child.active ? white : gold,child.active ? 1.15 : .78,0,1)
      if (child.active) for (let i=0;i<16;i++) d.point(mix(point,child.point,i/16),gold,7,.44,i/16)
    }
  }
  // The dot lies at the actual logistic log-odds and positive-class probability.
  const prob=trace.logistic
  const logit=Math.log(prob/(1-prob))
  const domain=Number.isFinite(logit) ? Math.max(5,Math.abs(logit)*1.14) : 5
  const sigmoid = t=>[-.94+1.14*t,-.71+.57/(1+Math.exp(domain*(1-2*t))),0]
  for (let i=0;i<=8;i++) d.line([-.94+i*.1425,-.14,0],[-.94+i*.1425,-.71,0],ice,.17)
  for (let i=0;i<=4;i++) d.line([-.94,-.71+i*.1425,0],[.2,-.71+i*.1425,0],ice,.15)
  d.path(128,sigmoid,ice,.98,true)
  for (let i=0;i<=180;i++) {
    const p=sigmoid(i/180)
    d.point(p,ice,11,.42,i/180)
    d.line(p,[p[0],-.71,-.08],ice,.12)
  }
  if (Number.isFinite(logit)) {
    const dot=sigmoid(.5+.5*logit/domain)
    d.line([dot[0],-.71,0],dot,white,.9)
    d.line([-.94,dot[1],0],dot,ice,.74)
    d.point(dot,white,20,2)
    d.point(dot,ice,80,.6)
  }
  for (const sign of [-1,1]) {
    const tint = sign>0 ? gold : ice
    const rail = t=>[.26+.416*t,sign*(.225+.21*Math.cos(t*Math.PI/2)),.11*Math.sin(t*Math.PI)]
    d.path(70,rail,tint,.8,true)
    for(let i=0;i<=75;i++) d.point(rail(i/75),tint,10,.22,i/75)
  }
  for (const r of [.215,.227,.26]) {
    d.path(90,t=>[.68+r*Math.cos(t*tau),r*Math.sin(t*tau),0],r===.26 ? ice : gold,.6,true)
  }
  d.point([.68,.218,0],gold,22,1.5)
  d.point([.68,-.218,0],ice,22,1.5)
  return d.build()
}

export function calibration({architecture,trace,forecast}) {
  const d = drawing()
  const xy=(x,y,z=0)=>[1.6*x-.8,1.36*y-.68,z]
  for (let i=0;i<=10;i++) {
    const t=i/10
    d.line(xy(0,t),xy(1,t),ice,i===0 ? .74 : .19)
    d.line(xy(t,0),xy(t,1),ice,i===0 ? .74 : .19)
    d.point(xy(t,0),ice,6)
    d.point(xy(0,t),ice,6)
  }
  for (let i=0;i<40;i++) d.line(xy(i/40,i/40),xy((i+.46)/40,(i+.46)/40),white,.34)
  const knots = [[0,architecture.isotonic[0][1]],...architecture.isotonic,[1,architecture.isotonic.at(-1)[1]]]
  knots.forEach(([x,y],i)=>{
    if (!i) return
    const [a,b]=knots[i-1]
    d.line(xy(a,b),xy(x,y),gold,.96,a,x)
    const steps=Math.max(1,Math.ceil(Math.hypot(x-a,y-b)*280))
    for (let k=0;k<steps;k++) {
      const s=a+(x-a)*k/steps
      const p=xy(s,b+(y-b)*k/steps)
      d.point(p,gold,10,.56,s)
      d.point(p,gold,38,.05,s)
      d.line(p,xy(s,0,-.12),gold,.08)
    }
  })
  const x=trace.raw,y=forecast.probability
  const marker=xy(x,y)
  d.line(xy(x,0),marker,ice,1)
  d.line(xy(0,y),marker,ice,1)
  d.point(marker,white,36,2.3)
  d.point(marker,gold,132,.75)
  d.path(75,t=>[marker[0]+.048*Math.cos(t*tau),marker[1]+.048*Math.sin(t*tau),0],white,.89)
  return d.build()
}

export function aperture(mobile,probability) {
  const d = drawing()
  for (const r of [.58,.62,.716,.744,.82,.862,.948,.958,1.013]) {
    d.circle(r,0,r>.85 ? ice : gold,r===.744 || r===.862 ? .5 : .18,true)
  }
  for (let i=0;i<200;i++) {
    const a=Math.PI/2-i*tau/200
    d.line(polar(.815,a),polar(i%10===0 ? .925 : i%2 ? .85 : .87,a),i%10 ? ice : white,i%10 ? .39 : 1)
    if (i%10===0) d.point(polar(.932,a),ice,7,.84)
  }
  for (let i=0;i<(mobile ? 880 : 1900);i++) {
    const a=i*2.4
    const r=.58+.105*Math.cos(i*8.65)
    const height=Math.sin(i*4.91)
    d.point(polar(r,a,.16*height),gold,4+3*height,.69,i%67/67)
    if (i%3===0) d.line(polar(r,a,.16*height),polar(.705,a),gold,.072)
  }
  for(let i=0;i<720;i++) {
    const a=i*tau/720
    const g=.12+.54*Math.pow(Math.max(0,Math.sin(3*a+.8)),4)
    d.point(polar(.623+.017*Math.sin(11*a),a),gold,62,g*.17,i/720)
    d.line(polar(.61,a),polar(.64+.06*Math.sin(i*63),a),gold,g)
  }
  if (Number.isFinite(probability)) {
    const tip=polar(.78,Math.PI/2-probability*tau)
    d.point(tip,white,30,2)
    d.point(tip,gold,136,.56)
  }
  return d.build()
}

// A single sparse particle field links the successive focal planes.
export function currents(mobile) {
  const d = drawing()
  const count=mobile ? 700 : 1650
  for (let i=0;i<count;i++) {
    const a=i*2.39996, z=Math.sin(i*8.23)
    const r=1.08+.72*(1+Math.sin(i*2.213))
    d.point(polar(r,a,z*1.22),i%3 ? ice : gold,3+2*Math.cos(i*78),.31,i%37/37)
  }
  for (let j=0;j<10;j++) {
    const path=t=>{
      const a=t*tau+j*.033
      return [Math.cos(a)*(1.33+j*.032),Math.sin(a)*(.56+j*.053),Math.sin(a)*.88]
    }
    d.path(180,path,j%3 ? ice : gold,.12,true)
    for(let i=0;i<70;i++) d.point(path(i/70),j%3 ? ice : gold,6,.3,i/70)
  }
  return d.build()
}
