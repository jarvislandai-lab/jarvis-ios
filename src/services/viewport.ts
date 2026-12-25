// Native iOS already resized the entire WKWebView. Do not subtract a
// keyboard height again or resize the document during accessibility zoom.
export function viewportFrame(native: boolean, height: number, viewport?: Pick<VisualViewport, 'height' | 'offsetTop' | 'scale'> | null) {
  if (native || !viewport || viewport.scale !== 1 || viewport.height <= 0) return { height, top: 0 }
  return { height: Math.min(height, viewport.height), top: Math.max(0, viewport.offsetTop) }
}

export function trackViewport(native: boolean) {
  const viewport = native ? null : window.visualViewport
  const root = document.documentElement
  let frame = 0
  const measure = () => {
    const visible = viewportFrame(native, window.innerHeight, viewport)
    root.style.setProperty('--jarvis-viewport-height', native ? '100%' : visible.height + 'px')
    root.style.setProperty('--viewport-top', visible.top + 'px')
    // With a resized iOS view, its own safe area tracks the home indicator.
    // Focus alone also occurs with hardware keyboards and must not resize it.
    const focused = document.activeElement?.matches('textarea,input,select')
    document.body.classList.toggle('jarvis-keyboard-open', !native && !!focused && visible.height < window.innerHeight)
  }
  const schedule = () => {
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(measure)
  }
  const listeners: [EventTarget, string][] = [[window, 'resize'], [window, 'orientationchange'], [document, 'focusin'], [document, 'focusout']]
  if (viewport) listeners.push([viewport, 'resize'], [viewport, 'scroll'])
  listeners.forEach(([target, name]) => target.addEventListener(name, schedule))
  measure()
  return () => {
    cancelAnimationFrame(frame)
    listeners.forEach(([target, name]) => target.removeEventListener(name, schedule))
    root.style.removeProperty('--jarvis-viewport-height')
    root.style.removeProperty('--viewport-top')
    document.body.classList.remove('jarvis-keyboard-open')
  }
}
