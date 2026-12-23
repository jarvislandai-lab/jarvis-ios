import { ArrowUp, AudioLines, BriefcaseBusiness, CalendarDays, ChevronRight, Clock3, FileText, ListTodo, Search, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { VoiceOrb } from './VoiceOrb'

type Props = { name: string; busy: boolean; onAsk: (text: string) => void; onVoice: () => void; onAssistant?: () => void }
export function HomeScreen({ name, busy, onAsk, onVoice, onAssistant }: Props) {
  const [text, setText] = useState('')
  const size = Math.round(Math.min(142, window.innerWidth * 0.34, window.innerHeight * 0.19))
  return <section className="home">
    <header className="home-dashboard-head"><button className="home-profile-mark" aria-label="JARVIS home"><Sparkles size={17}/></button><div><small>GOOD MORNING</small><strong>{name || 'JARVIS user'}</strong></div><button className="home-alert-button" aria-label="Open personal assistant" onClick={onAssistant}><BriefcaseBusiness size={17}/></button></header>
    <article className="home-focus-card"><div><small>YOUR PERSONAL INTELLIGENCE</small><h1>How can I help<br/>you today?</h1><p>One assistant for your ideas, work and everyday plans.</p><div className="home-shortcuts"><button onClick={onAssistant}><ListTodo size={14}/> Plan my day</button><button onClick={onAssistant}><Search size={14}/> Find in my notes</button></div></div><VoiceOrb phase={busy ? 'thinking' : 'idle'} size={size} /></article>
    <div className="home-tools-heading"><strong>JARVIS TOOLS</strong><button onClick={onAssistant}>View all <ChevronRight size={13}/></button></div>
    <div className="home-tool-grid">
      <button onClick={onAssistant}><span><Sparkles size={15}/></span><strong>AI Assistant</strong><small>Ask anything</small></button>
      <button onClick={onAssistant}><span><CalendarDays size={15}/></span><strong>Daily briefing</strong><small>Tasks and notes</small></button>
      <button onClick={onAssistant}><span><FileText size={15}/></span><strong>Knowledge</strong><small>Your documents</small></button>
      <button onClick={onAssistant}><span><Clock3 size={15}/></span><strong>Automation</strong><small>Local workflows</small></button>
    </div>
    <div className="home-hello">Private, personal, and ready when you are.</div>
    <form className="home-ask" onSubmit={event => { event.preventDefault(); if (text.trim() && !busy) { onAsk(text); setText('') } }}>
      <input value={text} onChange={event => setText(event.target.value)} placeholder="Ask anything..." aria-label="Ask anything" enterKeyHint="send" />
      {text.trim() ? <button type="submit" aria-label="Send" disabled={busy}><ArrowUp size={22} /></button> : <button type="button" aria-label="Talk to JARVIS" disabled={busy} onClick={onVoice}><AudioLines size={24} /></button>}
    </form>
  </section>
}
