import { useEffect, useState } from 'react'
import { ArrowUp, AudioLines, ChevronDown, Clock3, FileText, ImagePlus, Paperclip, Sparkles, X } from 'lucide-react'
import { DOTS, type ChatMessage, type DotId } from '../services/types'
import { VoiceOrb } from './VoiceOrb'
import { MessageContent } from './MessageContent'
import { GeneratedImageCard } from './GeneratedImageCard'
import { DotArtwork } from './DotArtwork'
import type { GeneratedImage } from '../services/generated-images'
import type { LocalImageMode } from '../services/local-image-prompt'

type Props = {
  name: string
  busy: boolean
  phase?: 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing'
  historyCount?: number
  initialAgent?: DotId | 'chat'
  messages?: ChatMessage[]
  activity?: string
  imageQuotaText?: string
  generatedImages?: GeneratedImage[]
  onRegenerateImage?: (image: GeneratedImage) => void
  onGenerateImage?: (prompt: string, provider: 'local' | 'gemini', mode: LocalImageMode) => void
  onCancelImage?: () => void
  onAsk: (text: string, dot: DotId | 'chat') => void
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

export function HomeScreen({ name, busy, phase = 'idle', historyCount = 0, initialAgent = 'chat', messages = [], activity = '', imageQuotaText, generatedImages = [], onRegenerateImage, onGenerateImage, onCancelImage, onAsk, onVoice, onHistory, onAssistant, onCamera, onPhotos, onFiles, onDocuments, onVideos, imagePreviews = [], filePreviews = [], videoPreviews = [], notice = '', onRemoveImage, onRemoveFile, onRemoveVideo }: Props) {
  const [text, setText] = useState('')
  const [dot, setDot] = useState<DotId | 'chat'>(initialAgent)
  const [agentsOpen, setAgentsOpen] = useState(false)
  const [attachmentsOpen, setAttachmentsOpen] = useState(false)
  const [showConversation, setShowConversation] = useState(false)
  const [imagePanelOpen, setImagePanelOpen] = useState(false)
  const [imagePrompt, setImagePrompt] = useState('')
  const [imageProvider, setImageProvider] = useState<'local' | 'gemini'>('local')
  const [imageMode, setImageMode] = useState<'fast' | 'quality'>('fast')
  useEffect(() => setDot(initialAgent), [initialAgent])
  const size = Math.min(210, Math.max(132, Math.min(window.innerWidth * .52, window.innerHeight * .29)))
  const selected = DOTS.find(item => item.id === dot)
  const imageGenerationActive = busy && /generating locally|generating an image with gemini|preparing core ml inference/i.test(activity)
  return <section className={`home command-home phase-${phase}`}>
    <div className="home-particle-field" aria-hidden="true" />
    <header className="home-command-head">
      <div className="home-greeting-mark"><Sparkles size={19}/></div>
      <div><small>PERSONAL INTELLIGENCE</small><strong>Hello, {name || 'JARVIS user'}</strong></div>
      <button className="home-history" onClick={onHistory} aria-label="Conversation history"><Clock3 size={19}/>{historyCount > 0 && <i>{historyCount}</i>}</button>
    </header>
    <div className="home-command-hero">
      <div className="home-orb-wrap"><VoiceOrb phase={phase === 'executing' ? 'thinking' : phase} size={size}/></div>
      <div className="home-system-status"><i />{busy ? phase === 'executing' ? 'EXECUTING' : phase.toUpperCase() : 'JARVIS SYSTEM ONLINE'}</div>
    </div>
    {(showConversation || messages.length > 0) && <section className="home-inline-conversation" aria-label="JARVIS conversation"><div className="home-inline-head"><strong>{selected?.name || 'JARVIS'} · CONVERSATION</strong></div><div className="home-inline-messages">{messages.map(message => { const messageImages = message.role === 'user' ? imagePreviews.filter(item => message.text.includes(item.name)) : []; const messageFiles = message.role === 'user' ? filePreviews.filter(item => message.text.includes(item.name)) : []; const messageVideos = videoPreviews.filter(item => message.text.includes(item.name)); const generated = (message.generatedImageIds || []).flatMap(id => { const image = generatedImages.find(item => item.id === id); return image ? [image] : [] }); return <article key={message.id} className={`home-inline-message ${message.role}`}><small>{message.role === 'user' ? 'YOU' : 'JARVIS'}</small><MessageContent text={message.text || (busy ? activity || 'Thinking…' : '')}/>{generated.map(image => <GeneratedImageCard key={image.id} image={image} onRegenerate={onRegenerateImage}/>)}{messageImages.length > 0 && <div className="home-message-attachments">{messageImages.map((item, index) => <img key={`${item.name}-${index}`} src={item.preview} alt={item.name}/>)}</div>}{messageFiles.map((file, index) => <div className="home-message-file" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{(file.bytes / 1024).toFixed(0)} KB · attached document</small></span></div>)}{messageVideos.map(video => <video key={video.id} className="chat-video-preview" src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Video ${video.name}`} />)}</article> })}{busy && !messages.at(-1)?.text && <div className="home-inline-thinking">{activity || 'JARVIS is thinking…'}</div>}</div></section>}
    <div className="home-composer-zone">
      {imagePreviews.length > 0 && <div className="home-image-previews">{imagePreviews.map((item, index) => <div className="home-image-preview" key={`${item.name}-${index}`}><img src={item.preview} alt={item.name}/><button onClick={() => onRemoveImage?.(index)} aria-label={`Remove ${item.name}`}><X size={13}/></button></div>)}</div>}
      {filePreviews.map((file, index) => <div className="home-file-preview" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{file.mimeType} · {(file.bytes / 1024).toFixed(0)} KB · {file.truncated ? 'text truncated at 30,000 characters' : 'text extracted locally'}</small></span><button onClick={() => onRemoveFile?.(index)} aria-label={`Remove ${file.name}`}><X size={14}/></button></div>)}
      {videoPreviews.map((video, index) => <div className="home-video-preview" key={video.id}><video src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Preview ${video.name}`}/><span><strong>{video.name}</strong><small>{video.mimeType} · {(video.bytes / 1024 / 1024).toFixed(1)} MB{video.duration ? ` · ${Math.floor(video.duration / 60)}:${String(Math.floor(video.duration % 60)).padStart(2, '0')}` : ''}</small></span><button onClick={() => onRemoveVideo?.(index)} aria-label={`Remove ${video.name}`}><X size={14}/></button></div>)}
      <form className="home-ask command-composer" onSubmit={event => { event.preventDefault(); if ((text.trim() || imagePreviews.length || filePreviews.length || videoPreviews.length) && !busy) { onAsk(text, dot); setShowConversation(true); setText('') } }}>
        {imageQuotaText && <div className="image-quota-line">{imageQuotaText}</div>}
        <div className="home-composer-top">
          <button type="button" className="home-agent-select" aria-expanded={agentsOpen} onClick={() => setAgentsOpen(value => !value)}><span className="home-agent-dot"/><span>{selected?.name || 'JARVIS'}</span><ChevronDown size={14}/></button>
          {agentsOpen && <div className="home-agent-menu">{[{ id: 'chat', name: 'JARVIS Assistant' }, ...DOTS].map(agent => <button key={agent.id} type="button" className={dot === agent.id ? 'selected' : ''} onClick={() => { setDot(agent.id as DotId | 'chat'); setAgentsOpen(false) }}>{agent.id === 'chat' ? <span className="home-agent-dot" aria-hidden="true"/> : <DotArtwork dot={agent.id as DotId} label={agent.name} fallback={'icon' in agent ? agent.icon : '✦'} className="home-agent-art"/>}{agent.name}</button>)}</div>}
        </div>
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
