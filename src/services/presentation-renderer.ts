import type PptxGenJS from 'pptxgenjs'
import type { DeckSpec, SlideSpec, SlideLayout } from './presentation.ts'
import { chartPlot } from './presentation-chart.ts'

// All geometry is measured on a 1600 × 900 artboard. Each 120 design pixels becomes
// one PowerPoint inch. A single set of measured line breaks drives both outputs.
export const themes = {
  corporate:  { bg:'101F35', ink:'F4F7FB', muted:'B6CAE0', accent:'75D6CA', panel:'1C3550', rule:'39536B', align:'left' },
  startup:    { bg:'211838', ink:'FFF7F0', muted:'D3C4EA', accent:'FFAB77', panel:'382652', rule:'645077', align:'left' },
  education:  { bg:'FAF6E9', ink:'183931', muted:'456258', accent:'006755', panel:'E4EFE3', rule:'ACBDB3', align:'center' },
  technology: { bg:'061B2C', ink:'EBF7FF', muted:'A7C9DC', accent:'58E0FA', panel:'0F334A', rule:'29536F', align:'left' },
  minimal:    { bg:'FFFFFF', ink:'171923', muted:'474F63', accent:'214FC5', panel:'EDF2FA', rule:'C3CCDA', align:'left' },
  creative:   { bg:'301823', ink:'FFF8EC', muted:'F3D0C5', accent:'FFAB8E', panel:'4A2636', rule:'804459', align:'center' },
  research:   { bg:'F2F5FA', ink:'142541', muted:'445978', accent:'2449A7', panel:'DFE8F6', rule:'ADBEDB', align:'left' },
} as const
type Palette = { [K in keyof typeof themes.corporate]: string }
type Alignment = 'left'|'center'|'right'
type Face = { size:number; bold?:boolean; color?:string; align?:Alignment; top?:boolean; min?:number }
type Fit = { size:number; lines:string[]; step:number }
const locale = { en:'en-US', hy:'hy-AM', ru:'ru-RU' }
export const pts = (x:number) => x*.6
export const inches = (x:number,y:number,w:number,h:number) => ({x:x/120,y:y/120,w:w/120,h:h/120})
const scriptFont = (language:DeckSpec['language']) => language==='hy' ? 'Noto Sans Armenian' : 'Noto Sans'
const cssFont = (language:DeckSpec['language'], size:number, bold=false) =>
  (bold?'700 ':'400 ') + size + 'px "' + scriptFont(language) + '", "Noto Sans", "Noto Sans Armenian", sans-serif'

async function loadFaces(language:DeckSpec['language']) {
  if (!document.fonts?.load) return
  const sample = { en:'JARVIS', hy:'Հայերեն 123', ru:'Русский 123' }[language]
  for (const weight of ['400','700']) {
    const faces = await document.fonts.load(weight + ' 36px "' + scriptFont(language) + '"', sample)
    if (!faces.length) throw new Error('The presentation fonts are unavailable. Reload JARVIS and retry.')
  }
}

function wrap(ctx:CanvasRenderingContext2D, text:string, width:number) {
  const lines:string[] = []
  for (const paragraph of text.split(/\r?\n/)) {
    let line = ''
    for (const word of paragraph.trim().split(/\s+/u)) {
      const next = line ? line + ' ' + word : word
      if (ctx.measureText(next).width <= width) { line=next; continue }
      if (line) lines.push(line)
      line = ''
      if (ctx.measureText(word).width <= width) { line=word; continue }
      // Long URLs and Armenian compounds cannot depend on whitespace breaks.
      for (const ch of word) {
        if (line && ctx.measureText(line+ch).width>width) { lines.push(line);line='' }
        line+=ch
      }
    }
    lines.push(line)
  }
  return lines
}

// Surface paints the preview/PDF and emits editable text and drawing primitives simultaneously.
export class Surface {
  ctx: CanvasRenderingContext2D
  page?:PptxGenJS.Slide
  colors:Palette
  lang:string
  font:string
  language:DeckSpec['language']

  constructor(ctx:CanvasRenderingContext2D, spec:DeckSpec, page?:PptxGenJS.Slide) {
    this.ctx=ctx
    this.page=page
    this.language=spec.language
    this.lang=locale[spec.language]
    this.font=scriptFont(spec.language)
    this.colors=themes[spec.theme] ?? themes.corporate
    ctx.fillStyle='#'+this.colors.bg
    ctx.fillRect(0,0,1600,900)
    if (page) page.background={color:this.colors.bg}
  }
  rect(x:number,y:number,w:number,h:number,color:string) {
    this.ctx.fillStyle='#'+color
    this.ctx.fillRect(x,y,w,h)
    this.page?.addShape('rect' as PptxGenJS.ShapeType, { ...inches(x,y,w,h), fill:{color},line:{transparency:100} })
  }
  point(x:number,y:number,r:number,color:string) {
    const c=this.ctx
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle='#'+color; c.fill()
    this.page?.addShape('ellipse' as PptxGenJS.ShapeType,{...inches(x-r,y-r,2*r,2*r),fill:{color},line:{transparency:100}})
  }
  fit(text:string,w:number,h:number,face:Face):Fit {
    const min = Math.min(face.size,face.min ?? 23)
    for (let size=face.size;size>=min;size--) {
      this.ctx.font=cssFont(this.language,size,face.bold)
      const step = Math.ceil(size*1.31)
      const lines = wrap(this.ctx,text,w*.94)
      if (step*lines.length<=h && lines.every(line=>this.ctx.measureText(line).width<=w))
        return {size,lines,step}
    }
    throw new Error('Shorten “'+text.slice(0,36)+'…” or move some content to another slide.')
  }
  text(t:string,x:number,y:number,w:number,h:number,face:Face) {
    if(!t)return
    const {size,lines,step} = this.fit(t,w,h,face)
    const align = face.align || 'left'
    const color = face.color || this.colors.ink
    const top = face.top ? y : y+(h-step*lines.length)/2
    const c=this.ctx
    c.fillStyle='#'+color
    c.textBaseline='alphabetic'
    c.textAlign=align
    lines.forEach((line,i)=>c.fillText(line,x+(align==='left'?0:align==='right'?w:w/2),top+i*step+size))
    this.page?.addText(lines.join('\n'),{
      ...inches(x,top,w,step*lines.length),fontFace:this.font,fontSize:pts(size),bold:face.bold,
      lang:this.lang,align,color,margin:0,paraSpaceBefore:0,paraSpaceAfter:0,lineSpacing:pts(step),
      wrap:false,fit:'shrink',valign:'top',
    })
  }
  // Size every paragraph together so one long line gets the extra vertical space,
  // without giving each short bullet the same excessive allocation.
  points(items:string[],x:number,y:number,w:number,h:number,size=38,align:Alignment='left',color=this.colors.ink) {
    if(!items.length)return
    const gap = items.length===1?0:Math.min(32,Math.floor(h/items.length*.24))
    const centered = align==='center'
    const indent = items.length>1 && !centered ? 38 : 0
    for (let s=size;s>=22;s--) {
      this.ctx.font=cssFont(this.language,s)
      const step=Math.ceil(s*1.31)
      const heights=items.map(item=>wrap(this.ctx,item,(w-indent)*.94).length*step)
      const total=heights.reduce((a,b)=>a+b,0)+gap*(items.length-1)
      if(total>h)continue
      let top=y+(h-total)/2
      items.forEach((item,i)=>{
        if(indent) this.rect(x,top+step*.48,18,4,this.colors.accent)
        this.text(item,x+indent,top,w-indent,heights[i],{size:s,min:s,align,color})
        top+=heights[i]+gap
      })
      return
    }
    throw new Error('Too much text. Split this slide or move detail to the speaker notes.')
  }
  async image(data:string, title:string, x:number,y:number,w:number,h:number,hero:boolean,signal:AbortSignal) {
    const pic=new Image()
    pic.src=data
    try {
      await pic.decode()
      signal.throwIfAborted()
      const iw=pic.naturalWidth || pic.width, ih=pic.naturalHeight || pic.height
      if (!iw || !ih || iw*ih>28_000_000) throw new Error('Resize this image to under 28 megapixels.')
      const crop=document.createElement('canvas')
      crop.width=w;crop.height=h
      const c=crop.getContext('2d')
      if(!c) throw new Error('Not enough memory to process the image.')
      try {
        c.fillStyle='#'+this.colors.bg
        c.fillRect(0,0,w,h)
        const scale=Math.max(w/iw,h/ih), sw=w/scale,sh=h/scale
        c.drawImage(pic,(iw-sw)/2,(ih-sh)/2,sw,sh,0,0,w,h)
        if(hero) {
          const shade=c.createLinearGradient(0,0,w,h*.15)
          shade.addColorStop(0,'rgba(4,12,24,.93)')
          shade.addColorStop(.62,'rgba(4,12,24,.73)')
          shade.addColorStop(1,'rgba(4,12,24,.22)')
          c.fillStyle=shade
          c.fillRect(0,0,w,h)
        }
        this.ctx.drawImage(crop,x,y)
        this.page?.addImage({data:crop.toDataURL('image/jpeg',.95),altText:title,...inches(x,y,w,h)})
      } finally { crop.width=crop.height=0 }
    } finally { pic.removeAttribute?.('src') }
  }
}

const ordinal = (index:number) => String(index+1).padStart(2,'0')

function diagram(d:Surface,kind:NonNullable<SlideSpec['diagram']>['kind'],nodes:string[],start:number,height:number) {
  const {accent,muted,panel,rule,ink}=d.colors
  const n=nodes.length
  if(kind==='architecture'){
    // First node is the parent, every other label is a direct dependency.
    const columns=n-1, gap=1440/columns
    const fork=start+height*.39
    d.rect(800,start+height*.28,3,height*.11,rule)
    d.rect(80+gap/2,fork,1440-gap+3,3,rule)
    d.rect(360,start,880,height*.28,panel)
    d.text(nodes[0],380,start+6,840,height*.28-12,{size:35,bold:true,align:'center',min:20})
    for(let i=1;i<n;i++) {
      const x=80+gap*(i-1)
      d.rect(x+gap/2,fork,3,height*.13,rule)
      d.rect(x+8,start+height*.52,gap-16,4,accent)
      d.text(nodes[i],x+17,start+height*.52+12,gap-34,height*.48-16,{size:31,min:18,align:'center'})
    }
    return
  }
  if(kind==='timeline' || kind==='process') {
    const cols=n<=4?n:Math.ceil(n/2)
    const rowHeight=height/(n>4?2:1)
    nodes.forEach((label,i)=>{
      const col=i%cols, cell=1440/cols, x=80+col*cell, y=start+Math.floor(i/cols)*rowHeight
      const timeline=kind==='timeline'
      const lineY=y+Math.min(54,rowHeight*.22)
      if (col+1<cols && i+1<n) d.rect(x+8,lineY-1,cell,3,rule)
      d.point(x+12,lineY,9,accent)
      const event=timeline?label.match(/^(.{1,23}?)\s*(?:\||\s[−–—-]\s)\s*(.+)$/u):null
      const key=event?.[1] || ordinal(i)
      d.ctx.font=cssFont(d.language,36,true)
      const keyWidth=Math.min(cell-38,Math.max(84,d.ctx.measureText(key).width+42))
      const keyH=Math.min(68,rowHeight*.39)
      d.rect(x+32,lineY-keyH/2,keyWidth-12,keyH,d.colors.bg)
      d.text(key,x+40,lineY-keyH/2,keyWidth-24,keyH,{size:timeline?36:28,min:18,bold:true,color:accent})
      d.text(event?.[2]||label,x+4,lineY+keyH/2+10,cell-32,rowHeight-(lineY-y)-keyH/2-20,{size:n<=4?37:29,min:18,top:true})
    })
    return
  }
  const cols=kind==='comparison'?2:n<4?n:n===4?2:n<=6?3:4
  const cell=1440/cols, rowH=height/Math.ceil(n/cols)
  nodes.forEach((label,i)=>{
    const x=80+(i%cols)*cell, y=start+Math.floor(i/cols)*rowH
    d.rect(x,y,cell-28,3,i%cols===0?accent:rule)
    const parts=label.match(/^(.{1,32}?)\s*(?:\||\s[−–—-]\s)\s*(.+)$/u)
    if(parts) {
      const a=Math.min(rowH*.43,128)
      d.text(parts[1],x,y+8,cell-38,a,{size:kind==='statistics'?72:39,min:18,bold:true,color:accent})
      d.text(parts[2],x,y+a+12,cell-38,rowH-a-20,{size:33,min:18,top:true})
    } else {
      d.text(label,x,y+10,cell-38,rowH-22,{size:kind==='statistics'?50:35,min:18,bold:kind!=='comparison',color:i%2?muted:ink})
    }
  })
}

function layoutFor(slide:SlideSpec,index:number,count:number):SlideLayout {
  if (slide.imageDataUri) return slide.layout==='hero'||(!index&&(!slide.layout||slide.layout==='auto'))?'hero':'split'
  if (slide.chart) return 'data'
  if (slide.diagram) return slide.diagram.kind
  if (slide.layout && slide.layout!=='auto' && slide.layout!=='data' && slide.layout!=='split')return slide.layout
  if (index===0)return 'hero'
  if(index===count-1)return 'closing'
  if (slide.bullets.length===2)return 'comparison'
  if (slide.bullets.length===3)return 'infographic'
  return 'content'
}

async function compose(d:Surface,deck:DeckSpec,slide:SlideSpec,index:number,signal:AbortSignal) {
  const kind=layoutFor(slide,index,deck.slides.length)
  const {accent,ink,muted,panel,rule}=d.colors
  const {bullets,title}=slide
  const folio=ordinal(index)+' / '+String(deck.slides.length).padStart(2,'0')
  const centered=themes[deck.theme]?.align==='center'
  const cover=kind==='hero', closing=kind==='closing', section=kind==='section'
  if(cover && slide.imageDataUri){
    await d.image(slide.imageDataUri,title,0,0,1600,900,true,signal)
    d.colors={...d.colors,ink:'FFFFFF',muted:'E7EFF9',accent:'C3E8FF'}
    d.text(title,84,140,925,300,{size:88,bold:true,min:32})
    d.points(bullets,84,446,900,338,38,'left',d.colors.muted)
  } else if(kind==='split' && slide.imageDataUri) {
    const left=deck.theme==='education'||deck.theme==='creative'
    const x=left?830:78
    await d.image(slide.imageDataUri,title,left?0:866,0,734,900,false,signal)
    d.rect(x,116,90,7,accent)
    d.text(title,x,150,708,230,{size:66,bold:true,min:26})
    d.points(bullets,x,388,700,412,35)
    d.text(folio,x,834,320,38,{size:21,bold:true,color:muted})
    return
  } else if(cover || closing || section || kind==='quote') {
    const quote=kind==='quote'
    const align=centered||closing?'center':'left'
    const titleWidth=align==='center'?1360:1290
    const x=align==='center'?120:80
    if (section) {
      d.rect(0,0,1600,900,panel)
      d.text(ordinal(index),80,80,360,140,{size:98,bold:true,color:accent})
    } else if(quote) {
      d.text('“',x,76,240,155,{size:114,bold:true,color:accent})
    } else {
      d.rect(align==='center'?740:80,146,120,7,accent)
    }
    d.text(title,x,section||quote?244:180,titleWidth,section||quote?236:280,{size:cover?94:72,bold:true,align,min:34})
    d.points(bullets,x,495,titleWidth,295,38,align,muted)
  } else {
    d.text(title,80,72,1440,144,{size:54,min:30,bold:true})
    d.rect(80,232,1440,2,rule)
    const narrative = !!(slide.chart || slide.diagram) && bullets.length>0
    if (slide.chart) {
      const w=narrative?945:1440
      chartPlot(d,slide.chart,80,260,w,515)
      if(narrative)d.points(bullets,1072,265,446,506,30)
    } else if(kind==='content' || kind==='auto' || kind==='data' || kind==='split' || !slide.diagram && bullets.length<2) {
      d.points(bullets,86,270,1408,505,41)
    } else {
      const nodes = slide.diagram?.nodes || bullets
      const captionH=narrative?(bullets.length>2?216:130):0
      diagram(d,kind,nodes,270,526-captionH)
      if(narrative)d.points(bullets,80,806-captionH,1440,captionH,29,'left',muted)
    }
  }
  const labelColor=cover && slide.imageDataUri ? 'F5FAFF' : muted
  if(!cover && !section && !closing && kind!=='quote') {
    d.text(deck.title,80,814,1110,56,{size:20,min:16,color:muted})
  }
  d.text(folio,1220,814,300,56,{size:21,bold:true,color:labelColor,align:'right'})
}

export async function renderSlide(deck:DeckSpec, slide:SlideSpec, index:number, signal:AbortSignal, page?:PptxGenJS.Slide) {
  await loadFaces(deck.language)
  signal.throwIfAborted()
  const canvas=document.createElement('canvas')
  canvas.width=1600;canvas.height=900
  try {
    const ctx=canvas.getContext('2d')
    if(!ctx) throw new Error('Not enough memory to create a slide.')
    await compose(new Surface(ctx,deck,page), deck,slide,index,signal)
    signal.throwIfAborted()
    return canvas
  } catch(cause) {
    canvas.width=canvas.height=0
    throw cause
  }
}
