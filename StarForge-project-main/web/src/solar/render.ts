import { WebGLRenderer, Scene, OrthographicCamera } from 'three'
import { createSun } from '../journey/sun'
import { cameraStep, drawingSize, FRAME_RADIUS, orbitPosition } from './surface'

type Controls = {
  yaw: number, pitch: number, zoom: number, paused: boolean, reduced: boolean,
  dragging: boolean, locked: boolean, invalidate?: () => void
}

// A separate route, with a camera independent of the Journey scroll timeline.
// Rendering on demand keeps a paused or annotated disk completely still.
export function mount(canvas: HTMLCanvasElement, target: Controls, status: (ok: boolean) => void) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: false, powerPreference: 'low-power' })
  if (!context) return
  const renderer = new WebGLRenderer({ canvas, context, alpha: true })
  const scene = new Scene()
  const r = FRAME_RADIUS
  const camera = new OrthographicCamera(-r, r, r, -r, .1, 12)
  const coarse = matchMedia('(pointer: coarse)').matches
  let ready = false, active = false, disposed = false, failed = false
  let previous = 0, frame = 0, pixels = 1, rotation = 0
  const view = { yaw: 0, pitch: 0, zoom: 1 }

  function request() {
    if (!disposed && !failed && active && ready && !document.hidden && !frame) {
      frame = requestAnimationFrame(draw)
    }
  }
  function stop() {
    cancelAnimationFrame(frame)
    frame = previous = 0
  }
  function fail() {
    failed = true
    stop()
    canvas.style.opacity = '0'
    if (!disposed) status(false)
  }
  const solar = createSun({
    coarse, onError: fail,
    onReady: () => { ready = true; request() },
  })
  scene.add(solar.group)
  function draw(t: number) {
    frame = 0
    if (failed || disposed || !active || document.hidden) return
    if (previous && t - previous < (coarse ? 32 : 16)) { request(); return }
    const dt = previous ? Math.min(.065, (t - previous) / 1000) : .016
    previous = t
    cameraStep(view, target, dt, target.reduced || target.locked)
    if (target.locked) rotation = 0
    else if (!target.paused && !target.dragging) rotation += dt * .031
    solar.settings.rotation = rotation
    solar.settings.animationIntensity = target.paused || target.locked ? 0 : 1
    solar.settings.flareIntensity = target.locked ? 0 : 1
    solar.update(dt, pixels)
    camera.position.fromArray(orbitPosition(view))
    camera.lookAt(0, 0, 0)
    if (camera.zoom !== view.zoom) {
      camera.zoom = view.zoom
      camera.updateProjectionMatrix()
    }
    renderer.render(scene, camera)
    if (canvas.style.opacity !== '1') {
      canvas.style.opacity = '1'
      status(true)
    }
    if ((!target.locked && !target.paused) || view.yaw !== target.yaw ||
        view.pitch !== target.pitch || view.zoom !== target.zoom) request()
  }
  target.invalidate = request
  const resize = new ResizeObserver(() => {
    if (!canvas.clientWidth) return
    const n = drawingSize(canvas.clientWidth * Math.min(devicePixelRatio, coarse ? 1.35 : 2), coarse)
    pixels = n / canvas.clientWidth
    renderer.setSize(n, n, false)
    request()
  })
  resize.observe(canvas)
  const observer = new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting
    if (active) request()
    else stop()
  })
  observer.observe(canvas)
  function visibility() { if (document.hidden) stop(); else request() }
  document.addEventListener('visibilitychange', visibility)
  canvas.addEventListener('webglcontextlost', fail)
  return () => {
    disposed = true
    delete target.invalidate
    stop()
    resize.disconnect()
    observer.disconnect()
    document.removeEventListener('visibilitychange', visibility)
    canvas.removeEventListener('webglcontextlost', fail)
    solar.dispose()
    renderer.dispose()
  }
}
