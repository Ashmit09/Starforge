import {
  AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, DoubleSide, Group,
  Mesh, MirroredRepeatWrapping, Points, RepeatWrapping, ShaderMaterial, SphereGeometry, TextureLoader,
} from 'three'
import {
  filamentFragment, filamentVertex, haloFragment, haloVertex, limit,
  prominenceBuffers, sparkFragment, sparkVertex, surfaceFragment, surfaceVertex,
} from '../solar/surface.js'

function pathGeometry(batch) {
  const geometry = new BufferGeometry()
  for (const [name, size] of [['position',3], ['path',4], ['seed',1], ['bearing',1]]) {
    geometry.setAttribute(name, new BufferAttribute(new Float32Array(batch[name]), size))
  }
  if (batch.index) geometry.setIndex(batch.index)
  return geometry
}

// The caller owns the camera and render loop. Settings are mutable for use as
// tween targets. Only the inner group spins, keeping external map anchors stable.
export function createSun({ coarse = false, onReady, onError, loader = new TextureLoader() } = {}) {
  const group = new Group()
  const body = new Group()
  group.add(body)
  group.visible = false
  const settings = { rotation: 0, scale: 1, animationIntensity: 1, flareIntensity: 1 }
  let disposed = false
  let elapsed = 0
  const texture = loader.load('/plasma.png', () => {
    if (disposed) return
    group.visible = true
    onReady?.()
  }, undefined, error => { if (!disposed) onError?.(error) })
  texture.wrapS = RepeatWrapping
  texture.wrapT = MirroredRepeatWrapping
  const uniforms = {
    plasma: { value: texture }, seconds: { value: 0 },
    activity: { value: 1 }, pixels: { value: 1 },
  }
  const sphere = new SphereGeometry(1, coarse ? 80 : 128, coarse ? 52 : 88)
  const { ribbons, sparks } = prominenceBuffers(coarse)
  const glow = { transparent: true, blending: AdditiveBlending, depthWrite: false }
  function layer(geometry, vertexShader, fragmentShader, options, Type = Mesh) {
    const material = new ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...options })
    const mesh = new Type(geometry, material)
    // The paths and corona expand outside their CPU-side bounds in the vertex shader.
    mesh.frustumCulled = false
    body.add(mesh)
    return material
  }
  layer(sphere, surfaceVertex, surfaceFragment, {})
  layer(sphere, haloVertex, haloFragment, { ...glow, side: BackSide })
  const filament = layer(pathGeometry(ribbons), filamentVertex, filamentFragment, { ...glow, side: DoubleSide })
  filament.forceSinglePass = true
  layer(pathGeometry(sparks), sparkVertex, sparkFragment, glow, Points)

  function update(dt, pixels = 1, replayTime) {
    if (disposed) return
    elapsed = replayTime ?? elapsed + limit(dt, 0, .1) * limit(settings.animationIntensity, 0, 3)
    body.rotation.y = settings.rotation
    group.scale.setScalar(limit(settings.scale, .05, 8))
    uniforms.seconds.value = elapsed
    uniforms.activity.value = limit(settings.flareIntensity, 0, 2)
    uniforms.pixels.value = pixels
  }

  function dispose() {
    if (disposed) return
    disposed = true
    group.removeFromParent()
    const geometries = new Set()
    for (const node of body.children) {
      geometries.add(node.geometry)
      node.material.dispose()
    }
    geometries.forEach(geometry => geometry.dispose())
    texture.dispose()
  }
  return { group, settings, update, dispose }
}
