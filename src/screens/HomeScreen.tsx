import { useEffect, useState } from 'react'
import { ArrowUp, AudioLines, ChevronDown, Clock3, FileText, ImagePlus, Paperclip, Sparkles, X } from 'lucide-react'
import { DOTS, type ChatMessage, type DotId } from '../services/types'
import { VoiceOrb } from './VoiceOrb'

type Props = {
  name: string
  busy: boolean
  phase?: 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing'
  historyCount?: number
  initialAgent?: DotId | 'chat'
  messages?: ChatMessage[]
  activity?: string
  onAsk: (text: string, dot: DotId | 'chat') => void
  onVoice: (dot: DotId | 'chat') => void
  onHistory?: () => void
  onAssistant?: () => void
  onCamera?: () => void
  onPhotos?: () => void
  onFiles?: () => void
  imagePreviews?: { name: string; preview: string }[]
  filePreviews?: { name: string; bytes: number; truncated?: boolean }[]
  notice?: string
  onRemoveImage?: (index: number) => void
  onRemoveFile?: (index: number) => void
}

export function HomeScreen({ name, busy, phase = 'idle', historyCount = 0, initialAgent = 'chat', messages = [], activity = '', onAsk, onVoice, onHistory, onAssistant, onCamera, onPhotos, onFiles, imagePreviews = [], filePreviews = [], notice = '', onRemoveImage, onRemoveFile }: Props) {
  const [text, setText] = useState('')
  const [dot, setDot] = useState<DotId | 'chat'>(initialAgent)
  const [agentsOpen, setAgentsOpen] = useState(false)
  const [attachmentsOpen, setAttachmentsOpen] = useState(false)
  const [showConversation, setShowConversation] = useState(false)
  useEffect(() => setDot(initialAgent), [initialAgent])
  const size = Math.min(310, Math.max(210, Math.min(window.innerWidth * .7, window.innerHeight * .36)))
  const selected = DOTS.find(item => item.id === dot)
  return <section className={`home command-home phase-${phase}`}>
    <div className="home-particle-field" aria-hidden="true" />
    <header className="home-command-head">
      <div className="home-greeting-mark"><Sparkles size={19}/></div>
      <div><small>PERSONAL INTELLIGENCE</small><strong>Hello, {name || 'JARVIS user'}</strong></div>
      <button className="home-history" onClick={onHistory} aria-label="Conversation history"><Clock3 size={19}/>{historyCount > 0 && <i>{historyCount}</i>}</button>
    </header>
    <div className="home-command-hero">
      <div className="home-orb-wrap"><VoiceOrb phase={phase === 'executing' ? 'thinking' : phase} size={size}/></div>
      <div className="home-system-status"><i />{busy ? phase === 'executing' ? 'EXECUTING' : 'PROCESSING' : 'JARVIS SYSTEM ONLINE'}</div>
      <h1>How can I help<br className="home-title-break"/> you today?</h1>
      <p>Ideas, work, and everyday plans. All in one place.</p>
    </div>
    {showConversation && <section className="home-inline-conversation" aria-label="JARVIS conversation"><div className="home-inline-head"><strong>LIVE CONVERSATION</strong><button onClick={() => setShowConversation(false)}>Return to orb</button></div><div className="home-inline-messages">{messages.map(message => <article key={message.id} className={`home-inline-message ${message.role}`}><small>{message.role === 'user' ? 'YOU' : 'JARVIS'}</small><p>{message.text || (busy ? activity || 'Thinking…' : '')}</p></article>)}{busy && !messages.at(-1)?.text && <div className="home-inline-thinking">{activity || 'JARVIS is thinking…'}</div>}</div></section>}
    <div className="home-conversation-actions">
      <button onClick={onAssistant}><Sparkles size={15}/> Personal assistant</button>
      <button onClick={onHistory}><Clock3 size={15}/> History</button>
    </div>
    <div className="home-composer-zone">
      <div className="home-image-previews">{imagePreviews.map((item, index) => <div className="home-image-preview" key={`${item.name}-${index}`}><img src={item.preview} alt={item.name}/><button onClick={() => onRemoveImage?.(index)} aria-label={`Remove ${item.name}`}><X size={13}/></button></div>)}</div>
      {filePreviews.map((file, index) => <div className="home-file-preview" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{(file.bytes / 1024).toFixed(0)} KB · {file.truncated ? 'text truncated at 30,000 characters' : 'text extracted locally'}</small></span><button onClick={() => onRemoveFile?.(index)} aria-label={`Remove ${file.name}`}><X size={14}/></button></div>)}
      <form className="home-ask command-composer" onSubmit={event => { event.preventDefault(); if (text.trim() && !busy) { onAsk(text, dot); setShowConversation(true); setText('') } }}>
        <div className="home-composer-top">
          <button type="button" className="home-agent-select" aria-expanded={agentsOpen} onClick={() => setAgentsOpen(value => !value)}><span className="home-agent-dot"/><span>{selected?.name || 'JARVIS'}</span><ChevronDown size={14}/></button>
          {agentsOpen && <div className="home-agent-menu">{[{ id: 'chat', name: 'JARVIS Assistant' }, ...DOTS].map(agent => <button key={agent.id} type="button" className={dot === agent.id ? 'selected' : ''} onClick={() => { setDot(agent.id as DotId | 'chat'); setAgentsOpen(false) }}>{agent.name}</button>)}</div>}
        </div>
        <textarea value={text} onChange={event => setText(event.target.value)} placeholder="Ask anything..." aria-label="Ask anything" rows={2} enterKeyHint="send" />
        <div className="home-composer-bottom">
          <div className="home-attach-wrap">
            <button type="button" aria-label="Add attachment" onClick={() => setAttachmentsOpen(value => !value)}><Paperclip size={19}/></button>
            {attachmentsOpen && <div className="home-attach-menu"><button type="button" onClick={() => { onCamera?.(); setAttachmentsOpen(false) }}>Take photo</button><button type="button" onClick={() => { onPhotos?.(); setAttachmentsOpen(false) }}>Photo library</button><button type="button" onClick={() => { onFiles?.(); setAttachmentsOpen(false) }}>Choose file</button></div>}
          </div>
          <span className="home-composer-hint">{imagePreviews.length ? `${imagePreviews.length} image${imagePreviews.length === 1 ? '' : 's'} attached` : 'Private conversation'}</span>
          {text.trim() ? <button type="submit" className="home-send" aria-label="Send" disabled={busy}><ArrowUp size={20}/></button> : <button type="button" className="home-send home-voice" aria-label="Talk to JARVIS" disabled={busy} onClick={() => onVoice(dot)}><AudioLines size={20}/></button>}
        </div>
      </form>
      <div className="home-capability-note"><ImagePlus size={13}/> Ask about photos, screenshots, or attached documents.</div>
      {notice && <div className="home-attachment-notice" role="status">{notice}</div>}
    </div>
  </section>
}
