import {
  LinearFilter, LinearMipmapLinearFilter, Mesh, OrthographicCamera, RepeatWrapping,
  Scene, ShaderMaterial, SphereGeometry, SRGBColorSpace, TextureLoader, Vector3, WebGLRenderer,
} from 'three'

// Presentation lighting in view space. The sun direction and time are artistic,
// independent of the observed scales and the forecast.
const vertexShader = `
  varying vec2 tex;
  varying vec3 viewNormal;
  void main() {
    tex = uv;
    viewNormal = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`
const fragmentShader = `
  varying vec2 tex;
  varying vec3 viewNormal;
  uniform sampler2D surface, clouds;
  uniform vec3 sunlight;
  uniform float drift;

  void main() {
    vec3 n = normalize(viewNormal);
    float cosine = dot(n, sunlight);
    float day = smoothstep(-.13, .18, cosine);
    float diffuse = max(cosine, 0.);
    vec3 ground = texture2D(surface, tex).rgb;
    float water = smoothstep(.008, .075, ground.b - max(ground.r, ground.g));
    vec2 wind = tex - vec2(drift, 0.);
    float cloud = texture2D(clouds, wind).r;
    float shadow = texture2D(clouds, wind - vec2(.00060, .00072)).r;
    float cover = smoothstep(.045, .985, cloud);

    // Skylight and a broad ocean reflection, attenuated by cloud cover.
    vec3 light = mix(vec3(.64,.77,1.), vec3(1.,.97,.92), diffuse);
    vec3 albedo = ground * vec3(.95,1.,1.06) + water * vec3(.001,.009,.038);
    float glint = pow(max(dot(n, normalize(sunlight + vec3(0.,0.,1.))), 0.), 72.);
    albedo += water * glint * vec3(.135,.162,.20);
    albedo *= 1. - .51 * shadow;
    vec3 layer = mix(albedo, vec3(.89,.945,1.) * (.55+.45*cloud), cover);
    vec3 color = layer * (.008 + day * (.065+diffuse*1.04)) * light;
    color += vec3(.001,.002,.006) + day * vec3(.001,.006,.016);

    // Thin atmospheric limb with a warmer terminator.
    float rim = 1. - max(n.z,0.);
    color += vec3(.065,.34,1.) * (.05+.95*day) * pow(rim, 4.5);
    color += vec3(.54,.82,1.) * day * pow(rim, 13.);
    color += vec3(.11,.036,.006) * exp(-abs(cosine)*18.) * (.19+cover);
    gl_FragColor = vec4(color, 1.);
    #include <colorspace_fragment>
  }
`

export function mountEarth(canvas, onReady, onFailure) {
  const context = canvas.getContext('webgl2', {alpha:true, antialias:false})
  if (!context) throw new Error('WebGL2 unavailable')
  const renderer = new WebGLRenderer({canvas, context, alpha:true})
  if (renderer.capabilities.maxTextureSize < 4096) {
    renderer.dispose()
    throw new Error('Insufficient texture resolution')
  }
  const scene = new Scene()
  const camera = new OrthographicCamera(-1,1,1,-1,.1,5)
  camera.position.z = 3
  const geometry = new SphereGeometry(1,192,128)
  const uniforms = {
    surface:{value:null}, clouds:{value:null},
    sunlight:{value:new Vector3()}, drift:{value:0},
  }
  const material = new ShaderMaterial({uniforms, vertexShader, fragmentShader})
  const earth = new Mesh(geometry, material)
  earth.rotation.order = 'ZXY'
  scene.add(earth)

  let disposed=false, visible=false, paused=false, loaded=false, frame=0
  let seconds=0, previous=0, first=true, size=0
  const loader = new TextureLoader()
  const capabilities = renderer.capabilities
  const filtering = Math.min(capabilities.getMaxAnisotropy(), 4)
  const pixelSize = () => Math.min(2200, Math.ceil(canvas.getBoundingClientRect().width * Math.min(devicePixelRatio, 3)))
  const high = capabilities.maxTextureSize >= 6144 && pixelSize()>1250 && canvas.clientWidth>600 && !navigator.connection?.saveData
  const frameInterval = 1000/30

  function draw() {
    earth.rotation.set(.33, -1.83 + seconds*.029, -.16)
    uniforms.drift.value = seconds*.00036
    uniforms.sunlight.value.set(-.78,.57+.045*Math.sin(seconds*.08),.25+.05*Math.sin(seconds*.064)).normalize()
    renderer.render(scene,camera)
    if (first) { first=false; onReady() }
  }

  function tick(now) {
    frame=requestAnimationFrame(tick)
    if (!previous) previous=now
    const elapsed=now-previous
    if (elapsed < frameInterval-.6) return
    previous=now
    seconds+=Math.min(elapsed,100)/1000
    draw()
  }

  function sync() {
    cancelAnimationFrame(frame)
    previous=0
    if (disposed || !visible || !loaded || document.hidden) return
    const pixels=pixelSize()
    if (!pixels) return
    if (size!==pixels) {
      size=pixels
      renderer.setSize(size,size,false)
    }
    // Skip fragments clipped by the hero, especially below the mobile horizon.
    const rect=canvas.getBoundingClientRect()
    if (stage) {
      const clip=stage.getBoundingClientRect()
      const ratio=size/rect.width
      const bottom=Math.max(0,Math.floor((rect.bottom-clip.bottom)*ratio))
      const top=Math.min(size,Math.ceil((rect.bottom-clip.top)*ratio))
      const right=Math.min(size,Math.ceil((clip.right-rect.left)*ratio))
      renderer.setScissor(0,bottom,right,top-bottom)
      renderer.setScissorTest(true)
    }
    draw()
    if (!paused) frame=requestAnimationFrame(tick)
  }

  const resize = new ResizeObserver(sync)
  resize.observe(canvas)
  const stage=canvas.closest('.earth-stage')
  if(stage) resize.observe(stage)
  const observer = new IntersectionObserver(([entry])=>{visible=entry.isIntersecting; sync()})
  observer.observe(canvas)
  document.addEventListener('visibilitychange',sync)
  window.addEventListener('resize',sync)
  canvas.addEventListener('webglcontextlost',onFailure)
  renderer.debug.onShaderError = onFailure

  async function texture(name,width) {
    const map=await loader.loadAsync('/impact/'+name+'-'+width+'.webp')
    if (disposed) {map.dispose();return}
    if (name==='surface') map.colorSpace=SRGBColorSpace
    map.anisotropy=filtering
    map.wrapS=RepeatWrapping
    map.minFilter=LinearMipmapLinearFilter
    map.magFilter=LinearFilter
    uniforms[name].value=map
  }
  Promise.all([texture('surface',high?6144:4096),texture('clouds',high?4096:2048)])
    .then(()=>{if(!disposed){loaded=true;sync()}})
    .catch(()=>{if(!disposed)onFailure()})

  return {
    pause(value) {paused=value;sync()},
    dispose() {
      disposed=true
      cancelAnimationFrame(frame)
      resize.disconnect()
      observer.disconnect()
      document.removeEventListener('visibilitychange',sync)
      window.removeEventListener('resize',sync)
      canvas.removeEventListener('webglcontextlost',onFailure)
      uniforms.surface.value?.dispose()
      uniforms.clouds.value?.dispose()
      material.dispose()
      geometry.dispose()
      renderer.dispose()
    },
  }
}
