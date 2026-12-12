// Screen-space framing at the start of the existing flight. Lens shift keeps
// the sphere circular even at the edge of a wide or portrait viewport.
export function openingPose(width, height, fov, scale, zoom = 1) {
  const compact = (width < 740 || width / height <= .8) && !(height <= 540 && width > height)
  const diameter = compact ? Math.min(width * 1.02, height * .51) : Math.min(width * .535, height * .884)
  const radians = fov * Math.PI / 180
  const focal = height / (2 * Math.tan(radians / 2))
  return {
    distance: scale * Math.hypot(1, 2 * focal / (diameter * zoom)),
    shiftX: width * (compact ? -.09 : -.28),
    shiftY: height * (compact ? .25 : -.01),
  }
}

export function openingMotion() {
  let x = 0, y = 0, zoom = .932
  let pointerX = 0, pointerY = 0
  return {
    point(horizontal, vertical) {
      pointerX = Math.max(-1, Math.min(1, horizontal))
      pointerY = Math.max(-1, Math.min(1, vertical))
    },
    step(dt, magnification) {
      const blend = 1 - Math.exp(-Math.min(dt, .06) * 3.7)
      x += (pointerX - x) * blend
      y += (pointerY - y) * blend
      zoom += (magnification - zoom) * blend
      return { x, y, zoom }
    },
  }
}
