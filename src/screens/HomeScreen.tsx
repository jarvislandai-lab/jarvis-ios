import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Menu, Check, Circle, Square, ArrowUp, AudioLines, BookOpen, Bot, ChevronDown, Clock3, CornerUpLeft, Eye, FileText, ImagePlus, Paperclip, Search, ScanSearch, Sparkles, UserRound, X } from 'lucide-react'
import { DOTS, type ChatMessage, type DotId } from '../services/types'
import { filterChatCommands, parseChatCommand } from '../services/chat-commands'
import { VoiceOrb } from './VoiceOrb'
import { Answer, ChatTools, type Act } from './ChatTools'
import { labels } from '../services/preferences'
import { GeneratedImageCard } from './GeneratedImageCard'
import { DotArtwork } from './DotArtwork'
const PresentationCard = lazy(() => import('./PresentationCard').then(module => ({ default: module.PresentationCard })))
import type { GeneratedImage } from '../services/generated-images'
import { validSeed, type ImageOptions, type LocalImageMode } from '../services/local-image-prompt'

type Props = {
  retryImage?: { prompt: string; engine: 'local' | 'gemini'; options: ImageOptions; mode: LocalImageMode }
  locale?:keyof typeof labels
  avatar?:string
  defaultQuality?:LocalImageMode
  act?:Act
  initialDraft?: string
  onDraft?: (value: string) => void
  geminiAvailable?: boolean
  name: string
  email?: string
  modelLabel?: string
  modelChoices?: { id: string; label: string; description: string; selected?: boolean; locked?: boolean }[]
  temporary?: boolean
  onMenu?: () => void
  onOpenModelSelector?: () => void
  onSelectModel?: (id: string) => void
  onTemporary?: () => void
  onAccount?: () => void
  onTaskMode?: () => void
  busy: boolean
  phase?: 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing'
  historyCount?: number
  initialAgent?: DotId | 'chat'
  onActiveDotChange?: (dot: DotId | 'chat') => void
  onTeamCommand?: (task: string) => void
  messages?: ChatMessage[]
  activity?: string
  imageQuotaText?: string
  generatedImages?: GeneratedImage[]
  onRegenerateImage?: (image: GeneratedImage) => void
  onGenerateImage?: (prompt: string, provider: 'local' | 'gemini', mode: LocalImageMode, options?: ImageOptions) => void
  onCancelImage?: () => void
  onAsk: (text: string, dot: DotId | 'chat', imageMode: LocalImageMode) => void
  onVoice: (dot: DotId | 'chat') => void
  onHistory?: () => void
  onAssistant?: () => void
  onCamera?: () => void
  onPhotos?: () => void
  onFiles?: () => void
  onDocuments?: () => void
  onVideos?: () => void
  imagePreviews?: { name: string; preview: string }[]
  filePreviews?: { name: string; mimeType: string; bytes: number; truncated?: boolean }[]
  videoPreviews?: { id: string; name: string; mimeType: string; bytes: number; duration?: number; src: string; poster?: string }[]
  notice?: string
  onRemoveImage?: (index: number) => void
  onRemoveFile?: (index: number) => void
  onRemoveVideo?: (index: number) => void
  onPresentationChange?: (messageId: string, spec: import('../services/presentation').DeckSpec) => void
  onPresentationRegenerate?: (messageId: string, index: number) => Promise<void>
}

export function HomeScreen({ locale='en',avatar,defaultQuality='balanced',act,retryImage, initialDraft, onDraft, geminiAvailable, name, modelLabel, modelChoices = [], temporary = false, onMenu, onOpenModelSelector, onSelectModel, onTemporary, onAccount, onTaskMode, busy, phase = 'idle', historyCount = 0, initialAgent = 'chat', onActiveDotChange, onTeamCommand, messages = [], activity = '', imageQuotaText, generatedImages = [], onRegenerateImage, onGenerateImage, onCancelImage, onAsk, onVoice, onHistory, onAssistant, onCamera, onPhotos, onFiles, onDocuments, onVideos, imagePreviews = [], filePreviews = [], videoPreviews = [], notice = '', onRemoveImage, onRemoveFile, onRemoveVideo, onPresentationChange, onPresentationRegenerate }: Props) {
  const ui=labels[locale]
  const [limit,setLimit]=useState(40)
  const [text, updateText] = useState(initialDraft || '')
  const setText = (value: string) => { updateText(value); onDraft?.(value) }
  const composer = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const form = composer.current
    if (!form) return
    const resize = new ResizeObserver(() => form.style.setProperty('--composer-height', form.offsetHeight + 'px'))
    resize.observe(form)
    return () => resize.disconnect()
  }, [])
  const list = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const studio = useRef<HTMLDialogElement>(null)
  const [seed, setSeed] = useState('')
  const [negative, setNegative] = useState('')
  const [edit, setEdit] = useState(false)
  useEffect(() => {
    const node = list.current
    if (!node) return
    const scroll = () => { if (follow.current) node.scrollTop = node.scrollHeight }
    const observer = new ResizeObserver(scroll)
    observer.observe(node)
    if (node.firstElementChild) observer.observe(node.firstElementChild)
    scroll()
    return () => observer.disconnect()
  }, [messages.length])
  const [dot, setDot] = useState<DotId | 'chat'>(initialAgent)
  const [attachmentsOpen, setAttachmentsOpen] = useState(false)
  const [showConversation, setShowConversation] = useState(false)
  const [imagePanelOpen, setImagePanelOpen] = useState(false)
  const [imagePrompt, setImagePrompt] = useState('')
  const [imageProvider, setImageProvider] = useState<'local' | 'gemini'>('local')
  const [imageMode, setImageMode] = useState<LocalImageMode>(defaultQuality)
  const [dotSelectorOpen, setDotSelectorOpen] = useState(false)
  const [modelSelectorOpen, setModelSelectorOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const commandQuery = text.match(/^\/([^\s]*)$/)?.[1] ?? ''
  const commandPickerOpen = text.startsWith('/') && !/\s/.test(text)
  const filteredCommands = filterChatCommands(commandQuery)
  useEffect(() => setDot(initialAgent), [initialAgent])
  const dismiss = () => { setAttachmentsOpen(false); setDotSelectorOpen(false); setModelSelectorOpen(false); setToolsOpen(false) }
  useEffect(() => {
    if (imagePanelOpen) { dismiss(); studio.current?.showModal() }
    else studio.current?.close()
  }, [imagePanelOpen])
  const size = 120
  const selected = DOTS.find(item => item.id === dot)
  const imageGenerationActive = busy && /generating locally|generating an image with gemini|preparing core ml inference/i.test(activity)
  const selectDot = (next: DotId | 'chat') => { setDot(next); onActiveDotChange?.(next); setDotSelectorOpen(false) }
  const submitText = () => {
    if (busy) return
    follow.current = true
    const parsed = parseChatCommand(text)
    if (parsed) {
      if (parsed.command.action === 'dot-picker') {
        const parts = parsed.prompt.match(/^([a-z-]+)(?:\s+([\s\S]*))?$/i)
        const requested = parts?.[1].toLowerCase()
        const requestedDot = DOTS.find(item => item.id === requested || item.name.toLowerCase().replace(/ dot$/, '').replaceAll(' ', '-') === requested)
        if (requested === 'automatic' || requested === 'auto') { selectDot('chat'); setText(parts?.[2] || ''); return }
        if (requestedDot) { selectDot(requestedDot.id); if (parts?.[2]) { onAsk(parts[2], requestedDot.id, imageMode); setShowConversation(true) } setText(''); return }
        setDotSelectorOpen(true); setText(''); return
      }
      if (parsed.command.action === 'select-dot' && parsed.command.dot) { selectDot(parsed.command.dot); if (!parsed.prompt) { setText(''); return } onAsk(parsed.prompt, parsed.command.dot, imageMode); setShowConversation(true); setText(''); return }
      if (parsed.command.action === 'image') { if (parsed.prompt) { onGenerateImage?.(parsed.prompt, 'local', imageMode); setShowConversation(true) } else setImagePanelOpen(true); setText(''); return }
      if (parsed.command.action === 'video') { onVideos?.(); setText(parsed.prompt); return }
      if (parsed.command.action === 'team') { onTeamCommand?.(parsed.prompt); setText(''); return }
    }
    if ((text.trim() || imagePreviews.length || filePreviews.length || videoPreviews.length) && !busy) { onAsk(text, dot, imageMode); setShowConversation(true); setText('') }
  }
  return <section onKeyDown={event => { if (event.key === 'Escape') dismiss() }} className={`home command-home phase-${phase}`}>
    <div className="home-particle-field" aria-hidden="true" />
    <header className="home-command-head app-topbar">
      <button className="topbar-menu-button" onClick={onMenu} aria-label="Open navigation drawer"><Menu size={21}/></button>
      <div className="topbar-model-wrap"><button className="topbar-model-select" onClick={() => { dismiss(); setModelSelectorOpen(!modelSelectorOpen); onOpenModelSelector?.() }} aria-expanded={modelSelectorOpen}><span>{modelLabel || 'Auto'}</span><ChevronDown size={15}/></button>{modelSelectorOpen && <div className="topbar-model-menu" role="listbox" aria-label="Choose AI model">{(modelChoices || []).map(choice => <button type="button" role="option" aria-selected={!!choice.selected} key={choice.id} disabled={choice.locked} className={choice.selected ? 'selected' : ''} onClick={() => { onSelectModel?.(choice.id); setModelSelectorOpen(false) }}><Bot size={20}/><span><strong>{choice.label}</strong><small>{choice.description}</small></span>{choice.locked ? <small>Off</small> : choice.selected ? <Check size={18}/> : <Circle size={14}/>}</button>)}</div>}</div>
      <div className="topbar-actions"><button onClick={onTemporary} className={temporary ? 'is-active' : ''} aria-label={temporary ? 'End temporary chat' : 'Start temporary chat'} title="Temporary chat"><Eye size={17}/></button><button className="topbar-avatar" onClick={onAccount} aria-label="Open account menu">{avatar?<img src={avatar} alt=""/>:Array.from(name.trim())[0]?.toUpperCase() || <UserRound size={17}/>}</button></div>
    </header>
    <div className="chat-feed" ref={list} onScroll={event => {
      const node = event.currentTarget
      follow.current = node.scrollHeight - node.clientHeight - node.scrollTop < 32
    }} onPointerDown={dismiss}><div className="feed-content">
    {!messages.length && !text && <div className="home-command-hero">
      <div className="home-orb-wrap"><VoiceOrb phase={phase === 'executing' ? 'thinking' : phase} size={size}/></div>
      <div className="home-system-status">JARVIS</div>
      {!text && messages.length === 0 && !imagePreviews.length && !filePreviews.length && !videoPreviews.length && <div className="home-welcome"><h1>{ui[1]}{name ? `, ${name}` : ''}.</h1><p>{ui[2]}</p></div>}
    </div>}
    {(showConversation || messages.length > 0) && <section className="home-inline-conversation" aria-label="JARVIS conversation"><div className="home-inline-head"><strong>{selected?.name || 'JARVIS'} · CONVERSATION</strong></div><div className="home-inline-messages">{messages.length>limit&&<button className="earlier" onClick={()=>{follow.current=false;setLimit(v=>v+40)}}>Show earlier messages</button>}{messages.slice(-limit).map(message => { const messageImages = message.role === 'user' ? imagePreviews.filter(item => message.text.includes(item.name)) : []; const messageFiles = message.role === 'user' ? filePreviews.filter(item => message.text.includes(item.name)) : []; const messageVideos = videoPreviews.filter(item => message.text.includes(item.name)); const generated = (message.generatedImageIds || []).flatMap(id => { const image = generatedImages.find(item => item.id === id); return image ? [image] : [] }); return <article key={message.id} className={`home-inline-message ${message.role}`}><small>{message.role === 'user' ? 'YOU' : 'JARVIS'}</small><Answer streaming={busy&&messages.at(-1)===message} text={message.text || (busy ? activity || 'Thinking…' : '')}/>{message.presentation&&<Suspense fallback={<p role="status">Opening presentation editor…</p>}><PresentationCard value={message.presentation} onChange={spec=>onPresentationChange?.(message.id,spec)} onRegenerateSlide={index=>onPresentationRegenerate?.(message.id,index) || Promise.resolve()}/></Suspense>}{generated.map(image => <GeneratedImageCard key={image.id} image={image} onRegenerate={onRegenerateImage}/>)}{messageImages.length > 0 && <div className="home-message-attachments">{messageImages.map((item, index) => <img key={`${item.name}-${index}`} src={item.preview} alt={item.name}/>)}</div>}{messageFiles.map((file, index) => <div className="home-message-file" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{(file.bytes / 1024).toFixed(0)} KB · attached document</small></span></div>)}{messageVideos.map(video => <video key={video.id} className="chat-video-preview" src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Video ${video.name}`} />)}{act&&!busy&&message.text&&<ChatTools message={message} act={act} temporary={temporary} latest={!retryImage&&messages.at(-1)===message}/>}</article> })}{busy && !!messages.at(-1)?.text && <div className="home-inline-thinking" role="status">{activity || 'JARVIS is thinking…'}</div>}</div></section>}

      {!busy&&!text&&messages.at(-1)?.role==='assistant'&&!!messages.at(-1)?.text&&!retryImage&&
        <div className="followups" aria-label="Follow-up suggestions">
          {(locale==='hy'?['Ամփոփիր պատասխանը','Բեր օրինակ']:locale==='ru'?['Кратко перескажи ответ','Приведи пример']:
            filePreviews.length?['Summarize the attached document','Find key points in this document']:
            dot==='code'||messages.at(-1)?.text.includes('\x60\x60\x60')?['Explain the code','Write tests for this code']:['Summarize your answer','Give me an example']).map(value=>
          <button type="button" key={value} onClick={()=>{setText(value);composer.current?.querySelector('textarea')?.focus()}}>{value}</button>)}
        </div>}
      {temporary && <div className="temporary-chat-note" role="status">Temporary · excluded from saved chats and memory. Provider policies still apply.</div>}
      {!text && messages.length === 0 && !imagePreviews.length && !filePreviews.length && !videoPreviews.length && <div className="home-suggestions" aria-label="Suggested actions"><button type="button" onClick={() => { setText(locale==='hy'?'Օգնիր ինձ ուսումնասիրել ':locale==='ru'?'Помоги мне разобраться в теме ':'Help me explore and learn about '); document.querySelector<HTMLTextAreaElement>('.home-ask textarea')?.focus() }}><BookOpen size={17}/><span>{ui[8]}</span><ChevronDown size={14}/></button><button type="button" onClick={() => { setImagePanelOpen(true) }}><ScanSearch size={17}/><span>{ui[7]}</span><ChevronDown size={14}/></button><button type="button" onClick={onHistory}><CornerUpLeft size={17}/><span>{ui[6]}</span><ChevronDown size={14}/></button></div>}
      {!text && messages.length === 0 && !imagePreviews.length && !filePreviews.length && !videoPreviews.length && <div className="home-chat-task-toggle"><span className="selected">{ui[9]}</span><button type="button" onClick={onTaskMode}>{ui[10]}</button></div>}
      {imagePreviews.length > 0 && <div className="home-image-previews">{imagePreviews.map((item, index) => <div className="home-image-preview" key={`${item.name}-${index}`}><img src={item.preview} alt={item.name}/><button onClick={() => onRemoveImage?.(index)} aria-label={`Remove ${item.name}`}><X size={13}/></button></div>)}</div>}
      {filePreviews.map((file, index) => <div className="home-file-preview" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{file.mimeType} · {(file.bytes / 1024).toFixed(0)} KB · {file.truncated ? 'text truncated at 30,000 characters' : 'text extracted locally'}</small></span><button onClick={() => onRemoveFile?.(index)} aria-label={`Remove ${file.name}`}><X size={14}/></button></div>)}
      {videoPreviews.map((video, index) => <div className="home-video-preview" key={video.id}><video src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Preview ${video.name}`}/><span><strong>{video.name}</strong><small>{video.mimeType} · {(video.bytes / 1024 / 1024).toFixed(1)} MB{video.duration ? ` · ${Math.floor(video.duration / 60)}:${String(Math.floor(video.duration % 60)).padStart(2, '0')}` : ''}</small></span><button onClick={() => onRemoveVideo?.(index)} aria-label={`Remove ${video.name}`}><X size={14}/></button></div>)}
      {notice && notice !== activity && messages.at(-1)?.text !== notice && <div className="home-attachment-notice" role="alert">{notice}</div>}
      {!busy && retryImage && <button className="retry-image" onClick={() => {
        setImagePrompt(retryImage.prompt)
        setImageProvider(retryImage.engine)
        setImageMode(retryImage.mode)
        setNegative(retryImage.options.negativePrompt || '')
        setSeed(retryImage.options.seed?.toString() || '')
        setEdit(!!retryImage.options.edit)
        setImagePanelOpen(true)
      }}>Review and retry image</button>}
      {activity && !messages.length && <p role="status">{activity}</p>}
    </div></div>
    <div className="home-composer-zone">
      <form ref={composer} className="home-ask command-composer" onSubmit={event => { event.preventDefault(); submitText() }}>
        <div className="home-composer-top">
          <button type="button" className={`home-agent-select ${dot !== 'chat' ? 'dot-selected' : ''}`} aria-expanded={dotSelectorOpen} aria-label={dot === 'chat' ? 'Choose an AI Dot' : `Selected Dot: ${selected?.name}. Change Dot`} onClick={() => { dismiss(); setDotSelectorOpen(!dotSelectorOpen) }}><Sparkles size={16}/>{dot === 'chat' && <span>Auto</span>}{dot !== 'chat' && <span>{selected?.name.replace(/ Dot$/, '')}</span>}<ChevronDown size={14}/></button>
          <button type="button" className="home-tools-trigger" aria-expanded={toolsOpen} onClick={() => { setAttachmentsOpen(false); setDotSelectorOpen(false); setModelSelectorOpen(false); setToolsOpen(value => !value) }}><Sparkles size={15}/> Tools</button>
          {dot !== 'chat' && <button type="button" className="home-active-dot-clear" onClick={() => selectDot('chat')}>Automatic</button>}
        </div>
        {toolsOpen && <div className="home-tools-menu" role="menu" aria-label="JARVIS tools"><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setDotSelectorOpen(true) }}><Bot size={16}/><span><strong>Choose a Dot</strong><small>Route the next request to a specialist</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); onTaskMode?.() }}><Sparkles size={16}/><span><strong>Team Mode</strong><small>Delegate a task to the available Dots</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); onAssistant?.() }}><UserRound size={16}/><span><strong>Personal assistant</strong><small>Open memory, tasks and saved notes</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); onHistory?.() }}><Search size={16}/><span><strong>Search conversations</strong><small>Find a saved chat in history</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setImagePrompt(text.trim()); setImagePanelOpen(true) }}><ImagePlus size={16}/><span><strong>Create an image</strong><small>Generate with local SDXL Lightning or connected Gemini</small></span></button></div>}
        {commandPickerOpen && <div className="chat-command-picker" role="listbox" aria-label="Available JARVIS commands"><div className="chat-command-picker-head"><Search size={14}/><span>COMMANDS</span><small>Type to filter</small></div>{filteredCommands.map(command => <button type="button" role="option" key={command.name} onMouseDown={event => event.preventDefault()} onClick={() => { if (command.name === '/dot') { setDotSelectorOpen(true); setText('') } else if (command.name === '/image') { setImagePanelOpen(true); setText('') } else setText(`${command.name} `) }}><span className="chat-command-icon"><Bot size={16}/></span><span><strong>{command.name}</strong><small>{command.description}</small></span></button>)}{filteredCommands.length === 0 && <p>No matching commands</p>}</div>}
        {dotSelectorOpen && <div className="chat-dot-selector" role="dialog" aria-label="Choose an AI Dot"><div className="chat-dot-selector-head"><span><strong>Choose a Dot</strong><small>Select who handles your next message</small></span><button type="button" onClick={() => setDotSelectorOpen(false)} aria-label="Close Dot selector"><X size={17}/></button></div><button type="button" className={`chat-dot-option ${dot === 'chat' ? 'selected' : ''}`} aria-pressed={dot === 'chat'} onClick={() => selectDot('chat')}><span className="chat-dot-option-art"><Sparkles size={18}/></span><span><strong>Automatic</strong><small>JARVIS routes each task to a suitable agent</small></span>{dot === 'chat' ? <Check size={18}/> : <Circle size={14}/>}</button>{DOTS.filter(item => item.id !== 'jarvis').map(item => <button type="button" className={`chat-dot-option ${dot === item.id ? 'selected' : ''}`} key={item.id} aria-pressed={dot === item.id} onClick={() => selectDot(item.id)} style={{ '--dot-color': item.color } as React.CSSProperties}><DotArtwork dot={item.id} label={item.name} fallback={item.icon} className="chat-dot-option-art"/><span><strong>{item.name.replace(/ Dot$/, '')}</strong><small>{item.id === 'computer' ? 'Use Computer Control status and supported phone actions' : item.role}</small></span>{dot === item.id ? <Check size={18}/> : <Circle size={14}/>}</button>)}</div>}
        <textarea value={text} onFocus={dismiss} onChange={event => { dismiss(); setText(event.target.value) }} placeholder={ui[0]} aria-label="Ask anything" rows={2} enterKeyHint="enter" />
        <div className="home-composer-bottom">
          <button type="button" className="home-image-generate-toggle" aria-label="Open image generation" aria-expanded={imagePanelOpen} onClick={() => { setImagePrompt(text.trim() || imagePrompt); setImagePanelOpen(true) }}><ImagePlus size={18}/></button>
          <div className="home-attach-wrap">
            <button type="button" aria-label="Add attachment" onClick={() => { dismiss(); setAttachmentsOpen(!attachmentsOpen) }}><Paperclip size={19}/></button>
          {attachmentsOpen && <div className="home-attach-menu"><button type="button" onClick={() => { onCamera?.(); setAttachmentsOpen(false) }}>Camera</button><button type="button" onClick={() => { onPhotos?.(); setAttachmentsOpen(false) }}>Photo Library</button><button type="button" onClick={() => { onVideos?.(); setAttachmentsOpen(false) }}>Videos</button><button type="button" onClick={() => { onFiles?.(); setAttachmentsOpen(false) }}>Files</button><button type="button" onClick={() => { onDocuments?.(); setAttachmentsOpen(false) }}>Documents</button></div>}
          </div>
          <span className="home-composer-hint">{imagePreviews.length ? `${imagePreviews.length} image${imagePreviews.length === 1 ? '' : 's'} attached` : temporary ? 'Temporary' : 'Voice'}</span>
          {busy ? <button type="button" className="home-send" aria-label={imageGenerationActive ? 'Cancel image generation' : 'Stop generation'} onClick={onCancelImage}><Square size={16}/></button> : text.trim() || imagePreviews.length || filePreviews.length || videoPreviews.length ? <button type="submit" className="home-send" aria-label="Send" disabled={busy}><ArrowUp size={20}/></button> : <button type="button" className="home-send home-voice" aria-label="Talk to JARVIS" disabled={busy} onClick={() => onVoice(dot)}><AudioLines size={20}/></button>}
        </div>
      </form>
    </div>
    <dialog ref={studio} aria-label="Create an image" className="studio" onCancel={() => setImagePanelOpen(false)}>
      <form className="studio-form" onSubmit={event => {
        event.preventDefault()
        if (!imagePrompt.trim() || busy || (imageProvider === 'local' && !validSeed(seed))) return
        follow.current = true
        onGenerateImage?.(imagePrompt.trim(), imageProvider, imageMode, imageProvider === 'local'
          ? { seed: seed ? Number(seed) : undefined, negativePrompt: negative.trim() }
          : { edit })
        setShowConversation(true)
        setImageProvider('local')
        setEdit(false)
        setImagePanelOpen(false)
      }}>
        <header><strong>JARVIS IMAGE STUDIO</strong><button type="button" aria-label="Close image generation" onClick={() => setImagePanelOpen(false)}><X size={20}/></button></header>
        <label>Describe your image<textarea value={imagePrompt} onChange={event => setImagePrompt(event.target.value)} placeholder="Subject, setting, style and light" rows={3}/></label>
        <label>Engine<select value={imageProvider} onChange={event => setImageProvider(event.target.value as 'local' | 'gemini')}>
          <option value="local">Local On-Device - SDXL Lightning</option>
          <option disabled={!geminiAvailable} value="gemini">Gemini - {geminiAvailable ? 'Cloud' : 'Connect in Settings'}</option>
        </select></label>
        {imageProvider === 'local' ? <>
          <small>Fast SDXL Lightning profile: 4 inference steps at 1024 × 1024.</small>
          <details><summary>Advanced controls</summary>
            <label>Seed (optional)<input inputMode="numeric" placeholder="Random" value={seed} onChange={event => setSeed(event.target.value)}/></label>
            {!validSeed(seed) && <small role="alert">Enter an integer from 0 to 4294967295.</small>}
            <label>Negative prompt<input placeholder="Details to avoid" value={negative} onChange={event => setNegative(event.target.value)}/></label>
          </details>
          <small>Put key details first. Long prompts may be truncated. Local inference requires an online credit check. {temporary ? 'Temporary chat is excluded from history.' : 'The prompt syncs with chat history.'}</small>
        </> : <>
          <label><input type="checkbox" checked={edit} onChange={event => setEdit(event.target.checked)}/> Edit attached images or the last generated image</label>
          <small>Your prompt{edit ? ' and reference images' : ''} will be sent to Google Gemini. Charges may apply.</small>
        </>}
        {imageQuotaText && <small>{imageQuotaText}</small>}
        <button className="studio-submit" type="submit" disabled={!imagePrompt.trim() || busy || (imageProvider === 'local' ? !validSeed(seed) : !geminiAvailable)}>Generate Image</button>
      </form>
    </dialog>
  </section>
}
