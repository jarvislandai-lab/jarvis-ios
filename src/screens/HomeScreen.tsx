import { ArrowUp, AudioLines } from 'lucide-react'
import { useState } from 'react'
import { VoiceOrb } from './VoiceOrb'

type Props = { name: string; busy: boolean; onAsk: (text: string) => void; onVoice: () => void }
export function HomeScreen({ name, busy, onAsk, onVoice }: Props) {
  const [text, setText] = useState('')
  const size = Math.round(Math.min(340, window.innerWidth * 0.82, window.innerHeight * 0.42))
  return <section className="home">
    <VoiceOrb phase={busy ? 'thinking' : 'idle'} size={size} />
    <p className="home-hello">Hello{name ? ` ${name}` : ''}</p>
    <h1>How can I help<br />you today?</h1>
    <form className="home-ask" onSubmit={event => { event.preventDefault(); if (text.trim() && !busy) { onAsk(text); setText('') } }}>
      <input value={text} onChange={event => setText(event.target.value)} placeholder="Ask anything..." aria-label="Ask anything" enterKeyHint="send" />
      {text.trim() ? <button type="submit" aria-label="Send" disabled={busy}><ArrowUp size={22} /></button> : <button type="button" aria-label="Talk to JARVIS" disabled={busy} onClick={onVoice}><AudioLines size={24} /></button>}
    </form>
  </section>
}
