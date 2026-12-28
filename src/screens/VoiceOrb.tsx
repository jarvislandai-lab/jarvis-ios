import {defaultOrb} from '../services/preferences'
import { createContext, useContext, useEffect, useRef, type MutableRefObject } from 'react'
import type { Phase } from '../services/voice'

export const OrbContext=createContext(defaultOrb)
export type OrbSignal = { level: number; pulse: number }
type Look = { colors: [string, string, string]; speed: number; wobble: number; drops: number }
const look = (colors: Look['colors'], speed: number, wobble: number, drops = 0): Look => ({ colors, speed, wobble, drops })
const calm = look(['#2f7bff', '#38d5ff', '#5b4bff'], 0.76, 0.066)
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

// Each stop has its own rim, highlight and atmospheric tint.
const cycle = [
  ['#ff6826','#ffd092','#e64118'], ['#ff4189','#ffd7e6','#912de4'], calm.colors, ['#00bcd9', '#51ffdd', '#2469ff'],
  ['#795aff', '#d297ff', '#4231e9'], ['#ed398c', '#ffab97', '#942bea'],
  ['#0bafa6', '#85ffcd', '#0288e2']
].map(stop => stop.map(rgb))

export function VoiceOrb({ phase, signal, size, frozen=false }: { frozen?:boolean; phase: Phase | 'idle'; signal?: MutableRefObject<OrbSignal>; size: number }) {
  const {shape,color,fill}=useContext(OrbContext)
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
    let visible=true, listening=0, thinking=0, elapsed=0, hue=0, ambient=0
    const first = LOOKS[phaseRef.current]
    const fixed=color!=='auto'
    const tint=rgb(fixed?color:'#ff702d')
    const colors=fixed?[tint,tint.map(v=>v*.55+114),tint.map(v=>v*.6)]:cycle[0].map(v=>[...v])
    let seed=42
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    const points=Array.from({length:shape==='Classic'?0:Math.min(5400,size*19)},()=>({
      a:random()*Math.PI*2,z:random()*2-1,r:random(),noise:random()+random()+random()-1.5,w:random()
    }))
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

    let timer = 0, disposed = false
    const draw = (now: number) => {
      const staticFrame = frozen || reduced.matches || document.documentElement.dataset.reduce === 'true'
      if (disposed || document.hidden || !visible) return
      // One clock per canvas. In accessibility mode only the palette fades.
      if (frozen || (fixed && staticFrame)) frame=0
      else if (staticFrame) timer = window.setTimeout(() => { frame = requestAnimationFrame(draw) }, 125)
      else frame = requestAnimationFrame(draw)
      const dt = last ? Math.min(Math.max(0, now-last)/1000, .25) : 0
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
      const idle = state==='idle' || state==='starting'
      const active = idle || state==='listening' || state==='thinking' || state==='speaking'
      ambient += (Number(idle)-ambient)*blend(4)
      hue = (hue + dt/(still ? 7 : 3)) % cycle.length
      const index = Math.floor(hue)
      const fraction = hue-index
      const mix = fraction*fraction*(3-2*fraction)
      const tint = idle ? 1 : active ? .42 : 0
      const fade = blend(6)
      if(!fixed) palette.get(target)?.forEach((color,i)=>color.forEach((v,j)=>{
        const start = cycle[index][i][j]
        const end = cycle[(index+1)%cycle.length][i][j]
        const tone = start+(end-start)*mix
        colors[i][j] += (v+(tone-v)*tint-colors[i][j])*fade
      }))
      if (!still) {
        t += dt * speed * 1.4
        elapsed += dt
      }
      const breath = still ? 0 : Math.sin(elapsed*Math.PI/2 + .21*Math.sin(elapsed*.73))
      const energy=still?0:Math.min(1,level+pulse*(.65+.25*Math.sin(t*17)))
      const amount = still ? 0.01 : wobble * 0.6 + energy * 0.08
      // Change the visible sphere without moving the hit target or composer.
      const expansion = breath*(.045+.135*ambient) + listening*.045 + energy*.13
      const radius = R * (1 + Math.min(.19, expansion))

      g.clearRect(0, 0, size, size)
      g.globalCompositeOperation = 'source-over'; g.shadowBlur = 0
      if(shape!=='Classic'){
        const galaxy=shape==='Galaxy', sphere=shape==='Sphere'
        const r=Math.min(c*.81,radius*1.09)
        const shade=g.createRadialGradient(c,c,0,c,c,c)
        shade.addColorStop(0,'rgba(5,9,20,.68)')
        shade.addColorStop(.65,'rgba(5,9,20,.42)')
        shade.addColorStop(1,'rgba(5,9,20,0)')
        g.fillStyle=shade
        g.fillRect(0,0,size,size)
        g.globalCompositeOperation='lighter'
        const glow=g.createRadialGradient(c,c,0,c,c,c)
        glow.addColorStop(0,paint(0,galaxy?.45:.024))
        glow.addColorStop(r/c,paint(0,galaxy?.015:.07+energy*.1))
        glow.addColorStop(1,paint(0,0))
        g.fillStyle=glow
        g.fillRect(0,0,size,size)
        const tone=paint(0,1),light=paint(1,1)
        const pitch=.5+.14*Math.sin(t*.4),cp=Math.cos(pitch),sp=Math.sin(pitch)
        for(let i=0;i<points.length;i++){
          const p=points[i], inside=i<points.length*.3
          if(inside&&!fill&&!galaxy)continue
          const bright=i>points.length*.83
          const a=p.a+t*(.15+p.r*.26)*(bright?-1:1)
          let alpha=.72+.28*Math.sin(p.a*17+t*(2+p.r*3))
          let x:number,y:number
          let w=(.63+1.25*p.w**3)*Math.max(.5,size/300)
          if(galaxy){
            const d=p.r*(inside?.16:1.12)
            const b=(inside?p.a:i%2*Math.PI+8*d+p.noise*.56)-.5*t
            const u=Math.cos(b)*d,v=Math.sin(b)*d*pitch+p.z*.03
            x=u*.86+v*.51;y=v*.86-u*.51
            alpha*=1-.56*d
          }else if(sphere||inside){
            const extent=inside?.97*Math.cbrt(p.r):1
            const h=Math.sqrt(1-p.z*p.z)
            x=h*Math.cos(p.a+t*.34)*extent
            y=(p.z*cp+h*Math.sin(p.a+t*.34)*sp)*extent
            if(!fill&&x*x+y*y<.54)continue
            alpha*=inside?.32:.78
            w*=.9
          }else{
            const wave=Math.sin(3*a-t*1.8)+.66*Math.sin(5*a+t*1.32)
            let d=1+wave*(.022+energy*.036)+p.noise*(.125+energy*.07)+.015*Math.sin(p.a+t*2)
            if(shape==='Crown')d=.91+wave*.018+(.08+.21*(.5+.5*Math.cos(12*a-t*2))**4)*p.r+p.noise*.052
            if(shape==='Flares'){
              const flare=(.5+.5*Math.cos(4*a+t*2))**7
              d=.96+wave*.038+p.noise*(.06+.21*flare)
              alpha*=.6+1.5*flare;w*=1+.9*flare
            }
            alpha*=.72+(.5+.5*Math.cos(2*a-t*2.8))**5*(.5+thinking)+energy*.32
            x=Math.cos(a)*d;y=Math.sin(a)*d*.98
          }
          g.fillStyle=bright?light:tone
          g.globalAlpha=Math.min(1,alpha*(bright?1:.8))
          g.fillRect(c+r*x-w/2,c+r*y-w/2,w,w)
        }
        g.globalAlpha=1
        g.globalCompositeOperation='source-over'
        return
      }
      const halo = g.createRadialGradient(c, c, radius * 0.6, c, c, c)
      halo.addColorStop(0, paint(0, 0.36 + breath*.13 + energy * 0.25)); halo.addColorStop(.55,paint(2,.15+breath*.07)); halo.addColorStop(1, paint(0, 0))
      g.fillStyle = halo; g.fillRect(0, 0, size, size)
      const body = g.createRadialGradient(c, c, 0, c, c, radius)
      body.addColorStop(0, 'rgba(2,6,23,.96)'); body.addColorStop(.55, 'rgba(5,14,52,.92)'); body.addColorStop(.83, paint(2,.33)); body.addColorStop(1, paint(0, 0.42))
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
      // Opposing arcs follow the breathing radius with a small phase lag.
      if (!still && active) for (let i=0; i<2; i++) {
        const angle = i ? -t*1.18 : t*.85
        const orbit = radius*(1.08+.045*Math.sin(elapsed*1.6+i))
        g.beginPath()
        g.ellipse(c,c,orbit,orbit*(.7+.21*Math.sin(t*.6+i)),angle,0,Math.PI*1.38)
        g.strokeStyle=paint(i+1,.48)
        g.lineWidth=size*.003
        g.stroke()
      }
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
        g.beginPath(); g.arc(c, c, radius*1.03 + age*(c-radius*1.03-2), 0, Math.PI * 2)
        g.strokeStyle = paint(i, (1 - age) * (0.18 + pulse * 0.4)); g.lineWidth = 1.5; g.shadowBlur = 0; g.stroke()
      }
    }
    frame = requestAnimationFrame(draw)
    const cancel = () => {
      cancelAnimationFrame(frame)
      clearTimeout(timer)
    }
    const restart = () => {
      cancel()
      if (disposed || document.hidden || !visible) return
      frame=requestAnimationFrame(draw)
    }
    redraw.current=restart
    const visibility=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;restart()})
    visibility.observe(el)
    document.addEventListener('visibilitychange',restart)
    window.addEventListener('pageshow',restart)
    window.addEventListener('focus',restart)
    const observer=new MutationObserver(restart)
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-reduce']})
    const sizeObserver=new ResizeObserver(restart)
    sizeObserver.observe(el)
    reduced.addEventListener('change',restart)
    return () => {
      disposed=true
      cancel()
      visibility.disconnect()
      observer.disconnect()
      sizeObserver.disconnect()
      document.removeEventListener('visibilitychange',restart)
      window.removeEventListener('pageshow',restart)
      window.removeEventListener('focus',restart)
      reduced.removeEventListener('change',restart)
    }
  }, [size,signal,shape,color,fill,frozen])

  return <canvas ref={canvas} className="voice-blob" data-orb={shape} style={{ width: size, height: size }} aria-hidden="true" />
}
