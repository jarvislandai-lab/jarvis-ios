import { useEffect, useRef, useState, type MutableRefObject } from 'react'
import { registerPlugin } from '@capacitor/core'
import { createVad, endpointDelay, ENDPOINTS, isBargeIn, nextPhase, retryDelay, takeSentences, type Pace, type Phase, type VoiceEvent } from '../services/voice'
import { VoiceOrb, type OrbSignal } from './VoiceOrb'

const Voice = registerPlugin<any>('JarvisVoice')
type Props = { quiet?:boolean; onRate:(value:number)=>void; language: string; voiceIdentifier: string; speechRate: number; provider: string; busy: boolean; ask: (text: string, retry: boolean, onText: (text: string) => void) => Promise<string | undefined>; cancel: () => void; activity: string; speakable: (text: string) => string; close: () => void; signal?: MutableRefObject<OrbSignal>; fromOrb?:boolean }
export function VoiceConversation(props: Props) {
  const [phase, setPhase] = useState<Phase>('starting')
  const [heard, setHeard] = useState(''), [reply, setReply] = useState(''), [problem, setProblem] = useState('')
  const localSignal = useRef<OrbSignal>({ level: 0, pulse: 0 })
  const signal = props.signal ?? localSignal
  const [rate, setRate] = useState(props.speechRate)
  const rateRef = useRef(rate); rateRef.current = rate
  const latest = useRef(props); latest.current = props
  const [pace, setPace] = useState<Pace>(() => {
    try{
      const pace=localStorage.getItem('jarvis.voice.pace') as Pace
      return Object.hasOwn(ENDPOINTS,pace)?pace:'normal'
    }catch{return 'normal'}
  })
  const paceRef = useRef(pace); paceRef.current = pace
  const s = useRef({ phase: 'starting' as Phase, alive: true, turn: 0, reply: '', said: '', changed: 0, lastVoice: 0, sustained: -Infinity, skip: 0, words: 0, pending: 0, generating: false, fails: 0 })
  const go = (event: VoiceEvent) => { s.current.phase = nextPhase(s.current.phase, event); if (s.current.alive) setPhase(s.current.phase) }
  const fresh = () => { Object.assign(s.current, { said: '', skip: 0, words: 0 }) }
  const stopMic = (end = true) => Voice.stopRecognition({ end }).catch(() => {if(s.current.alive)setProblem('Microphone stop was not confirmed.')})
  const silence = async () => { const state = s.current; state.turn++; state.pending = 0; if (state.generating) { state.generating = false; latest.current.cancel() } try{await Voice.stopSpeaking()}catch{if(state.alive)setProblem('Speech output could not be stopped.')} }
  const fail = (cause: unknown, endSession = true) => {
    const text = String(cause)
    setProblem(/permission/i.test(text) ? `${text} Turn it on in iPhone Settings > JARVIS, then tap Resume.` : text)
    go('pause'); void silence(); void stopMic(endSession)
  }
  const listen = async () => {
    fresh()
    try { await Voice.startRecognition({ language: latest.current.language, conversation: true }) } catch (cause) { fail(cause); return }
    if (!s.current.alive) void stopMic()
  }
  const resume = async () => { setProblem(''); setHeard(''); s.current.fails = 0; go('ready'); await listen() }
  const interrupt = async () => { go('bargeIn'); await silence() }
  const finish = () => { const state = s.current; if (!state.generating && !state.pending && state.phase === 'speaking') { go('done'); setHeard(''); void listen() } }
  const say = (text: string) => {
    const clean = latest.current.speakable(text); if (!clean) return
    s.current.reply += ` ${clean}`; s.current.pending++; go('chunk')
    void Voice.speak({ text: clean, language: latest.current.language, voiceIdentifier: latest.current.voiceIdentifier || undefined, queue: true, rate: rateRef.current }).catch(fail)
  }
  const answer = async (text: string) => {
    const state = s.current, turn = ++state.turn
    const stale = () => !state.alive || turn !== state.turn
    go('endpoint'); state.reply = ''; state.pending = 0; setReply('')
    await listen()
    let read = 0
    const onText = (full: string) => {
      if (stale()) return
      setReply(full)
      const { chunk, next } = takeSentences(full, read); read = next; say(chunk)
    }
    for (let attempt = 0; !stale(); attempt++) {
      state.generating = true
      const result = await latest.current.ask(text, attempt > 0, onText).catch(() => undefined)
      if (stale()) return
      state.generating = false
      if (result) { setReply(result); say(takeSentences(result, read, true).chunk); if (!state.pending) { go('done'); setHeard(''); void listen() } return }
      const wait = latest.current.provider === 'foundation' || read ? null : retryDelay(attempt)
      if (wait === null) return fail(navigator.onLine ? 'The reply failed. Tap Resume to try again.' : 'No network. Reconnect, then tap Resume.')
      go('networkLost')
      await new Promise<void>(done => { const end = () => { clearTimeout(timer); window.removeEventListener('online', end); done() }; const timer = window.setTimeout(end, wait); window.addEventListener('online', end) })
    }
  }

  useEffect(() => {
    const state = s.current; state.alive = true
    const vad = createVad()
    const restart = (ms: number) => window.setTimeout(() => {
      // Words still waiting to be sent: the endpoint timer sends them and reopens the mic.
      if (state.alive && !['muted', 'paused', 'starting'].includes(state.phase) && !(state.phase === 'listening' && state.said)) void listen()
    }, ms)
    const handlers = [
      Voice.addListener('transcription', ({ text, final }: { text: string; final: boolean }) => {
        if (state.phase === 'muted' || state.phase === 'paused') return
        if (final) restart(300)
        const words = text.split(/\s+/).filter(Boolean), said = words.slice(state.skip).join(' ')
        state.words = words.length
        if (state.phase !== 'listening') {
          if (!isBargeIn(said, state.reply, Date.now() - state.sustained)) return
          void interrupt()
        }
        if (!said || said === state.said) return
        state.said = said; state.changed = Date.now(); state.fails = 0; setHeard(said)
      }),
      Voice.addListener('level', ({ value }: { value: number }) => {
        Object.assign(state, vad(value, Date.now()))
        signal.current.level = value
      }),
      Voice.addListener('word', () => { signal.current.pulse = 0.55 }),
      Voice.addListener('utteranceDone', () => {
        if (state.pending) state.pending--
        if (!state.pending) state.skip = state.words
        finish()
      }),
      Voice.addListener('voiceError', ({ message }: { message: string }) => { if (++state.fails > 3) fail(message); else restart(500) }),
      Voice.addListener('audioChange', ({ type }: { type: string }) => {
        if (type === 'began') fail('Audio was interrupted. Tap Resume if it does not restart by itself.', false)
        else if (type === 'ended' && state.phase === 'paused') void resume()
        else if (type === 'route') restart(600)
      }),
    ]
    const tick = window.setInterval(() => {
      if (state.phase !== 'listening' || !state.said) return
      const now = Date.now(), delay = endpointDelay(state.said, paceRef.current)
      const quiet = now - state.lastVoice >= delay * 0.7 || now - state.changed >= delay * 2
      if (now - state.changed >= delay && quiet) void answer(state.said)
    }, 100)
    const hidden = () => { if (document.hidden) fail('Paused while JARVIS was in the background.') }
    document.addEventListener('visibilitychange', hidden)
    let attached=true
    void Promise.all(handlers).then(() => { if (attached&&state.alive) void resume() }).catch(cause=>{if(attached)fail(cause)})
    return () => {
      attached=false;state.alive = false;signal.current={level:0,pulse:0}; clearInterval(tick); document.removeEventListener('visibilitychange', hidden)
      void silence(); void stopMic()
      handlers.forEach(handle => void handle.then((h: any) => h.remove()).catch(() => console.warn('Voice listener removal failed')))
    }
  }, [])

  const mute = async () => {
    if (phase === 'muted') return resume()
    go('mute'); await silence(); await stopMic()
  }
  const replay = async () => { const last = reply; await silence(); go('ready'); await listen(); s.current.reply = ''; say(last) }

  return <div className="voice-screen" role="dialog" aria-label="Voice conversation">
    <p className="voice-phase" aria-live="polite">{phase === 'thinking' && props.activity ? props.activity : phase}</p>
    <button className={props.fromOrb?"voice-orb pulse-in":"voice-orb"} aria-label="Interrupt and speak" onClick={() => { if (phase === 'speaking' || phase === 'thinking') void interrupt().then(listen) }}><VoiceOrb frozen={props.quiet} phase={phase} signal={signal} size={Math.min(300, Math.round(window.innerWidth * 0.78), Math.round(window.innerHeight * 0.36))} /></button>
    <div className="voice-captions">{heard && <p><b>You</b> {heard}</p>}{reply && <p><b>JARVIS</b> {reply}</p>}{problem && <p role="alert">{problem}</p>}</div>
    <small>Speech is recognised on this iPhone. {props.provider === 'foundation' ? 'Replies are generated on this iPhone.' : 'The text is sent to your selected AI provider.'}</small>
    <label>Pause before replying <select value={pace} onChange={event => { setPace(event.target.value as Pace); try{localStorage.setItem('jarvis.voice.pace', event.target.value)}catch{setProblem('Pause length could not be saved.')}  }}><option value="fast">Short</option><option value="normal">Medium</option><option value="patient">Long</option></select></label>
    <label>Speaking speed <select value={rate} onChange={event => { setRate(Number(event.target.value)); props.onRate(Number(event.target.value)) }}>{![.45,.5,.55].includes(rate)&&<option value={rate}>Custom · {rate.toFixed(2)}</option>}<option value={0.45}>Relaxed</option><option value={0.5}>Natural</option><option value={0.55}>Brisk</option></select></label>
    <div className="voice-controls">
      {phase === 'paused' ? <button onClick={() => void resume()}>Resume</button> : <button onClick={() => void mute()}>{phase === 'muted' ? 'Unmute' : 'Mute'}</button>}
      <button disabled={!reply || phase === 'thinking'} onClick={() => void replay()}>Replay</button>
      <button onClick={props.close}>Text mode</button>
    </div>
  </div>
}
