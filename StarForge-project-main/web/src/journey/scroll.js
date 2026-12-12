import { useEffect, useState } from 'react'

export function useMotionPreference() {
  const [reduced, setReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)')
    const change = event => setReduced(event.matches)
    media.addEventListener('change', change)
    return () => media.removeEventListener('change', change)
  }, [])
  return reduced
}

export function useJourneyScroll(flight, motion, timeline) {
  useEffect(() => {
    const root = flight.current
    if (!root || !motion) return
    const anchors = Array.from(root.querySelectorAll('[data-flight]'))
    const track = () => {
      const start = parseFloat(getComputedStyle(anchors[0]).scrollMarginTop) || 0
      const i = Math.max(0, anchors.findLastIndex(anchor => anchor.getBoundingClientRect().top <= start))
      const chapter = anchors[i]
      const progress = (start - chapter.getBoundingClientRect().top) / chapter.offsetHeight
      timeline.current = i + Math.max(0, Math.min(1, progress))
    }
    track()
    // Native scroll also handles browser find, accessibility jumps and the touch path.
    window.addEventListener('scroll', track, { passive: true })
    window.addEventListener('resize', track)
    let disposed = false
    let cleanup = () => {}
    Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('lenis')])
      .then(([{ gsap }, { ScrollTrigger }, { default: Lenis }]) => {
        if (disposed) return
        gsap.registerPlugin(ScrollTrigger)
        const touch = matchMedia('(pointer: coarse)').matches
        const lenis = touch ? null : new Lenis({ autoRaf: false, lerp: .13 })
        const update = () => ScrollTrigger.update()
        const tick = time => lenis?.raf(time * 1000)
        lenis?.on('scroll', update)
        if (lenis) gsap.ticker.add(tick)
        let trigger
        cleanup = () => {
          trigger?.kill()
          gsap.ticker.remove(tick)
          lenis?.destroy()
        }
        trigger = ScrollTrigger.create({
          trigger: root, start: 'top top', end: 'bottom bottom',
          onUpdate: track, onRefresh: track,
        })
      }).catch(() => {
        // The native scroll path remains active when the optional enhancement fails.
      })
    return () => {
      disposed = true
      window.removeEventListener('scroll', track)
      window.removeEventListener('resize', track)
      cleanup()
    }
  }, [flight, motion, timeline])
}
