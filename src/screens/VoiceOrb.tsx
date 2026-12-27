import { useEffect, useRef, type MutableRefObject } from 'react'
import type { Phase } from '../services/voice'

export type OrbSignal = { level: number; pulse: number }
type Look = { colors: [string, string, string]; speed: number; wobble: number; drops: number }
const look = (colors: Look['colors'], speed: number, wobble: number, drops = 0): Look => ({ colors, speed, wobble, drops })
const calm = look(['#2f7bff', '#38d5ff', '#5b4bff'], 0.45, 0.045)
const LOOKS: Record<Phase | 'idle', Look> = {
  idle: calm, starting: calm,
  listening: look(['#38d5ff', '#2f7bff', '#5b4bff'], 0.9, 0.055),
  thinking: look(['#a855f7', '#6366f1', '#ec4899'], 1.7, 0.07, 6),
  speaking: look(['#6ea8ff', '#c084fc', '#f472b6'], 1.1, 0.07, 3),
  reconnecting: look(['#f59e0b', '#8b5cf6', '#4f7cff'], 0.5, 0.04, 2),
  muted: look(['#64748b', '#475569', '#334155'], 0.15, 0.02),
  paused: look(['#64748b', '#6366f1', '#334155'], 0.2, 0.025),
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const palette = new Map(Object.values(LOOKS).map(look=>[look,look.colors.map(rgb)]))

export function VoiceOrb({ phase, signal, size }: { phase: Phase | 'idle'; signal?: MutableRefObject<OrbSignal>; size: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const redraw = useRef<()=>void>(()=>{})
  useEffect(()=>redraw.current(),[phase])
  const phaseRef = useRef(phase); phaseRef.current = phase

  useEffect(() => {
    const el = canvas.current, g = el?.getContext('2d')
    if (!el || !g) return
    const dpr = Math.min(window.devicePixelRatio || 1, 3)
    el.width = el.height = size * dpr
    g.scale(dpr, dpr)
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
    const c = size / 2, R = size * 0.32
    let visible=true, listening=0, thinking=0
    const first = LOOKS[phaseRef.current]
    const colors = first.colors.map(rgb)
    let { speed, wobble } = first, t = 0, level = 0, pulse = 0, last = 0, frame = 0
    const paint = (i: number, alpha: number) => `rgba(${colors[i].map(Math.round).join()},${alpha})`

    // One ribbon of light: a tilted, rippling ring whose thickness swells on one side, giving the crescent look.
    const ribbon = (radius: number, i: number, amount: number) => {
      const spin = t * (0.5 + i * 0.19) * (i % 2 ? -1 : 1) + i * 1.9
      const cosSpin=Math.cos(spin), sinSpin=Math.sin(spin)
      const tilt = 0.62 + 0.3 * Math.sin(t * 0.55 + i * 2.2)
      const width = radius * (0.11 + i * 0.012 + level * 0.12)
      const point = (k: number, inset: number) => {
        const a = (k / 90) * Math.PI * 2
        const wave = 1 + Math.sin(a * 2 + t * 1.6 + i) * amount + Math.sin(a * 3 - t * 2.1 + i * 2) * amount * 0.6
        const r = radius * wave - inset * Math.pow((1 + Math.cos(a - 0.6)) / 2, 2)
        const x = Math.cos(a) * r, y = Math.sin(a) * r * (1 - (1 - tilt) * (i ? 1 : 0.1))
        return [c + x * cosSpin - y * sinSpin, c + x * sinSpin + y * cosSpin] as const
      }
      g.beginPath()
      for (let k = 0; k <= 90; k++) g.lineTo(...point(k, 0))
      for (let k = 90; k >= 0; k--) g.lineTo(...point(k, width))
      g.closePath()
      const [x1, y1] = point(8, 0), [x2, y2] = point(53, 0)
      const gradient = g.createLinearGradient(x1, y1, x2, y2)
      gradient.addColorStop(0, 'rgba(235,250,255,.95)'); gradient.addColorStop(0.28, paint(i % 3, 0.85)); gradient.addColorStop(1, paint((i + 1) % 3, 0.04))
      g.fillStyle = gradient; g.shadowColor = paint(i % 3, 0.9); g.shadowBlur = size * 0.045; g.fill()
    }

    const draw = (now: number) => {
      const staticFrame = reduced.matches || document.documentElement.dataset.reduce === 'true'
      if (document.hidden || !visible) return
      if (!staticFrame) frame = requestAnimationFrame(draw)
      const dt = Math.min((now - last) / 1000, 0.05)
      if (!staticFrame && dt < .005) return
      last = now
      const state = phaseRef.current, target = LOOKS[state], still = staticFrame
      const mic = state === 'listening' ? signal?.current.level ?? 0 : 0
      const blend=(rate:number)=>still?1:1-Math.exp(-rate*dt)
      listening += (Number(state==='listening')-listening)*blend(7)
      thinking += (Number(state==='thinking'||state==='reconnecting')-thinking)*blend(7)
      level += (mic-level)*blend(mic>level?23:6)
      if(signal?.current.pulse){pulse=Math.min(1,pulse+signal.current.pulse);signal.current.pulse=0}
      pulse *= Math.exp(-6*dt)
      speed += (target.speed-speed)*blend(4)
      wobble += (target.wobble-wobble)*blend(4)
      palette.get(target)?.forEach((color,i)=>color.forEach((v,j)=>{colors[i][j]+=(v-colors[i][j])*blend(5)}))
      if (!still) t += dt * speed * 1.4
      const breath=still?0:Math.sin(t*.9)
      const energy=still?0:Math.min(1,level+pulse*(.65+.25*Math.sin(t*17)))
      const amount = still ? 0.01 : wobble * 0.6 + energy * 0.08
      const radius = R * (1 + breath * .027 + listening*.045 + energy * 0.13)

      g.clearRect(0, 0, size, size)
      g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0
      const halo = g.createRadialGradient(c, c, radius * 0.6, c, c, c)
      halo.addColorStop(0, paint(0, 0.32 + breath*.065 + energy * 0.25)); halo.addColorStop(.55,paint(2,.12-breath*.05)); halo.addColorStop(1, paint(0, 0))
      g.fillStyle = halo; g.fillRect(0, 0, size, size)
      const body = g.createRadialGradient(c, c, 0, c, c, radius)
      body.addColorStop(0, 'rgba(2,6,23,.96)'); body.addColorStop(0.7, 'rgba(5,14,52,.9)'); body.addColorStop(1, paint(0, 0.42))
      g.fillStyle = body; g.beginPath(); g.arc(c, c, radius, 0, Math.PI * 2); g.fill()

      // A restrained moving specular glint gives the dark core a glass-like depth.
      const glintX = c - radius * (0.24 + Math.cos(t * 0.31) * 0.08)
      const glintY = c - radius * 0.48
      const specular = g.createRadialGradient(glintX, glintY, 0, glintX, glintY, radius * 0.62)
      specular.addColorStop(0, `rgba(224,248,255,${still ? 0.17 : 0.2 + Math.sin(t * 0.7) * 0.035})`)
      specular.addColorStop(1, 'rgba(150,215,255,0)')
      g.fillStyle = specular; g.beginPath(); g.arc(c, c, radius, 0, Math.PI * 2); g.fill()

      g.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 4; i++) ribbon(radius * (1 - i * 0.035), i, amount)

      g.shadowBlur=0
      const glimmer=t*.8
      const x=c+Math.cos(glimmer)*radius*.91, y=c+Math.sin(glimmer)*radius*.91
      const spark=g.createRadialGradient(x,y,0,x,y,radius*.35)
      spark.addColorStop(0,paint(1,.44+thinking*.55))
      spark.addColorStop(1,paint(2,0))
      g.fillStyle=spark;g.fillRect(x-radius*.36,y-radius*.36,radius*.72,radius*.72)
      // Thinking: comets circle the sphere so it is clear JARVIS is working.
      if (thinking>.01) {
        for (let i = 0; i < 2; i++) {
          const head = (still ? 0 : t * 1.5) + i * Math.PI
          for (let k = 0; k < 16; k++) {
            const a = head - k * 0.07
            g.beginPath(); g.arc(c + Math.cos(a) * radius * 1.24, c + Math.sin(a) * radius * 1.24, size * 0.011 * (1 - k / 18), 0, Math.PI * 2)
            g.fillStyle = paint(i, thinking*(1 - k / 16)); g.fill()
          }
        }
      }
      // Speaking: rings travel outward with each word.
      if (state === 'speaking' && !still) for (let i = 0; i < 3; i++) {
        const age = (t * 0.45 + i / 3) % 1
        g.beginPath(); g.arc(c, c, radius * (1.05 + age * 0.6), 0, Math.PI * 2)
        g.strokeStyle = paint(i, (1 - age) * (0.18 + pulse * 0.4)); g.lineWidth = 1.5; g.shadowBlur = 0; g.stroke()
      }
    }
    frame = requestAnimationFrame(draw)
    const restart=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
    redraw.current=restart
    const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;restart()})
    visibility.observe(el)
    document.addEventListener('visibilitychange',restart)
    const observer=new MutationObserver(restart)
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-reduce']})
    const sizeObserver=new ResizeObserver(restart)
    sizeObserver.observe(el)
    reduced.addEventListener('change',restart)
    return ()=>{visibility.disconnect();document.removeEventListener('visibilitychange',restart);observer.disconnect();sizeObserver.disconnect();reduced.removeEventListener('change',restart);cancelAnimationFrame(frame)}
  }, [size,signal])

  return <canvas ref={canvas} className="voice-blob" style={{ width: size, height: size }} aria-hidden="true" />
}
