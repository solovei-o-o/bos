type Point = { x: number; y: number; time: number }

export function sheetPull(start: Point, end: Point, height: number) {
  const dx = Math.abs(end.x - start.x)
  const dy = end.y - start.y
  const horizontal = dx > 12 && dx > Math.abs(dy) * 1.25
  const offset = dy > 0 && dy >= dx * 1.25 ? dy : 0
  const threshold = Math.max(64, Math.min(120, height / 4))
  const elapsed = Math.max(1, end.time - start.time)
  const dismiss = offset >= threshold || (offset >= 44 && offset / elapsed >= 0.65)
  return { horizontal, offset, dismiss }
}
