import { useEffect, useState } from 'react'
import { ArrowUp, AudioLines, BookOpen, Bot, ChevronDown, Clock3, CornerUpLeft, Eye, FileText, ImagePlus, Paperclip, Search, ScanSearch, Sparkles, UserRound, X } from 'lucide-react'
import { DOTS, type ChatMessage, type DotId } from '../services/types'
import { filterChatCommands, parseChatCommand } from '../services/chat-commands'
import { VoiceOrb } from './VoiceOrb'
import { MessageContent } from './MessageContent'
import { GeneratedImageCard } from './GeneratedImageCard'
import { DotArtwork } from './DotArtwork'
import type { GeneratedImage } from '../services/generated-images'
import type { LocalImageMode } from '../services/local-image-prompt'

type Props = {
  name: string
  email?: string
  modelLabel?: string
  modelChoices?: { id: string; label: string; description: string; selected?: boolean; locked?: boolean }[]
  temporary?: boolean
  onMenu?: () => void
  onOpenModelSelector?: () => void
  onSelectModel?: (id: string) => void
  onTemporary?: () => void
  onUpgrade?: () => void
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
  onGenerateImage?: (prompt: string, provider: 'local' | 'gemini', mode: LocalImageMode) => void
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
}

export function HomeScreen({ name, modelLabel, modelChoices = [], temporary = false, onMenu, onOpenModelSelector, onSelectModel, onTemporary, onUpgrade, onAccount, onTaskMode, busy, phase = 'idle', historyCount = 0, initialAgent = 'chat', onActiveDotChange, onTeamCommand, messages = [], activity = '', imageQuotaText, generatedImages = [], onRegenerateImage, onGenerateImage, onCancelImage, onAsk, onVoice, onHistory, onAssistant, onCamera, onPhotos, onFiles, onDocuments, onVideos, imagePreviews = [], filePreviews = [], videoPreviews = [], notice = '', onRemoveImage, onRemoveFile, onRemoveVideo }: Props) {
  const [text, setText] = useState('')
  const [dot, setDot] = useState<DotId | 'chat'>(initialAgent)
  const [attachmentsOpen, setAttachmentsOpen] = useState(false)
  const [showConversation, setShowConversation] = useState(false)
  const [imagePanelOpen, setImagePanelOpen] = useState(false)
  const [imagePrompt, setImagePrompt] = useState('')
  const [imageProvider, setImageProvider] = useState<'local' | 'gemini'>('local')
  const [imageMode, setImageMode] = useState<'fast' | 'quality'>('fast')
  const [dotSelectorOpen, setDotSelectorOpen] = useState(false)
  const [modelSelectorOpen, setModelSelectorOpen] = useState(false)
  const commandQuery = text.match(/^\/([^\s]*)$/)?.[1] ?? ''
  const commandPickerOpen = text.startsWith('/') && !/\s/.test(text)
  const filteredCommands = filterChatCommands(commandQuery)
  useEffect(() => setDot(initialAgent), [initialAgent])
  const size = Math.min(210, Math.max(132, Math.min(window.innerWidth * .52, window.innerHeight * .29)))
  const selected = DOTS.find(item => item.id === dot)
  const imageGenerationActive = busy && /generating locally|generating an image with gemini|preparing core ml inference/i.test(activity)
  const selectDot = (next: DotId | 'chat') => { setDot(next); onActiveDotChange?.(next); setDotSelectorOpen(false) }
  const submitText = () => {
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
  return <section className={`home command-home phase-${phase}`}>
    <div className="home-particle-field" aria-hidden="true" />
    <header className="home-command-head app-topbar">
      <button className="topbar-menu-button" onClick={onMenu} aria-label="Open navigation drawer"><span>☰</span></button>
      <div className="topbar-model-wrap"><button className="topbar-model-select" onClick={() => { setModelSelectorOpen(value => !value); onOpenModelSelector?.() }} aria-expanded={modelSelectorOpen}><span>{modelLabel || 'Auto'}</span><ChevronDown size={15}/></button>{modelSelectorOpen && <div className="topbar-model-menu" role="listbox" aria-label="Choose AI model">{(modelChoices || []).map(choice => <button type="button" key={choice.id} disabled={choice.locked} className={choice.selected ? 'selected' : ''} onClick={() => { onSelectModel?.(choice.id); setModelSelectorOpen(false) }}><span><strong>{choice.label}</strong><small>{choice.description}</small></span>{choice.locked ? <small>LOCKED</small> : choice.selected ? <i>SELECTED</i> : null}</button>)}</div>}</div>
      <div className="topbar-actions"><button onClick={onTemporary} className={temporary ? 'is-active' : ''} aria-label={temporary ? 'Temporary chat is active' : 'Start temporary chat'} title="Temporary chat"><Eye size={17}/></button><button disabled className="topbar-upgrade" onClick={onUpgrade} title="Upgrade service is not configured">Upgrade</button><button className="topbar-avatar" onClick={onAccount} aria-label="Open account menu">{name.trim().slice(0, 1).toUpperCase() || <UserRound size={17}/>}</button></div>
    </header>
    <div className="home-command-hero">
      <div className="home-orb-wrap"><VoiceOrb phase={phase === 'executing' ? 'thinking' : phase} size={size}/></div>
      <div className="home-system-status"><i />{busy ? phase === 'executing' ? 'EXECUTING' : phase.toUpperCase() : 'JARVIS SYSTEM ONLINE'}</div>
      {messages.length === 0 && <div className="home-welcome"><h1>Your move{name ? `, ${name}` : ''}.</h1><p>What would you like to work on?</p></div>}
    </div>
    {(showConversation || messages.length > 0) && <section className="home-inline-conversation" aria-label="JARVIS conversation"><div className="home-inline-head"><strong>{selected?.name || 'JARVIS'} · CONVERSATION</strong></div><div className="home-inline-messages">{messages.map(message => { const messageImages = message.role === 'user' ? imagePreviews.filter(item => message.text.includes(item.name)) : []; const messageFiles = message.role === 'user' ? filePreviews.filter(item => message.text.includes(item.name)) : []; const messageVideos = videoPreviews.filter(item => message.text.includes(item.name)); const generated = (message.generatedImageIds || []).flatMap(id => { const image = generatedImages.find(item => item.id === id); return image ? [image] : [] }); return <article key={message.id} className={`home-inline-message ${message.role}`}><small>{message.role === 'user' ? 'YOU' : 'JARVIS'}</small><MessageContent text={message.text || (busy ? activity || 'Thinking…' : '')}/>{generated.map(image => <GeneratedImageCard key={image.id} image={image} onRegenerate={onRegenerateImage}/>)}{messageImages.length > 0 && <div className="home-message-attachments">{messageImages.map((item, index) => <img key={`${item.name}-${index}`} src={item.preview} alt={item.name}/>)}</div>}{messageFiles.map((file, index) => <div className="home-message-file" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{(file.bytes / 1024).toFixed(0)} KB · attached document</small></span></div>)}{messageVideos.map(video => <video key={video.id} className="chat-video-preview" src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Video ${video.name}`} />)}</article> })}{busy && !messages.at(-1)?.text && <div className="home-inline-thinking">{activity || 'JARVIS is thinking…'}</div>}</div></section>}
    <div className="home-composer-zone">
      {temporary && <div className="temporary-chat-note" role="status">Temporary chat · excluded from account history and cleared when you leave it</div>}
      {messages.length === 0 && <div className="home-suggestions" aria-label="Suggested actions"><button type="button" onClick={() => { setText('Help me explore and learn about '); document.querySelector<HTMLTextAreaElement>('.home-ask textarea')?.focus() }}><BookOpen size={17}/><span>Explore or learn something</span><ChevronDown size={14}/></button><button type="button" onClick={() => { setImagePanelOpen(true); setImagePrompt('') }}><ScanSearch size={17}/><span>Image and visual assistance</span><ChevronDown size={14}/></button><button type="button" onClick={onHistory}><CornerUpLeft size={17}/><span>Continue a previous task</span><ChevronDown size={14}/></button></div>}
      {messages.length === 0 && <div className="home-chat-task-toggle"><span className="selected">Chat</span><button type="button" onClick={onTaskMode}>Task</button></div>}
      {imagePreviews.length > 0 && <div className="home-image-previews">{imagePreviews.map((item, index) => <div className="home-image-preview" key={`${item.name}-${index}`}><img src={item.preview} alt={item.name}/><button onClick={() => onRemoveImage?.(index)} aria-label={`Remove ${item.name}`}><X size={13}/></button></div>)}</div>}
      {filePreviews.map((file, index) => <div className="home-file-preview" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{file.mimeType} · {(file.bytes / 1024).toFixed(0)} KB · {file.truncated ? 'text truncated at 30,000 characters' : 'text extracted locally'}</small></span><button onClick={() => onRemoveFile?.(index)} aria-label={`Remove ${file.name}`}><X size={14}/></button></div>)}
      {videoPreviews.map((video, index) => <div className="home-video-preview" key={video.id}><video src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Preview ${video.name}`}/><span><strong>{video.name}</strong><small>{video.mimeType} · {(video.bytes / 1024 / 1024).toFixed(1)} MB{video.duration ? ` · ${Math.floor(video.duration / 60)}:${String(Math.floor(video.duration % 60)).padStart(2, '0')}` : ''}</small></span><button onClick={() => onRemoveVideo?.(index)} aria-label={`Remove ${video.name}`}><X size={14}/></button></div>)}
      <form className="home-ask command-composer" onSubmit={event => { event.preventDefault(); submitText() }}>
        {imageQuotaText && <div className="image-quota-line">{imageQuotaText}</div>}
        <div className="home-composer-top">
          <button type="button" className={`home-agent-select ${dot !== 'chat' ? 'dot-selected' : ''}`} aria-expanded={dotSelectorOpen} aria-label={dot === 'chat' ? 'Choose an AI Dot' : `Selected Dot: ${selected?.name}. Change Dot`} onClick={() => setDotSelectorOpen(value => !value)}><span className="home-agent-dot"/>{dot !== 'chat' && <span>{selected?.name.replace(/ Dot$/, '')}</span>}<ChevronDown size={14}/></button>
          {dot !== 'chat' && <button type="button" className="home-active-dot-clear" onClick={() => selectDot('chat')}>Automatic</button>}
        </div>
        {commandPickerOpen && <div className="chat-command-picker" role="listbox" aria-label="Available JARVIS commands"><div className="chat-command-picker-head"><Search size={14}/><span>COMMANDS</span><small>Type to filter</small></div>{filteredCommands.map(command => <button type="button" role="option" key={command.name} onMouseDown={event => event.preventDefault()} onClick={() => { if (command.name === '/dot') { setDotSelectorOpen(true); setText('') } else if (command.name === '/image') { setImagePanelOpen(true); setText('') } else setText(`${command.name} `) }}><span className="chat-command-icon"><Bot size={16}/></span><span><strong>{command.name}</strong><small>{command.description}</small></span></button>)}{filteredCommands.length === 0 && <p>No matching commands</p>}</div>}
        {dotSelectorOpen && <div className="chat-dot-selector" role="dialog" aria-label="Choose an AI Dot"><div className="chat-dot-selector-head"><span><strong>Choose a Dot</strong><small>Select who handles your next message</small></span><button type="button" onClick={() => setDotSelectorOpen(false)} aria-label="Close Dot selector"><X size={17}/></button></div><button type="button" className={`chat-dot-option ${dot === 'chat' ? 'selected' : ''}`} onClick={() => selectDot('chat')}><span className="chat-dot-option-art"><Sparkles size={18}/></span><span><strong>Automatic</strong><small>JARVIS routes each task to a suitable agent</small></span><i>READY</i></button>{DOTS.filter(item => item.id !== 'jarvis').map(item => <button type="button" className={`chat-dot-option ${dot === item.id ? 'selected' : ''}`} key={item.id} onClick={() => selectDot(item.id)} style={{ '--dot-color': item.color } as React.CSSProperties}><DotArtwork dot={item.id} label={item.name} fallback={item.icon} className="chat-dot-option-art"/><span><strong>{item.name.replace(/ Dot$/, '')}</strong><small>{item.id === 'computer' ? 'Use Computer Control status and supported phone actions' : item.role}</small></span><i>{busy && dot === item.id ? 'WORKING' : 'READY'}</i></button>)}</div>}
        <textarea value={text} onChange={event => setText(event.target.value)} placeholder="Ask anything..." aria-label="Ask anything" rows={2} enterKeyHint="send" />
        <div className="home-composer-bottom">
          <button type="button" className="home-image-generate-toggle" aria-label="Open image generation" aria-expanded={imagePanelOpen} onClick={() => setImagePanelOpen(value => !value)}><ImagePlus size={18}/></button>
          <div className="home-attach-wrap">
            <button type="button" aria-label="Add attachment" onClick={() => setAttachmentsOpen(value => !value)}><Paperclip size={19}/></button>
          {attachmentsOpen && <div className="home-attach-menu"><button type="button" onClick={() => { onCamera?.(); setAttachmentsOpen(false) }}>Camera</button><button type="button" onClick={() => { onPhotos?.(); setAttachmentsOpen(false) }}>Photo Library</button><button type="button" onClick={() => { onVideos?.(); setAttachmentsOpen(false) }}>Videos</button><button type="button" onClick={() => { onFiles?.(); setAttachmentsOpen(false) }}>Files</button><button type="button" onClick={() => { onDocuments?.(); setAttachmentsOpen(false) }}>Documents</button></div>}
          </div>
          <span className="home-composer-hint">{imagePreviews.length ? `${imagePreviews.length} image${imagePreviews.length === 1 ? '' : 's'} attached` : 'Private conversation'}</span>
          {text.trim() || imagePreviews.length || filePreviews.length || videoPreviews.length ? <button type="submit" className="home-send" aria-label="Send" disabled={busy}><ArrowUp size={20}/></button> : <button type="button" className="home-send home-voice" aria-label="Talk to JARVIS" disabled={busy} onClick={() => onVoice(dot)}><AudioLines size={20}/></button>}
        </div>
      </form>
      {imagePanelOpen && <form className="image-generation-panel" onSubmit={event => { event.preventDefault(); if (imagePrompt.trim() && !busy) { onGenerateImage?.(imagePrompt.trim(), imageProvider, imageMode); setShowConversation(true) } }}>
        <div className="image-generation-panel-head"><div><span>JARVIS IMAGE STUDIO</span><strong>Create an image</strong></div><button type="button" aria-label="Close image generation" onClick={() => setImagePanelOpen(false)}><X size={17}/></button></div>
        <label className="image-provider-select"><span>Provider</span><select value={imageProvider} onChange={event => setImageProvider(event.target.value as 'local' | 'gemini')}><option value="local">Local On-Device · Private</option><option value="gemini">Gemini · Cloud</option></select></label>
        {imageProvider === 'gemini' && <p className="image-provider-disclosure">Your prompt is sent to Google Gemini. Cloud access and charges may apply.</p>}
        {imageProvider === 'local' && <label className="image-provider-select"><span>Generation mode</span><select value={imageMode} onChange={event => setImageMode(event.target.value as 'fast' | 'quality')}><option value="fast">Fast · 12 steps · 384 px output</option><option value="quality">Quality · 28 steps · 512 px output</option></select></label>}
        <label className="image-generation-prompt"><span>Describe your image</span><textarea value={imagePrompt} onChange={event => setImagePrompt(event.target.value)} placeholder="A cinematic view of…" rows={3}/></label>
        {busy && activity.toLowerCase().includes('generat') && <div className="image-generation-progress" role="status"><span>{activity}</span><progress max={100} value={Number(activity.match(/(\d+)%/)?.[1] || 0)}/></div>}
        <div className="image-generation-actions"><button className="image-generation-submit" type="submit" disabled={!imagePrompt.trim() || busy}><Sparkles size={16}/>{imageGenerationActive ? 'Generating…' : 'Generate Image'}</button>{imageGenerationActive && onCancelImage && <button className="image-generation-cancel" type="button" onClick={onCancelImage} aria-label="Cancel image generation"><X size={16}/><span>Cancel</span></button>}</div>
        {imageQuotaText && <small className="image-generation-quota">{imageQuotaText}</small>}
      </form>}
      {notice && <div className="home-attachment-notice" role="status">{notice}</div>}
    </div>
  </section>
}
