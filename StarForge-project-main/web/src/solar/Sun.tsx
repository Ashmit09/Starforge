import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Minus, Plus, RotateCcw } from 'lucide-react'
import { useMotionPreference } from '../journey/scroll'
import { FRAME_RADIUS, limit, MAX_PITCH, ZOOM_MIN, ZOOM_MAX } from './surface'

type Region = { lat: number, lon: number, region: number }
type Props = { regions?: Region[], selected?: number, onPick?: (n: number) => void, locked?: boolean }

export default function Sun({ regions = [], selected, onPick, locked = regions.length > 0 }: Props) {
  const disk = useRef<HTMLCanvasElement>(null)
  const reduced = useMotionPreference()
  const [paused, pause] = useState(reduced)
  const [zoom, setZoom] = useState(1)
  const [state, setState] = useState<'loading' | 'ready' | 'fallback'>('loading')
  const last = useRef<{ id: number, x: number, y: number } | null>(null)
  const camera = useRef({
    paused, reduced, locked, dragging: false, yaw: 0, pitch: 0, zoom: 1,
    invalidate: undefined as undefined | (() => void),
  })
  const interactive = !locked && state === 'ready'
  useEffect(() => { if (reduced) pause(true) }, [reduced])
  useEffect(() => {
    const c = camera.current
    Object.assign(c, { paused, reduced, locked, zoom: locked ? 1 : zoom })
    if (locked) { c.yaw = c.pitch = 0; c.dragging = false; last.current = null }
    c.invalidate?.()
  }, [paused, locked, zoom, reduced])
  useEffect(() => {
    let disposed = false
    let clean: (() => void) | undefined
    const status = (ok: boolean) => { if (!disposed) setState(ok ? 'ready' : 'fallback') }
    import('./render').then(({ mount }) => {
      if (disposed) return
      clean = mount(disk.current!, camera.current, status)
      if (!clean) status(false)
    }).catch(() => status(false))
    return () => { disposed = true; clean?.() }
  }, [])

  function orbit(dx: number, dy: number) {
    const c = camera.current
    c.yaw -= dx
    c.pitch = limit(c.pitch + dy, -MAX_PITCH, MAX_PITCH)
    c.invalidate?.()
  }
  function changeZoom(step: number) {
    setZoom(z => limit(Math.round((z + step) * 100) / 100, ZOOM_MIN, ZOOM_MAX))
  }
  function reset() {
    const c = camera.current
    c.yaw = c.pitch = 0
    setZoom(1)
    c.invalidate?.()
  }

  return <div className="sun-stage">
    <div className="sun-body" style={{
      transform: 'scale(' + (interactive ? 1 : zoom) + ')',
      transition: reduced ? 'none' : undefined,
      cursor: interactive ? undefined : 'default',
    }} tabIndex={interactive ? 0 : undefined} role={interactive ? 'group' : undefined}
    aria-label={interactive ? 'Illustrative Sun. Drag or use arrow keys to orbit, plus and minus to zoom, Home to reset.' : undefined}
    onKeyDown={e => {
      if (!interactive) return
      switch (e.key) {
        case 'ArrowLeft': orbit(-.17, 0); break
        case 'ArrowRight': orbit(.17, 0); break
        case 'ArrowUp': orbit(0, -.15); break
        case 'ArrowDown': orbit(0, .15); break
        case '+': case '=': changeZoom(.1); break
        case '-': changeZoom(-.1); break
        case 'Home': reset(); break
        default: return
      }
      e.preventDefault()
    }}
    onPointerDown={e => {
      if (!interactive || !e.isPrimary || e.button !== 0) return
      last.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
      camera.current.dragging = true
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={e => {
      const prev = last.current
      if (!interactive || !prev || prev.id !== e.pointerId) return
      const speed = 3 / Math.max(1, e.currentTarget.clientWidth * zoom)
      orbit((e.clientX - prev.x) * speed, (e.clientY - prev.y) * speed)
      prev.x = e.clientX
      prev.y = e.clientY
    }}
    onLostPointerCapture={() => { last.current = null; camera.current.dragging = false }}>
      <div className="disk" hidden={state === 'ready'} />
      <canvas ref={disk} className="corona" aria-label="Procedural illustration of the Sun"
        style={{ opacity: 0, width: FRAME_RADIUS * 100 + '%', height: FRAME_RADIUS * 100 + '%',
          left: (1 - FRAME_RADIUS) * 50 + '%', top: (1 - FRAME_RADIUS) * 50 + '%' }} />
      {regions.map(r => <button key={r.region} className="pin" aria-pressed={selected === r.region}
        style={{ left: (50 + 49*Math.cos(r.lat*Math.PI/180)*Math.sin(r.lon*Math.PI/180))+'%', top: (50-49*Math.sin(r.lat*Math.PI/180))+'%' }}
        onClick={() => onPick?.(r.region)} aria-label={'Select region '+r.region}><span>{r.region}</span></button>)}
    </div>
    <div className="sun-controls">
      <span role="status">{locked ? 'Approx. map' : state === 'fallback' ? 'Static Sun' : state === 'loading' ? 'Loading Sun' : 'Illustration'}</span>
      {interactive && <button aria-label={paused ? 'Start rotation' : 'Pause rotation'} onClick={() => pause(!paused)}>{paused ? <Play/> : <Pause/>}</button>}
      <button aria-label="Zoom out" disabled={zoom <= ZOOM_MIN} onClick={() => changeZoom(-.1)}><Minus/></button>
      <button aria-label="Zoom in" disabled={zoom >= ZOOM_MAX} onClick={() => changeZoom(.1)}><Plus/></button>
      <button aria-label="Reset camera" onClick={reset}><RotateCcw/></button>
    </div>
  </div>
}
