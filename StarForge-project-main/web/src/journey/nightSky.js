import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DataTexture, Group,
  LinearFilter, Mesh, Points, RedFormat, RepeatWrapping, ShaderMaterial, SphereGeometry, Vector2,
} from 'three'

// One repeatable noise tile supplies both the interstellar dust and the rock shaders.
export function noiseTile() {
  const values = new Uint8Array(256 * 256)
  let seed = 7145
  for (let i = 0; i < values.length; i++) {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    values[i] = seed >>> 24
  }
  const tile = new DataTexture(values,256,256,RedFormat)
  tile.wrapS = tile.wrapT = RepeatWrapping
  tile.minFilter = tile.magFilter = LinearFilter
  tile.needsUpdate = true
  return tile
}

const background = `
  varying vec3 direction;
  uniform sampler2D noiseMap;
  uniform vec2 center;
  uniform float extent, opacity, exposure;
  float noise(vec2 p) { return texture2D(noiseMap,p/256.).r; }
  float cloud(vec2 p) {
    mat2 spin = mat2(1.6,1.25,-1.25,1.6);
    float sum = 0.;
    float a = .48;
    for(int i=0;i<5;i++) {
      sum += a * noise(p);
      p = spin*p;
      a *= .56;
    }
    return sum;
  }
  vec3 spiral(vec2 p, float tilt) {
    p.y *= tilt;
    float r = length(p)+.0001;
    if (r > 1.12) return vec3(0.);
    float twist = -2.68*log(r+.14);
    vec2 disk = mat2(cos(twist),-sin(twist),sin(twist),cos(twist))*p;
    float grains = noise(p*328.);
    disk += (vec2(cloud(p*11.),cloud(p*17.+3.))-.5)*.082;
    float gas = cloud(disk * vec2(11.,18.));
    float lanes = cloud(disk*vec2(10.,26.) + gas*.46);
    float arms = .5+.5*sin(2.*atan(disk.y,disk.x)+gas*3.5);
    float envelope = exp(-2.85*r)*(1.-smoothstep(.54,1.12,r));
    float knots = smoothstep(.49,.86,gas)*(.39+grains*2.25);
    float extinction = 1. - .81*smoothstep(.42,.72,lanes)*smoothstep(.04,.17,r);
    vec3 light = mix(vec3(.99,.69,.43),vec3(.40,.64,1.),smoothstep(.14,.52,r));
    vec3 diskLight = light * (.24+1.12*arms) * (.18+gas*.44+knots) * envelope;
    float core = length(p*vec2(1.,.68));
    vec3 bulge = vec3(1.,.89,.71) * (1.12*exp(-10.*core)+1.7*exp(-35.*core));
    return (diskLight+bulge)*extinction;
  }
  void main() {
    vec3 ray = normalize(direction);
    vec2 uv = ray.xy/max(.2,-ray.z);
    vec2 p = mat2(.91,-.415,.415,.91)*(uv-center);
    float warp = cloud(p*3.1 + vec2(5.3,7.1));
    float lane = p.y+.13+.18*(warp-.5) + .13*sin(2.9*p.x);
    float base = cloud(p*vec2(5.4,9.)+warp);
    float gas = cloud(p*32.+base*.6);
    float density = exp(-3.9*abs(lane))*(.19+1.8*base*gas);
    float dark = abs(lane + (gas-.5)*.16);
    float dust = smoothstep(.008,.15,dark) * smoothstep(.21,.68,base);
    vec3 tint = mix(vec3(.15,.21,.31),vec3(.37,.24,.16),smoothstep(.4,.78,gas));
    vec3 sky = tint * density * (.13+.9*dust);
    sky += vec3(.009,.018,.039) * (.4+warp);
    vec2 q = p/extent;
    vec3 galaxy = spiral(q,2.72);
    galaxy += vec3(1.,.78,.60)*.19*exp(-6.*length(q));
    vec2 satellite = (p-vec2(.12,-.102)) * 8.;
    galaxy += spiral(mat2(.72,.69,-.69,.72)*satellite/extent,1.46)*.36;
    gl_FragColor = vec4(sky+galaxy*exposure,opacity);
  }
`

function starLayer(mobile, uniforms, nearby) {
  const count = nearby ? (mobile ? 62 : 160) : (mobile ? 3700 : 9200)
  const positions = new Float32Array(count*3)
  const seeds = new Float32Array(count)
  let seed = 724
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i=0; i<count; i++) {
    const x = random()-.5, y = random()-.5
    positions[3*i] = x*(nearby ? 11 : 2.7)
    positions[3*i+1] = nearby ? y*8+2 : (i%3 ? y*1.85+.32 : y*.31+x*.56+.32)
    positions[3*i+2] = nearby ? random()*15-2 : -1
    seeds[i] = random()
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(positions,3))
  geometry.setAttribute('seed',new BufferAttribute(seeds,1))
  const points = new Points(geometry,new ShaderMaterial({
    transparent:true, depthWrite:false, blending:AdditiveBlending,
    defines: nearby ? { MOTES: 1 } : {},
    uniforms,
    vertexShader: `
      attribute float seed;
      uniform float pixels, opacity, seconds, drift;
      varying vec3 tint;
      varying float brightness;
      void main(){
        vec3 p = position;
        #ifdef MOTES
          p.xy += vec2(drift*2.+.26*cos(seconds*.11+seed*97.), .2*sin(seed*71.+seconds*.08));
          vec4 eye = modelViewMatrix*vec4(p,1.);
          float d = -eye.z;
          gl_PointSize = pixels*(2.+clamp(17./max(.5,d),0.,13.));
          brightness = opacity * smoothstep(.4,1.7,d)*(1.-smoothstep(4.,10.,d))*.42;
          tint = vec3(.92,.76,.57);
        #else
          vec4 eye = modelViewMatrix*vec4(normalize(p)*49.,1.);
          float rare = pow(seed,36.);
          gl_PointSize = pixels*(1.8+seed*2.+rare*11.);
          brightness = opacity*(.39+.64*seed+.54*rare);
          tint = mix(vec3(.65,.79,1.),vec3(1.,.81,.6),fract(seed*413.7));
        #endif
        gl_Position = projectionMatrix*eye;
      }
    `,
    fragmentShader: `
      varying vec3 tint;
      varying float brightness;
      void main() {
        float r=length(gl_PointCoord-.5);
        #ifdef MOTES
          float a=exp(-25.*r*r);
        #else
          float a=exp(-81.*r*r)+.19*exp(-15.*r*r);
        #endif
        gl_FragColor=vec4(tint,a*brightness);
      }
    `,
  }))
  points.frustumCulled = false
  return points
}

export function nightSky(mobile, noiseMap) {
  const uniforms = {
    noiseMap: { value: noiseMap }, opacity: { value: 0 }, pixels: { value: 1 },
    center: { value: new Vector2() }, extent: { value: .4 }, exposure: { value:1 },
    seconds: { value: 0 }, drift: { value: 0 },
  }
  const dome = new Mesh(new SphereGeometry(52,24,16), new ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, side: BackSide, blending: AdditiveBlending,
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }
    `,
    fragmentShader: background,
  }))
  const far = new Group()
  far.add(dome,starLayer(mobile,uniforms,false))
  const dust = starLayer(mobile,uniforms,true)
  return {
    far, dust, center:uniforms.center.value,
    update(eye, shot, alpha, seconds, pixels, exposure) {
      const {aspect,field,p:progress} = shot
      // Infinity follows translation but stays fixed as the camera turns.
      far.position.copy(eye)
      far.visible = alpha>.001
      uniforms.center.value.set(-.194*aspect*field, (aspect <= 1 ? .285 : .315)*field)
      uniforms.extent.value = Math.min(.46,(aspect <= 1 ? .403 : .295)*aspect)
      uniforms.opacity.value = alpha
      uniforms.exposure.value = exposure
      uniforms.drift.value = progress
      uniforms.pixels.value = pixels
      uniforms.seconds.value = seconds
      dust.visible = progress < .58
    },
  }
}
