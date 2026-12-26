import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Check, Download, ImagePlus, Plus, RefreshCw, Square, Trash2 } from 'lucide-react'
import { downloadPresentation, makePresentation, renderPreview, slideLayouts, parseDeckSpec, type DeckSpec, type SlideSpec } from '../services/presentation'
import { assertSlideImageBudget, prepareSlideImage } from '../services/presentation-media'
import { presentationFilename } from '../services/presentation-request'
import './presentation.css'

export type PresentationAction = 'rewrite' | 'design' | 'image' | 'deck'
type Props = {
  value: DeckSpec; onChange: (next: DeckSpec) => void; disabled?: boolean; geminiAvailable?: boolean
  onAction?: (index: number, action: PresentationAction, engine?: 'local' | 'gemini') => Promise<void>
  onRegenerateSlide?: (index: number) => Promise<void>
}

export function PresentationCard({ value, onChange, onAction, onRegenerateSlide, disabled = false, geminiAvailable = false }: Props) {
  const [index, setIndex] = useState(0), [editing, setEditing] = useState(false)
  const [stage, setStage] = useState(''), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [preview, setPreview] = useState(''), [previewError, setPreviewError] = useState('')
  const [engine, setEngine] = useState<'local' | 'gemini'>('local')
  const current = useRef(value); current.current = value
  const mounted = useRef(true), controller = useRef<AbortController | null>(null), running = useRef(false)
  const selected = Math.min(index, value.slides.length - 1), slide = value.slides[selected]
  const locked = !!stage || disabled
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; controller.current?.abort() } }, [])
  useEffect(() => {
    const abort = new AbortController()
    setPreview(''); setPreviewError('')
    const timer = setTimeout(() => {
      void renderPreview(value, selected, abort.signal).then(data => { if (!abort.signal.aborted) setPreview(data) })
        .catch(cause => { if (!abort.signal.aborted) setPreviewError(cause instanceof Error ? cause.message : 'Preview failed.') })
    }, 150)
    return () => { clearTimeout(timer); abort.abort() }
  }, [value, selected])
  if (!slide) return <p role="alert">This presentation has no slides to edit.</p>
  const change = (next: DeckSpec) => {
    try { assertSlideImageBudget(next.slides); onChange(next); setNotice('Edits applied to this conversation.'); setError('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not apply edits.') }
  }
  const edit = (patch: Partial<SlideSpec>) => change({ ...value, slides: value.slides.map((item, i) => i === selected ? { ...item, ...patch } : item) })
  const run = async (label: string, action: (signal: AbortSignal) => Promise<void>) => {
    if (running.current || disabled) return
    running.current = true; const abort = new AbortController(); controller.current = abort
    setStage(label); setError(''); setNotice('')
    try { await action(abort.signal) }
    catch (cause) { if (mounted.current) { if (abort.signal.aborted) setNotice('Cancelled.'); else setError(cause instanceof Error ? cause.message : 'The operation failed. Retry when ready.') } }
    finally { running.current = false; if (controller.current === abort) controller.current = null; if (mounted.current) setStage('') }
  }
  const exportFile = (format: 'pptx' | 'pdf') => run('Preparing export…', async signal => {
    const snapshot = current.current
    const files = await makePresentation(snapshot, next => { if (mounted.current && !signal.aborted) setStage(next) }, signal)
    signal.throwIfAborted()
    await downloadPresentation(files[format], presentationFilename(snapshot.title) + '.' + format)
    if (mounted.current) setNotice(format.toUpperCase() + ' opened for saving or sharing.')
  })
  const ai = (action: PresentationAction) => run(action === 'image' ? 'Generating slide image…' : 'Working on presentation…', async signal => {
    signal.throwIfAborted()
    if (onAction) await onAction(selected, action, engine)
    else if (action === 'rewrite') await onRegenerateSlide?.(selected)
  })
  const move = (direction: number) => {
    const target = selected + direction, slides = [...value.slides]
    if (target < 0 || target >= slides.length) return
    ;[slides[selected], slides[target]] = [slides[target], slides[selected]]
    change({ ...value, slides }); setIndex(target)
  }
  return <section className="presentation-card" aria-label="Presentation editor" aria-busy={!!stage}>
    <header><div><span className="presentation-eyebrow">JARVIS STUDIO</span><strong dir="auto">{value.title}</strong><small>{value.slides.length} slides · {value.language.toUpperCase()} · {value.theme}</small></div><button onClick={() => setEditing(!editing)} aria-expanded={editing}>{editing ? 'Close editor' : 'Edit slides'}</button></header>
    <div className="presentation-canvas" aria-label={'Slide ' + (selected + 1) + ' preview'}>
      {preview ? <img src={preview} alt={(selected + 1) + '. ' + slide.title} /> : <div className="presentation-preview-loading" role="status">{previewError || 'Rendering slide preview…'}</div>}
    </div>
    <nav className="presentation-filmstrip" aria-label="Slides">{value.slides.map((item, i) => <button key={i} aria-current={i === selected ? 'step' : undefined} onClick={() => setIndex(i)}><span>{String(i + 1).padStart(2, '0')}</span><span dir="auto">{item.title}</span></button>)}</nav>
    <div className="presentation-export-actions"><button disabled={locked} onClick={() => void exportFile('pptx')}><Download size={16}/> PowerPoint</button><button disabled={locked} onClick={() => void exportFile('pdf')}><Download size={16}/> PDF</button><label>Theme<select disabled={locked} value={value.theme} onChange={event => change({ ...value, theme: event.target.value as DeckSpec['theme'] })}>{['corporate','startup','education','technology','minimal','creative','research'].map(theme => <option key={theme} value={theme}>{theme}</option>)}</select></label></div>
    {editing && <fieldset className="presentation-slide-editor" disabled={locked}>
      <legend>Slide {selected + 1}</legend>
      <label>Presentation title<input dir="auto" maxLength={180} value={value.title} onChange={event => change({ ...value, title: event.target.value })}/></label>
      <label>Slide title<input dir="auto" maxLength={180} value={slide.title} onChange={event => edit({ title: event.target.value })}/></label>
      <label>Slide text · one point per line<textarea dir="auto" value={slide.bullets.join('\n')} rows={4} onChange={event => edit({ bullets: event.target.value.split('\n').slice(0, 6) })}/></label>
      <label>Speaker notes<textarea dir="auto" maxLength={6000} value={slide.notes || ''} rows={3} onChange={event => edit({ notes: event.target.value })}/></label>
      <label>Layout<select value={slide.layout || 'auto'} onChange={event => edit({ layout: event.target.value as SlideSpec['layout'] })}>{slideLayouts.map(layout => <option key={layout} value={layout}>{layout}</option>)}</select></label>
      <VisualData key={selected + ':' + slide.title} slide={slide} language={value.language} apply={patch => edit(patch)} />
      <div className="presentation-slide-actions"><button onClick={() => move(-1)} disabled={selected === 0}><ArrowUp size={15}/> Move up</button><button onClick={() => move(1)} disabled={selected === value.slides.length - 1}><ArrowDown size={15}/> Move down</button><button disabled={value.slides.length <= 2} onClick={() => { change({ ...value, slides: value.slides.filter((_, i) => i !== selected) }); setIndex(Math.max(0, selected - 1)) }}><Trash2 size={15}/> Delete slide</button><button disabled={value.slides.length >= 30} onClick={() => { const title = value.language === 'hy' ? 'Նոր սահիկ' : value.language === 'ru' ? 'Новый слайд' : 'New slide'; change({ ...value, slides: [...value.slides.slice(0, selected + 1), { title, bullets: [], notes: '', layout: 'content' }, ...value.slides.slice(selected + 1)] }); setIndex(selected + 1) }}><Plus size={15}/> Add slide</button></div>
      <label className="presentation-image-upload"><ImagePlus size={16}/> Replace image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (!file) return
        const snapshot = value, position = selected
        void run('Preparing slide image…', async signal => {
          const imageDataUri = await prepareSlideImage(file, signal); signal.throwIfAborted()
          if (current.current !== snapshot) throw new Error('The presentation changed while the image loaded. Select the image again.')
          change({ ...snapshot, slides: snapshot.slides.map((item, i) => i === position ? { ...item, imageDataUri, layout: item.layout === 'hero' ? 'hero' : 'split' } : item) })
        })
      }}/></label>
      {slide.imageDataUri && <button onClick={() => edit({ imageDataUri: undefined })}>Remove image</button>}
      {(onAction || onRegenerateSlide) && <div className="presentation-ai-actions"><button onClick={() => void ai('rewrite')}><RefreshCw size={15}/> Rewrite this slide</button>{onAction && <><button onClick={() => void ai('design')}>Improve slide design</button><label>Image engine<select value={engine} onChange={event => setEngine(event.target.value as 'local' | 'gemini')}><option value="local">On-device SDXL Lightning</option>{geminiAvailable && <option value="gemini">Gemini · cloud</option>}</select></label><button onClick={() => void ai('image')}><ImagePlus size={15}/> Generate slide image</button><small>Uses one image credit. On-device generation requires the downloaded model on a supported iPhone. Cloud runs only when explicitly selected.</small><button onClick={() => { if (window.confirm('Regenerate all slide content with the selected AI model? Current slide edits will be replaced.')) void ai('deck') }}>Regenerate presentation</button></>}</div>}
    </fieldset>}
    {stage && <p role="status"><RefreshCw size={15}/>{stage} {controller.current && !disabled && <button onClick={() => controller.current?.abort()}><Square size={14}/> Cancel export</button>}</p>}
    {disabled && <small role="status">An AI task is active. Use Chat’s Stop control to cancel.</small>}
    {notice && <p className="presentation-notice" role="status"><Check size={15}/>{notice}</p>}
    {error && <p role="alert">{error}</p>}
  </section>
}

function VisualData({ slide, language, apply }: { slide: SlideSpec; language: DeckSpec['language']; apply: (patch: Partial<SlideSpec>) => void }) {
  const [text, setText] = useState(JSON.stringify(slide.chart || slide.diagram || { kind: 'process', nodes: slide.bullets.filter(Boolean).slice(0, 5) }, null, 2)), [error, setError] = useState('')
  return <details className="presentation-visual-data"><summary>Chart and diagram data</summary><p>Charts: kind (bar, line or pie), labels and numeric values. Diagrams: kind (timeline, process, comparison, architecture, infographic or statistics) and nodes. Enter your actual data.</p><label>Visual data JSON<textarea spellCheck={false} rows={7} value={text} onChange={event => setText(event.target.value)}/></label><button onClick={() => { try { const visual = JSON.parse(text); const parsed = parseDeckSpec(JSON.stringify({ title: slide.title, slides: [{ title: slide.title, bullets: slide.bullets, notes: slide.notes, visual }] }), language).slides[0]; if (!parsed.chart && !parsed.diagram) throw new Error('Enter 2–8 labels and values or 2–8 diagram nodes.'); apply({ chart: parsed.chart, diagram: parsed.diagram, imageDataUri: undefined, layout: parsed.chart ? 'data' : visual.kind }); setError('') } catch (cause) { setError(cause instanceof Error ? cause.message : 'Check the visual data.') } }}>Apply visual data</button>{(slide.chart || slide.diagram) && <button onClick={() => apply({ chart: undefined, diagram: undefined, layout: 'content' })}>Remove visual data</button>}{error && <p role="alert">{error}</p>}</details>
}
