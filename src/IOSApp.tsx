import { useEffect, useMemo, useRef, useState } from 'react'
import { registerPlugin } from '@capacitor/core'
import { Activity, ArrowUp, Bot, Check, ChevronRight, CircleStop, Cpu, MessageCircle, Mic, Plus, Radio, Settings, ShieldCheck, Smartphone, Sparkles, Square, Trash2, Volume2, X } from 'lucide-react'
import { DOTS, type ChatMessage, type Conversation, type DotId } from './services/types'
import { loadConversations, loadSettings, loadSkydiveHistory, newConversation, saveConversations, saveSettings, saveSkydiveHistory, type MobileSettings, type MobileTheme, type SkydiveRecord } from './services/storage'
import { providers } from './services/provider'
import { runSkydive, type SkydiveStep } from './services/skydive'
import { PhoneControlScreen } from './screens/PhoneControlScreen'
import './ios-app.css'

type Tab = 'dots' | 'skydive' | 'chat' | 'phone' | 'settings'
const makeMessage = (role: ChatMessage['role'], text: string, dot?: DotId): ChatMessage => ({ id: crypto.randomUUID(), role, text, createdAt: Date.now(), dot })

export function IOSApp() {
  const [tab, setTab] = useState<Tab>('dots')
  const [settings, setSettings] = useState<MobileSettings>(loadSettings)
  const [conversations, setConversations] = useState(loadConversations)
  const [providerStatus, setProviderStatus] = useState({ available: false, name: 'Checking on-device model…', detail: 'Checking Apple Foundation Models on this device.' })
  const [conversation, setConversation] = useState<Conversation>(() => newConversation('chat'))
  const [selectedDot, setSelectedDot] = useState<DotId>(settings.selectedDot)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [skydiveTask, setSkydiveTask] = useState('')
  const [steps, setSteps] = useState<SkydiveStep[]>([])
  const [skydiveResult, setSkydiveResult] = useState('')
  const [skydiveHistory, setSkydiveHistory] = useState<SkydiveRecord[]>(loadSkydiveHistory)
  const [voiceState, setVoiceState] = useState<'off' | 'listening' | 'speaking'>('off')
  const [modelTest, setModelTest] = useState('')
  const [showSetup, setShowSetup] = useState(!localStorage.getItem('jarvis.mobile.setup.v1'))
  const abortRef = useRef<AbortController | null>(null)
  const messagesEnd = useRef<HTMLDivElement>(null)
  const voiceRef = useRef<any>(null)
  const voiceListeners = useRef<{ remove(): Promise<void> }[]>([])
  const provider = providers[settings.provider]
  const clearVoiceListeners = async () => { const current = voiceListeners.current; voiceListeners.current = []; await Promise.all(current.map(listener => listener.remove())) }

  useEffect(() => { void providers.foundation.status().then(status => setProviderStatus({ available: status.available, name: status.name, detail: status.detail })) }, [])
  useEffect(() => { saveConversations(conversations) }, [conversations])
  useEffect(() => { saveSettings(settings) }, [settings])
  useEffect(() => { messagesEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [conversation.messages, busy])
  useEffect(() => () => { abortRef.current?.abort() }, [])

  const activeDot = useMemo(() => DOTS.find(dot => dot.id === selectedDot)!, [selectedDot])
  const activeProviderReady = settings.provider === 'foundation' && providerStatus.available
  const activeProviderName = settings.provider === 'foundation' ? providerStatus.name : 'llama.cpp · GGUF'
  const activeProviderDetail = settings.provider === 'foundation' ? providerStatus.detail : 'Native GGUF runtime is not bundled.'
  const persistConversation = (updated: Conversation) => {
    setConversation(updated)
    setConversations(old => [updated, ...old.filter(item => item.id !== updated.id)].slice(0, 60))
  }
  const openDot = (dot: DotId) => {
    setSelectedDot(dot); setSettings(old => ({ ...old, selectedDot: dot }))
    const previous = conversations.find(item => item.dot === dot)
    setConversation(previous || newConversation(dot)); setTab('chat'); setError('')
  }
  const newChat = (dot: Conversation['dot'] = 'chat') => { if (busy) stop(); setConversation(newConversation(dot)); if (dot !== 'chat') setSelectedDot(dot); setError('') }

  const send = async (text = draft) => {
    const prompt = text.trim()
    if (!prompt || busy) return
    setError('')
    const userMessage = makeMessage('user', prompt, selectedDot)
    const current = { ...conversation, dot: tab === 'chat' ? selectedDot : conversation.dot, title: conversation.messages.length ? conversation.title : prompt.slice(0, 48), messages: [...conversation.messages, userMessage], updatedAt: Date.now() }
    persistConversation(current); setDraft(''); setBusy(true)
    const controller = new AbortController(); abortRef.current = controller
    let streamed = ''
    const placeholder = makeMessage('assistant', '', selectedDot)
    persistConversation({ ...current, messages: [...current.messages, placeholder] })
    try {
      const history = current.messages.slice(-10).map(message => `${message.role === 'user' ? 'User' : activeDot.name}: ${message.text}`).join('\n')
      const answer = await provider.generate({
        conversationId: conversation.id,
        system: activeDot.system,
        prompt: `${history}\n\nRespond to the latest user message.`,
        signal: controller.signal,
        onText: value => {
          streamed = value
          setConversation(latest => ({ ...latest, messages: latest.messages.map(message => message.id === placeholder.id ? { ...message, text: value } : message) }))
        },
      })
      const final = answer || streamed
      persistConversation({ ...current, messages: [...current.messages, { ...placeholder, text: final }], updatedAt: Date.now() })
      if (settings.speakReplies) await speak(final)
    } catch (cause) {
      if (!controller.signal.aborted && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(String(cause))
      persistConversation({ ...current, messages: current.messages, updatedAt: Date.now() })
    } finally { setBusy(false); abortRef.current = null; setVoiceState('off') }
  }

  const stop = () => { abortRef.current?.abort(); void provider.cancel(conversation.id); setBusy(false) }
  const speak = async (text: string) => {
    try {
      const Voice = registerPlugin<any>('JarvisVoice')
      voiceRef.current = Voice
      await clearVoiceListeners()
      voiceListeners.current.push(await Voice.addListener('speechState', (event: { state: string }) => { if (event.state === 'idle') setVoiceState('off') }))
      setVoiceState('speaking')
      await Voice.speak({ text, language: settings.language })
    }
    catch { setError('Native speech output is unavailable in this build.'); setVoiceState('off') }
  }
  const stopSpeaking = async () => { try { await voiceRef.current?.stopSpeaking() } finally { setVoiceState('off') } }
  const listen = async () => {
    if (voiceState === 'listening') {
      try { await voiceRef.current?.stopRecognition(); await clearVoiceListeners() } finally { setVoiceState('off') }
      return
    }
    try {
      const Voice = registerPlugin<any>('JarvisVoice')
      voiceRef.current = Voice
      voiceListeners.current.push(await Voice.addListener('transcription', (event: { text: string; final: boolean }) => {
        setDraft(event.text)
        if (event.final && event.text.trim()) { void Voice.stopRecognition(); void clearVoiceListeners(); setVoiceState('off'); void send(event.text) }
      }))
      voiceListeners.current.push(await Voice.addListener('voiceError', (event: { message: string }) => { setVoiceState('off'); setError(`Speech recognition stopped: ${event.message}`); void clearVoiceListeners() }))
      await Voice.startRecognition({ language: settings.language })
      setVoiceState('listening'); setError('')
    } catch (cause) { await clearVoiceListeners(); setVoiceState('off'); setError(`Speech recognition did not start: ${String(cause)}`) }
  }

  const launchSkydive = async () => {
    const task = skydiveTask.trim(); if (!task || busy) return
    setBusy(true); setError(''); setSkydiveResult('')
    const controller = new AbortController(); abortRef.current = controller
    try {
      const result = await runSkydive(task, provider, controller.signal, (next, text) => { setSteps(next); if (text) setSkydiveResult(text) })
      const record = { id: crypto.randomUUID(), task, result: result.finalText, createdAt: Date.now(), steps: result.steps.map(({ dot, state }) => ({ dot, state })) }
      setSkydiveHistory(old => { const next = [record, ...old].slice(0, 40); saveSkydiveHistory(next); return next })
    }
    catch (cause) { if (!controller.signal.aborted && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(String(cause)) }
    finally { setBusy(false); abortRef.current = null }
  }
  const testLocalModel = async () => {
    setModelTest('Running a real local inference check…'); setError('')
    try {
      const result = await provider.generate({ conversationId: `model-check-${crypto.randomUUID()}`, system: 'Reply with a short confirmation that you are the selected JARVIS local provider.', prompt: 'Reply with: Local inference is responding.', onText: value => setModelTest(value) })
      setModelTest(`Inference completed on device: ${result}`)
    } catch (cause) { setModelTest(`Test failed: ${String(cause)}`) }
  }

  const nav = [
    { id: 'dots' as const, label: 'Dots', icon: Bot },
    { id: 'skydive' as const, label: 'Skydive', icon: Radio },
    { id: 'chat' as const, label: 'Normal Chat', icon: MessageCircle },
    { id: 'phone' as const, label: 'Phone Control', icon: Smartphone },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ]

  return <div className="mobile-shell" data-theme={settings.theme}>
    <header className="mobile-header"><div className="mobile-brand"><span className="mobile-mark"><span/></span><div><strong>JARVIS</strong><small>PERSONAL INTELLIGENCE</small></div></div><span className={`mobile-provider-dot ${activeProviderReady ? 'ready' : ''}`} title={activeProviderDetail}/></header>
    <main className="mobile-content">
      {tab === 'dots' && <section className="mobile-page dots-home">
        <div className="dots-status-line"><span className="mobile-eyebrow">JARVIS INTELLIGENCE</span><span className={`availability-pill ${activeProviderReady ? 'online' : 'offline'}`}><i/>{activeProviderReady ? 'ON DEVICE' : 'MODEL UNAVAILABLE'}</span></div>
        <div className="hero-orb-stage" aria-label="JARVIS identity visualization"><div className="hero-orb"><i className="orb-arc arc-a"/><i className="orb-arc arc-b"/><i className="orb-arc arc-c"/><i className="orb-core"/><i className="orb-flare flare-a"/><i className="orb-flare flare-b"/></div><span className="orb-caption">LOCAL INTELLIGENCE · {activeProviderReady ? 'READY' : 'STANDBY'}</span></div>
        <div className="dots-welcome"><span>Hello.</span><h1>How can I help<br/>you today?</h1><p>Choose a specialist to start a private conversation.</p></div>
        <article className={`mobile-model-banner ${activeProviderReady ? 'is-ready' : ''}`}><span className="mobile-model-icon"><Cpu size={17}/></span><div><strong>{activeProviderName}</strong><small>{activeProviderDetail}</small></div><span className="mobile-model-state">{activeProviderReady ? 'READY' : 'CHECK'}</span></article>
        <div className="agent-section-head"><div><span className="mobile-eyebrow">YOUR SPECIALISTS</span><small>Six focused ways to work with JARVIS</small></div><span>{DOTS.length} DOTS</span></div>
        <div className="mobile-dot-list">{DOTS.map((dot, index) => <button className="mobile-dot-card" key={dot.id} onClick={() => openDot(dot.id)} style={{ '--dot-color': dot.color } as React.CSSProperties}><span className="mobile-dot-orb">{dot.icon}</span><span className="mobile-dot-copy"><strong>{dot.name}</strong><small>{dot.role}</small></span><span className={`dot-readiness ${activeProviderReady ? 'ready' : ''}`}><i/>{activeProviderReady ? 'READY' : 'WAITING'}</span><ChevronRight size={15}/></button>)}</div>
        <button className="mobile-secondary-action" onClick={() => setTab('skydive')}><Sparkles size={16}/> Bring the Dots together <ChevronRight size={15}/></button>
        {conversations.length > 0 && <><div className="mobile-section-title"><span>RECENT CONVERSATIONS</span><span>ON DEVICE</span></div><div className="mobile-history-list">{conversations.slice(0, 6).map(item => <button key={item.id} onClick={() => { setConversation(item); if (item.dot !== 'chat') setSelectedDot(item.dot); setTab('chat') }}><span>{item.title}</span><small>{item.messages.length} messages</small><ChevronRight size={14}/></button>)}</div></>}
      </section>}

      {tab === 'chat' && <section className="mobile-chat-page">
        <div className="mobile-chat-head"><button className="mobile-back-button" onClick={() => setTab('dots')} aria-label="Back to Dots"><ChevronRight size={18}/></button><div><div className="mobile-chat-title"><span className="mobile-dot-orb" style={{ '--dot-color': activeDot.color } as React.CSSProperties}>{activeDot.icon}</span><div><h1>{activeDot.name}</h1><span>{activeDot.role}</span></div></div></div><button className="mobile-icon-button" onClick={() => newChat(selectedDot)} aria-label="New conversation"><Plus size={19}/></button></div>
        <div className="chat-model-strip"><span className={`availability-pill ${activeProviderReady ? 'online' : 'offline'}`}><i/>{activeProviderReady ? 'LOCAL MODEL READY' : 'MODEL UNAVAILABLE'}</span><span>{activeProviderName}</span></div>
        <div className="mobile-messages">{conversation.messages.length === 0 && <div className="mobile-chat-empty"><span className="chat-empty-orb"><i/></span><strong>Start a conversation</strong><p>Messages stay on this iPhone when your selected on-device model is available.</p></div>}
          {conversation.messages.map(message => <article className={`mobile-message ${message.role}`} key={message.id}><small>{message.role === 'user' ? 'YOU' : activeDot.name}</small><p>{message.text || (busy ? 'Generating…' : '')}</p></article>)}<div ref={messagesEnd}/>
          {error && <div className="mobile-error"><ShieldCheck size={16}/><span>{error}</span><button onClick={() => setError('')} aria-label="Dismiss"><X size={15}/></button></div>}
        </div>
        <div className="mobile-composer"><textarea value={draft} onChange={event => setDraft(event.target.value)} onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }} placeholder="Ask your Dot…" rows={2}/><div className="mobile-composer-tools">{voiceState === 'speaking' ? <button className="voice-live" onClick={() => void stopSpeaking()} aria-label="Stop speaking"><CircleStop size={17}/></button> : <button className={voiceState === 'listening' ? 'voice-live' : ''} onClick={() => void listen()} disabled={busy} aria-label={voiceState === 'listening' ? 'Stop listening' : 'Speak a message'}><Mic size={17}/></button>}<span>{voiceState === 'listening' ? 'Listening…' : voiceState === 'speaking' ? 'Speaking…' : 'Stored on this iPhone'}</span>{busy ? <button className="mobile-send-button stop" onClick={stop} aria-label="Stop generation"><Square size={15}/></button> : <button className="mobile-send-button" onClick={() => void send()} disabled={!draft.trim()} aria-label="Send message"><ArrowUp size={18}/></button>}</div></div>
      </section>}

      {tab === 'skydive' && <section className="mobile-page mobile-skydive-page"><div className="skydive-heading"><div><span className="mobile-eyebrow">JARVIS COLLABORATION</span><h1>Skydive</h1></div><span className={`skydive-state ${busy ? 'running' : ''}`}><i/>{busy ? 'IN PROGRESS' : 'READY'}</span></div><p className="mobile-lede">A focused team of Dots works through your task in sequence and shares real handoff results.</p>
        <div className="workflow-panel"><div className="workflow-panel-head"><span>AGENT WORKFLOW</span><small>{steps.length ? 'LIVE EXECUTION STATE' : 'ROSTER · IDLE'}</small></div><div className="workflow-map"><svg viewBox="0 0 320 236" preserveAspectRatio="none" aria-hidden="true"><path d="M160 115 L70 46 M160 115 L250 46 M160 115 L70 190 M160 115 L250 190"/><path className={busy ? 'flow-active' : ''} d="M160 115 L70 46 M160 115 L250 46 M160 115 L70 190 M160 115 L250 190"/></svg><div className={`workflow-core ${busy ? 'active' : ''}`}><span className="workflow-core-glyph">S</span><strong>SKYDIVE</strong><small>{busy ? 'COORDINATING' : steps.length ? 'TASK COMPLETE' : 'STANDING BY'}</small></div>{DOTS.slice(0,4).map((dot,index)=>{const step=steps.find(item=>item.dot===dot.id);const state=step?.state||'idle';return <div key={dot.id} className={`workflow-node node-${index} ${state}`} style={{'--dot-color':dot.color} as React.CSSProperties}><span>{dot.icon}</span><strong>{dot.name.replace(' Dot','')}</strong><small>{state==='running'?'Working':state==='done'?'Result ready':state==='queued'?'Queued':'Idle'}</small></div>})}</div><div className="workflow-caption"><i/>{busy?'Agent status follows the active local inference request.':steps.length?'Latest execution state':'No agents are running yet.'}</div></div>
        <label className="mobile-task-field"><span>WHAT SHOULD THE TEAM DO?</span><textarea value={skydiveTask} onChange={event => setSkydiveTask(event.target.value)} placeholder="Research an idea, build a plan, review code…" rows={3}/></label>
        <button className="mobile-primary" disabled={busy || !skydiveTask.trim()} onClick={() => void launchSkydive()}>{busy ? <><Activity size={16}/> Working with the local model…</> : <><Sparkles size={16}/> Start collaboration</>}</button>
        {busy && <button className="mobile-stop-link" onClick={stop}><CircleStop size={16}/> Stop this task</button>}
        {steps.length > 0 && <div className="mobile-agent-run"><div className="mobile-section-title"><span>COLLABORATION TIMELINE</span><span>{steps.filter(step => step.state === 'done').length}/{steps.length} DONE</span></div>{steps.map((step, index) => { const dot = DOTS.find(item => item.id === step.dot)!; return <article className={`mobile-agent-step ${step.state}`} key={step.dot}><span className="mobile-agent-index">0{index + 1}</span><div><strong>{dot.name}</strong><small>{step.state === 'running' ? 'Generating on device…' : step.state === 'queued' ? 'Waiting for previous handoff' : step.state === 'done' ? 'Actual response received' : step.error}</small>{step.result && <p>{step.result}</p>}</div>{step.state === 'done' && <Check size={17}/>}</article> })}</div>}
        {skydiveResult && <article className="mobile-result"><div className="mobile-eyebrow">CONSOLIDATED RESULT</div><p>{skydiveResult}</p></article>}
        {skydiveHistory.length > 0 && <div className="mobile-settings-group"><div className="mobile-settings-title">SAVED SKYDIVE HISTORY · ON DEVICE</div>{skydiveHistory.slice(0, 5).map(item => <button key={item.id} className="mobile-history-run" onClick={() => { setSkydiveTask(item.task); setSkydiveResult(item.result); setSteps(item.steps as SkydiveStep[]) }}><strong>{item.task}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></button>)}</div>}
        {error && <div className="mobile-error"><ShieldCheck size={16}/><span>{error}</span></div>}
      </section>}

      {tab === 'phone' && <PhoneControlScreen />}

      {tab === 'settings' && <section className="mobile-page settings-page"><div className="settings-page-head"><div><span className="mobile-eyebrow">DEVICE & INTELLIGENCE</span><h1>Model Manager</h1></div><span className="settings-device-mark"><Cpu size={17}/></span></div><p className="mobile-lede">On-device models and private app controls.</p>
        <div className="model-manager-summary"><span className="model-manager-mark">J</span><div><strong>{activeProviderName}</strong><small>{activeProviderReady ? 'Available on this iPhone' : settings.provider === 'foundation' ? providerStatus.detail : 'Native runtime not installed'}</small></div><span className={`model-state-dot ${activeProviderReady?'ready':''}`}/></div>
        <div className="mobile-settings-group model-groups"><div className="mobile-settings-title">LOCAL MODEL PROVIDERS</div><div className="model-family-label"><span className="family-icon apple">A</span><span><strong>Apple Intelligence</strong><small>System-managed · no JARVIS download</small></span><ChevronRight size={15}/></div><button className={`mobile-provider-choice ${settings.provider === 'foundation' ? 'selected' : ''}`} onClick={() => setSettings(old => ({ ...old, provider: 'foundation' }))}><span className="model-family-icon">◉</span><span><strong>Foundation Models</strong><small>{providerStatus.available ? 'On-device provider available' : providerStatus.detail}</small></span><i>{providerStatus.available ? 'READY' : 'CHECK'}</i></button><div className="model-family-label"><span className="family-icon llama">∞</span><span><strong>llama.cpp · GGUF</strong><small>Native Metal runtime</small></span><ChevronRight size={15}/></div><button className={`mobile-provider-choice ${settings.provider === 'llama' ? 'selected' : ''}`} onClick={() => setSettings(old => ({ ...old, provider: 'llama' }))}><span className="model-family-icon">◌</span><span><strong>Local GGUF models</strong><small>Runtime and model downloads are not in this build.</small></span><i>UNAVAILABLE</i></button><div className="model-storage-line"><span>Model storage</span><strong>Apple model storage is managed by iOS</strong></div><button className="mobile-secondary-action model-test-action" onClick={() => void testLocalModel()}><Activity size={16}/> Test selected provider <ChevronRight size={15}/></button>{modelTest && <p className="mobile-model-test-result">{modelTest}</p>}</div>
        <div className="mobile-settings-group"><div className="mobile-settings-title">VOICE</div><button className={`mobile-toggle-row ${settings.speakReplies ? 'on' : ''}`} onClick={() => setSettings(old => ({ ...old, speakReplies: !old.speakReplies }))}><Volume2 size={18}/><span><strong>Speak replies</strong><small>Use native speech output after a response.</small></span><i/></button><label className="mobile-select-row"><span>Recognition language</span><select value={settings.language} onChange={event => setSettings(old => ({ ...old, language: event.target.value }))}><option value="en-US">English</option><option value="ru-RU">Русский</option><option value="hy-AM">Հայերեն</option></select></label></div>
        <div className="mobile-settings-group appearance-group"><div className="mobile-settings-title">APPEARANCE · WALLPAPER</div><div className="theme-grid">{([['midnight','Deep Midnight'],['blue','Blue Future'],['violet','Violet Atmosphere'],['cyan','Cyan Glass'],['glass','Liquid Glass'],['minimal','Minimal Dark']] as [MobileTheme,string][]).map(([id,label])=><button key={id} className={`theme-choice theme-${id} ${settings.theme===id?'selected':''}`} onClick={() => setSettings(old => ({ ...old, theme: id }))}><span/><strong>{label}</strong></button>)}</div><p className="mobile-info-note">Theme selection is stored on this device. Reduced motion follows the system preference.</p></div>
        <div className="mobile-settings-group"><div className="mobile-settings-title">LOCAL DATA</div><div className="mobile-setting"><span>Conversations on device</span><strong>{conversations.length}</strong></div><div className="mobile-setting"><span>Windows or desktop dependency</span><strong className="mobile-good">None for local AI</strong></div><button className="mobile-danger-action" onClick={() => { if (window.confirm('Delete all JARVIS conversations stored on this iPhone?')) { setConversations([]); setConversation(newConversation('chat')) } }}><Trash2 size={16}/> Delete local conversations</button></div>
      </section>}
    </main>
    <nav className="mobile-nav" aria-label="Primary navigation">{nav.map(({ id, label, icon: Icon }) => <button key={id} className={tab === id ? 'mobile-nav-item is-active' : 'mobile-nav-item'} onClick={() => setTab(id)}><Icon size={18}/><span>{label}</span></button>)}</nav>
    {showSetup && <div className="mobile-setup-backdrop"><section className="mobile-setup"><button className="mobile-setup-close" onClick={() => { setShowSetup(false); localStorage.setItem('jarvis.mobile.setup.v1', '1') }} aria-label="Close setup"><X size={19}/></button><span className="mobile-setup-core"><span/></span><div className="mobile-eyebrow">PRIVATE AI · ON THIS IPHONE</div><h2>Your JARVIS,<br/>independent.</h2><p>Choose an on-device provider and check its real availability. No Windows PC, desktop server, VPN or cloud API is required.</p><div className="mobile-setup-state"><span className={providerStatus.available ? 'ready' : ''}/><div><strong>{providerStatus.name}</strong><small>{providerStatus.detail}</small></div></div><button className="mobile-primary" onClick={() => { setShowSetup(false); localStorage.setItem('jarvis.mobile.setup.v1', '1') }}>{providerStatus.available ? 'Start using JARVIS' : 'Continue to provider setup'} <ChevronRight size={16}/></button><button className="mobile-setup-settings" onClick={() => { setTab('settings'); setShowSetup(false); localStorage.setItem('jarvis.mobile.setup.v1', '1') }}>Review provider options</button></section></div>}
  </div>
}
