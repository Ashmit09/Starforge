import {
  BackSide, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, RedFormat,
  RepeatWrapping, ShaderMaterial, SphereGeometry, Vector3,
} from 'three'

// Tiled noise shared by the cloud deck and the thin, disturbed ionospheric layer.
function noiseMap() {
  const data = new Uint8Array(256 * 256)
  let seed = 23
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    data[i] = seed >>> 24
  }
  const map = new DataTexture(data, 256, 256, RedFormat)
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

export const flightDeck = `
  uniform float atmosphere;
  uniform sampler2D weather;
  varying vec3 ground, eyeRay;
  float cloudNoise(vec2 p) {
    return texture2D(weather,p/256.).r;
  }
  float blanket(vec2 p) {
    vec2 drift = vec2(cloudNoise(p*.51),cloudNoise(p*.6+5.));
    p += drift*1.4;
    return .40*cloudNoise(p) + .27*cloudNoise(p*2.18) + .16*cloudNoise(p*5.1)
      + .1*cloudNoise(p*11.8) + .07*cloudNoise(p*29.);
  }
  vec3 atmosphereColor(vec3 albedo, float light, vec3 normal) {
    float grazing = 1.-clamp(dot(normal,normalize(eyeRay)),0.,1.);
    vec2 p = ground.xz*vec2(30.,44.);
    float mass = blanket(p);
    float density = smoothstep(.42,.73,mass);
    float bevel = clamp((mass - blanket(p+vec2(.085,.028)))*4.,-.28,.28);
    vec3 ice = vec3(.33,.5,.63) * (albedo.r + albedo.g)*.45;
    vec3 ocean = vec3(.012,.085,.16) + ice;
    vec3 clouds = vec3(.55,.67,.79) + (bevel + density*.23)*vec3(1.,.91,.82);
    vec3 color = mix(ocean,clouds,density) * (.48+.6*light);
    vec3 haze = mix(vec3(.13,.46,.83),vec3(.87,.91,.98),pow(grazing,12.));
    return mix(color,haze,pow(grazing,3.));
  }
`

export function createAtmosphere() {
  const uniforms = {
    atmosphere: { value: 0 }, weather: { value: noiseMap() },
    observer: { value: new Vector3() }, disturbance: { value: 0 }, phase: { value: 0 },
  }
  // The same sight line that grazes the sphere determines the glow, even during a bank.
  const sky = new Mesh(new SphereGeometry(14, 24, 16), new ShaderMaterial({
    side: BackSide, depthWrite: false, uniforms,
    vertexShader: `
      uniform vec3 observer;
      varying vec3 ray;
      void main() {
        ray = position-observer;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      uniform float atmosphere, disturbance, phase;
      uniform vec3 observer;
      uniform sampler2D weather;
      varying vec3 ray;
      void main() {
        vec3 direction = normalize(ray);
        float distance = length(observer);
        float altitude = max(0.,dot(observer,direction)+sqrt(max(0.,distance*distance-1.)));
        float dusk = smoothstep(-.8,.95,-direction.x);
        float near = 1.-smoothstep(1.3,3.6,distance);
        float fade = altitude / (.064 + .23*near);
        vec3 blue = vec3(.044,.24,.62)*exp(-fade*1.6) + vec3(.14,.51,.91)*exp(-fade*6.);
        vec3 orange = vec3(1.,.41,.14)*exp(-fade*3.);
        vec3 color = mix(blue,orange,dusk*dusk*.86);
        color += vec3(.73,.75,.74)*exp(-fade*22.);
        if (disturbance > .001) {
          vec2 uv = vec2(direction.x+.37*direction.z, altitude);
          float eddy = texture2D(weather,uv*vec2(.027,.018)+phase*.017).r;
          float band = (altitude-.165-.045*eddy) * 29.;
          float veil = texture2D(weather,uv*vec2(.21,.035)-phase*.04).r;
          color += vec3(.09,.60,.68)*disturbance * exp(-band*band)*(.25+veil*.64);
        }
        gl_FragColor = vec4(vec3(.02,.02,.031)+color*atmosphere,1.);
      }`,
  }))
  sky.renderOrder = -2
  return { sky, uniforms }
}
