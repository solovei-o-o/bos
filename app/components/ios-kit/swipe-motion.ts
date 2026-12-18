export type SwipeStep = 'previous' | 'next'
export type LayoutDirection = 'ltr' | 'rtl'

type Position = {x: number; y: number}
type SwipeMotion = {
  start: Position
  startedAt: number
  // Once scrolling or selection wins, later movement must not turn it into navigation.
  rejected: boolean
}

const browserEdge = 24
const movementSlop = 12
const minimumTravel = 48
const maximumDuration = 700
const horizontalBias = 1.65

export function startSwipe(start: Position, viewportWidth: number, at: number): SwipeMotion | null {
  if (start.x < browserEdge || start.x > viewportWidth - browserEdge) return null
  return {start, startedAt: at, rejected: false}
}

export function updateSwipe(motion: SwipeMotion, point: Position, at: number): void {
  const travelX = Math.abs(point.x - motion.start.x)
  const travelY = Math.abs(point.y - motion.start.y)
  if (at - motion.startedAt > maximumDuration ||
      (travelY >= movementSlop && travelX < travelY * horizontalBias)) {
    motion.rejected = true
  }
}

export function finishSwipe(motion: SwipeMotion, end: Position, at: number, direction: LayoutDirection): SwipeStep | null {
  updateSwipe(motion, end, at)
  const delta = end.x - motion.start.x
  if (motion.rejected || Math.abs(delta) < minimumTravel) return null
  return (direction === 'rtl' ? delta > 0 : delta < 0) ? 'next' : 'previous'
}
