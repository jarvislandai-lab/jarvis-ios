export type DrawerGesture = {
  startX: number; startTime: number; endX: number; endTime: number
  dy?: number; width?: number; velocity?: number
}

export function horizontal(dx: number, dy: number) {
  return Math.abs(dx) >= 10 && Math.abs(dx) > Math.abs(dy) * 1.35
}

export function drawerProgress(open: boolean, dx: number, width: number) {
  const position = Number(open) + dx / Math.max(1, width)
  const edge = Math.min(1, Math.max(0, position))
  return edge + .045 * Math.tanh((position - edge) * 5)
}

function crossesThreshold(g: DrawerGesture, direction: 1 | -1) {
  const dx = g.endX - g.startX
  if (!horizontal(dx, g.dy ?? 0) || dx * direction <= 0) return false
  const velocity = (g.velocity ?? dx / Math.max(1, g.endTime - g.startTime)) * direction
  if (Math.abs(velocity) >= .5) return velocity > 0
  return dx * direction >= (g.width ?? 300) * .28
}

export const shouldOpenDrawer = (g: DrawerGesture) => g.startX <= 28 && crossesThreshold(g, 1)
export const shouldCloseDrawer = (g: DrawerGesture) => crossesThreshold(g, -1)
