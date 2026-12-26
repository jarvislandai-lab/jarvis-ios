import { Capacitor } from '@capacitor/core'
import { Directory, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { renderSlide, themes } from './presentation-renderer.ts'

export const slideLayouts = ['auto','hero','split','comparison','data','timeline','section','quote','statistics','closing','process','architecture','infographic','content'] as const
export type SlideLayout = typeof slideLayouts[number]
const chartTypes = ['bar', 'line', 'pie'] as const
const diagramTypes = ['timeline', 'process', 'comparison', 'architecture', 'infographic', 'statistics'] as const
export type SlideSpec = {
  title: string
  bullets: string[]
  notes?: string
  layout?: SlideLayout
  imageDataUri?: string
  visualPrompt?: string
  chart?: { kind: typeof chartTypes[number]; labels: string[]; values: number[]; unit?: string }
  diagram?: { kind: typeof diagramTypes[number]; nodes: string[] }
}
export type DeckSpec = { title:string; language:'en'|'hy'|'ru'; theme:keyof typeof themes; slides:SlideSpec[] }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
function clean(value: unknown, limit: number, field: string) {
  if (typeof value !== 'string' || !value.trim() || value.length > limit || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/.test(value))
    throw new Error('Check ' + field + '. Use 1 to ' + limit + ' characters.')
  return value.trim().normalize('NFC')
}
function strings(value: unknown, min:number, max:number, length:number, field:string) {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error('Use ' + min + ' to ' + max + ' ' + field + '.')
  return value.map(entry => clean(entry, length, field))
}

// A model supplies content only. Never pass a URL, data URI, file path, or arbitrary PPTX option from its JSON to an exporter.
function readSlide(source: unknown, trustedImage = false): SlideSpec {
  if (!isObject(source)) throw new Error('Expected a slide object.')
  const slide:SlideSpec = {
    title: clean(source.title,180,'slide title'),
    bullets: strings(source.bullets ?? [], 0, 6, 320, 'points per slide'),
    notes: source.notes ? clean(source.notes, 4000, 'notes') : '',
  }
  if (slideLayouts.includes(source.layout as SlideLayout)) slide.layout = source.layout as SlideLayout
  if (source.visualPrompt) slide.visualPrompt = clean(source.visualPrompt, 600, 'visual prompt')
  if (trustedImage && source.imageDataUri) {
    const uri = source.imageDataUri
    if (typeof uri !== 'string' || uri.length > 11_200_000 || !/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(uri))
      throw new Error('Replace this image with a PNG, JPEG or WebP under 8 MB.')
    slide.imageDataUri = uri
    return slide
  }
  const visual = source.visual ?? source.chart ?? source.diagram
  if (!isObject(visual) || !visual.kind || visual.kind === 'none') return slide
  const kind = visual.kind
  if (chartTypes.includes(kind as typeof chartTypes[number])) {
    const labels = strings(visual.labels,2,8,72,'chart labels')
    const values = visual.values
    if (!Array.isArray(values) || values.length !== labels.length || values.some(v => typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v)>1e15))
      throw new Error('Each chart label needs one finite numeric value.')
    if (kind === 'pie' && (values.some(v=>v<0) || values.every(v=>v===0))) throw new Error('Pie chart values must be nonnegative with a positive total.')
    slide.chart = { kind: kind as typeof chartTypes[number], labels, values, unit: visual.unit ? clean(visual.unit, 48, 'chart unit') : undefined }
  } else if (diagramTypes.includes(kind as typeof diagramTypes[number])) {
    slide.diagram = { kind:kind as typeof diagramTypes[number], nodes:strings(visual.nodes,2,8,128,'diagram labels') }
  }
  return slide
}

export function parseDeckSpec(raw: string, language: DeckSpec['language']): DeckSpec {
  if (raw.length > 300_000) throw new Error('The outline is too large. Request a shorter presentation.')
  const data:unknown = JSON.parse(raw.trim().replace(/^\x60{3}(?:json)?\s*/i, '').replace(/\x60{3}\s*$/, ''))
  // Single-slide responses are used when regenerating just one slide in Chat.
  if (!isObject(data) || !Array.isArray(data.slides) || data.slides.length < 1 || data.slides.length > 30)
    throw new Error('Expected a presentation outline with up to 30 slides.')
  const theme = typeof data.theme === 'string' && Object.hasOwn(themes,data.theme) ? data.theme as DeckSpec['theme'] : 'corporate'
  return { title:clean(data.title,180,'presentation title'), language, theme, slides:data.slides.map(v=>readSlide(v)) }
}

async function draw(deck:DeckSpec, index:number, signal:AbortSignal, page?:import('pptxgenjs').default.Slide) {
  signal.throwIfAborted()
  try {
    return await renderSlide(deck, readSlide(deck.slides[index], true), index, signal, page)
  } catch (cause) {
    signal.throwIfAborted()
    throw new Error('Slide ' + (index + 1) + ' — ' + (cause instanceof Error ? cause.message : 'Could not render this slide.'))
  }
}

export async function renderPreview(deck:DeckSpec, index:number, signal:AbortSignal) {
  const canvas = await draw(deck, index, signal)
  try { return canvas.toDataURL('image/jpeg', .88) }
  finally { canvas.width = canvas.height = 0 }
}

export async function makePresentation(spec: DeckSpec, progress: (stage: string) => void, signal: AbortSignal) {
  signal.throwIfAborted()
  if (spec.slides.length < 2 || spec.slides.length > 30) throw new Error('Presentation must contain between 2 and 30 slides.')
  const title = clean(spec.title,180,'presentation title')
  if (spec.slides.reduce((sum,s)=>sum+(s.imageDataUri?.length || 0),0)>32_000_000)
    throw new Error('These images are too large for a single export. Use smaller images or split the presentation.')
  progress('Preparing presentation files')
  const [{ default:PptxGenJS }, { jsPDF }] = await Promise.all([import('pptxgenjs'), import('jspdf')])
  const pptx = new PptxGenJS()
  pptx.layout = 'LAYOUT_WIDE'
  pptx.author = 'JARVIS'
  pptx.title = title
  const pdf = new jsPDF({orientation:'landscape', unit:'pt', format:[960,540], compress:true})
  pdf.setProperties({title,author:'JARVIS'})
  // Render each page once. Release the backing surface before allocating the next one on iPhone.
  for (const [index, slide] of spec.slides.entries()) {
    signal.throwIfAborted()
    progress('Rendering slide ' + (index + 1) + ' of ' + spec.slides.length)
    await new Promise(resolve => setTimeout(resolve, 0))
    const page = pptx.addSlide()
    const canvas = await draw(spec, index, signal, page)
    try {
      if (slide.notes) page.addNotes(slide.notes)
      if (index) pdf.addPage()
      pdf.addImage(canvas.toDataURL('image/jpeg', .96), 'JPEG', 0, 0, 960, 540)
    } finally { canvas.width = canvas.height = 0 }
  }
  signal.throwIfAborted()
  progress('Packaging editable PowerPoint and PDF')
  const packageBlob = await pptx.write({ outputType:'blob', compression:true }) as Blob
  signal.throwIfAborted()
  return {
    pptx: packageBlob.slice(0, packageBlob.size, 'application/vnd.openxmlformats-officedocument.presentationml.presentation'),
    pdf: pdf.output('blob'),
    preview: spec.slides.map((slide,i)=>(i+1)+'. '+slide.title+'\n'+slide.bullets.map(b=>'• '+b).join('\n')).join('\n\n'),
  }
}

export async function downloadPresentation(blob: Blob, filename: string) {
  const name = filename.replace(/[/\\:*?"<>|\u0000-\u001f]/g,'-').replace(/^\.+/,'')
  if (!/\.(pptx|pdf)$/i.test(name)) throw new Error('Choose PowerPoint or PDF to save.')
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise<string>((resolve, reject)=>{
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(',')[1])
      reader.onerror = () => reject(new Error('Could not read the export.'))
      reader.readAsDataURL(blob)
    })
    const path = 'exports/' + crypto.randomUUID() + '-' + name
    const saved = await Filesystem.writeFile({path, directory:Directory.Cache, data, recursive:true})
    try { await Share.share({title:name, url:saved.uri}) }
    finally {
      await Filesystem.deleteFile({path, directory:Directory.Cache}).catch(()=>console.warn('Could not clean up a temporary presentation export.'))
    }
    return
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  document.body.append(anchor)
  try { anchor.click() }
  finally { anchor.remove(); setTimeout(()=>URL.revokeObjectURL(url),30000) }
}
