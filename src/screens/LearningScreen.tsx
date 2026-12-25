import { useEffect, useState } from 'react'
import { Activity, Check, ChevronLeft, RotateCcw, ShieldCheck, Sparkles, UploadCloud } from 'lucide-react'
import { approveLearningStrategy, getLearningActorId, importLearningFromSupabase, listLearningOutcomes, listLearningStrategies, rollbackLearningStrategy, summarizeLearning, syncLearningWithSupabase, type LearningOutcome, type LearningStrategy } from '../services/learning'

type Props = { autonomous: boolean; onAutonomousChange: (value: boolean) => void; onBack: () => void }
export function LearningScreen({ autonomous, onAutonomousChange, onBack }: Props) {
  const [actor, setActor] = useState('')
  const [events, setEvents] = useState<LearningOutcome[]>([])
  const [strategies, setStrategies] = useState<LearningStrategy[]>([])
  const [message, setMessage] = useState('Loading measured learning history…')
  const [busy, setBusy] = useState(false)
  const refresh = async () => {
    const userId = await getLearningActorId()
    const [nextEvents, nextStrategies] = await Promise.all([listLearningOutcomes(userId), listLearningStrategies(userId)])
    setActor(userId); setEvents(nextEvents); setStrategies(nextStrategies); setMessage('')
  }
  useEffect(() => { let active = true; void (async () => { let syncNotice = ''; try { await importLearningFromSupabase(await getLearningActorId()) } catch (error) { syncNotice = error instanceof Error ? error.message : 'Account learning sync is unavailable.' }; if (active) { try { await refresh(); if (syncNotice) setMessage(`Local learning is available. ${syncNotice}`) } catch (error) { setMessage(error instanceof Error ? error.message : 'Learning history is unavailable.') } } })(); return () => { active = false } }, [])
  const summaries = summarizeLearning(events, strategies)
  const run = async (work: () => Promise<unknown>, success: string) => { setBusy(true); setMessage(''); try { await work(); await refresh(); setMessage(success) } catch (error) { setMessage(error instanceof Error ? error.message : 'Learning action failed.') } finally { setBusy(false) } }
  return <section className="mobile-page learning-page">
    <button className="mobile-secondary-action learning-back" onClick={onBack}><ChevronLeft size={16}/> Settings</button>
    <header className="video-studio-heading"><div><span className="mobile-eyebrow">ACCOUNT-SCOPED · REVERSIBLE</span><h1>Learning & improvement</h1><p>Measured task outcomes and approved strategy versions.</p></div><Sparkles size={25}/></header>
    <button className={`mobile-toggle-row ${autonomous ? 'on' : ''}`} onClick={() => onAutonomousChange(!autonomous)}><Activity size={18}/><span><strong>Automatic task analysis</strong><small>{autonomous ? 'Future task success and timing are recorded without conversation text.' : 'Off · only direct feedback is recorded.'}</small></span><i/></button>
    <div className="learning-privacy"><ShieldCheck size={16}/><span>Records contain skill, outcome, duration, strategy ID and explicit feedback type. Messages, attachments, prompts and API credentials are not saved in learning records.</span></div>
    <div className="learning-actions"><button className="mobile-secondary-action" disabled={busy} onClick={() => void run(() => syncLearningWithSupabase(actor), 'Learning history sync finished.') }><UploadCloud size={15}/> Sync account</button><button className="mobile-secondary-action" disabled={busy} onClick={() => void run(async () => { await importLearningFromSupabase(actor) }, 'Account history loaded.') }><RotateCcw size={15}/> Restore account history</button></div>
    {message && <p className="mobile-info-note" role="status">{busy ? 'Working… ' : ''}{message}</p>}
    <div className="learning-skill-list">{summaries.map(item => <article className="learning-skill-card" key={item.skill}><div className="learning-skill-head"><strong>{item.skill.replaceAll('-', ' ')}</strong><span>{item.measuredTasks} measured {item.measuredTasks === 1 ? 'task' : 'tasks'}</span></div><div className="learning-counts"><span><b>{item.successfulTasks}</b> succeeded</span><span><b>{item.failedTasks}</b> failed</span><span><b>{item.feedbackCount}</b> feedback</span></div>{item.active && <p className="learning-active"><Check size={13}/> Active v{item.active.version}: {item.active.strategyId.replaceAll('_', ' ')}</p>}{item.proposed.map(proposal => <div className="learning-proposal" key={proposal.id}><span>Proposed v{proposal.version}: {proposal.strategyId.replaceAll('_', ' ')}</span><button disabled={busy} onClick={() => void run(() => approveLearningStrategy(actor, proposal.id), 'Strategy approved and made active.')}>Approve</button></div>)}{item.active && <button className="learning-rollback" disabled={busy} onClick={() => void run(() => rollbackLearningStrategy(actor, item.skill), 'Strategy rolled back where a prior version exists.')}>Rollback strategy</button>}</article>)}</div>
    <p className="mobile-info-note">Strategy changes are registered prompt/workflow rules, not model retraining or executable code updates. Results appear only after measured tasks use an approved version. Source-code changes still require developer review and a future app release.</p>
  </section>
}
