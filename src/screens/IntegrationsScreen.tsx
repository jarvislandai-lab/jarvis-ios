import { useState } from 'react'
import { Activity, ArrowUpRight, BookOpen, CalendarDays, Check, ChevronRight, CircleHelp, Cloud, Cpu, Film, Layers3, Search, Server, ShieldCheck, Smartphone, Sparkles, Workflow } from 'lucide-react'
import type { CloudProviderId, ProviderId, ProviderStatus } from '../services/types'
import { CLOUD_PROVIDERS } from '../services/storage'

type IntegrationItem = { id: string; name: string; group: 'AI PROVIDERS' | 'WORKSPACE'; detail: string; state: string; verified: boolean; local: boolean; icon: typeof Cpu; action: 'models' | 'knowledge' | 'phone' | 'info' }
type Props = { provider: ProviderId; providerStatus: ProviderStatus; cloudConfigured: Record<CloudProviderId, boolean>; cloudVerified: CloudProviderId | null; ollamaConfigured: boolean; ollamaVerified: boolean; model: string; documentCount: number; onModels: () => void; onKnowledge: () => void; onPhone: () => void }
const cloudTitle = (provider: CloudProviderId) => CLOUD_PROVIDERS.find(item => item.id === provider)?.name || provider

export function IntegrationsScreen(props: Props) {
  const [view, setView] = useState<'Overview' | 'AI' | 'Workspace' | 'Pipeline' | 'Activity'>('Overview')
  const [search, setSearch] = useState('')
  const [notice, setNotice] = useState('')
  const items: IntegrationItem[] = [
    { id: 'foundation', name: 'Apple Foundation Models', group: 'AI PROVIDERS', detail: 'On-device system intelligence · private processing', state: props.providerStatus.available ? 'READY ON DEVICE' : props.providerStatus.initializing ? 'CHECKING DEVICE' : 'UNAVAILABLE ON THIS DEVICE', verified: props.providerStatus.available, local: true, icon: Cpu, action: 'models' },
    { id: 'ollama', name: 'Ollama', group: 'AI PROVIDERS', detail: props.ollamaConfigured ? 'Configured local network inference host' : 'Optional local network model server', state: props.ollamaVerified ? 'CONNECTION VERIFIED' : props.ollamaConfigured ? 'CONFIGURED · TEST NEEDED' : 'SETUP NEEDED', verified: props.ollamaVerified, local: true, icon: Server, action: 'models' },
    ...CLOUD_PROVIDERS.map(item => ({ id: item.id, name: item.name, group: 'AI PROVIDERS' as const, detail: props.cloudVerified === item.id ? 'Provider inference test succeeded this session' : props.cloudConfigured[item.id] ? 'API key saved in iOS Keychain · test needed' : 'Optional cloud provider · requires your API key', state: props.cloudVerified === item.id ? 'CONNECTION VERIFIED' : props.cloudConfigured[item.id] ? 'KEY SAVED · TEST NEEDED' : 'SETUP NEEDED', verified: props.cloudVerified === item.id, local: false, icon: Cloud, action: 'models' as const })),
    { id: 'knowledge', name: 'Knowledge Center', group: 'WORKSPACE', detail: `${props.documentCount} document${props.documentCount === 1 ? '' : 's'} imported locally · PDF, DOCX, TXT, Markdown`, state: props.documentCount ? 'LOCAL LIBRARY READY' : 'READY TO IMPORT', verified: true, local: true, icon: BookOpen, action: 'knowledge' },
    { id: 'phone', name: 'Phone Control', group: 'WORKSPACE', detail: 'Existing device actions and configured companion controls', state: 'OPEN CONTROLS', verified: false, local: true, icon: Smartphone, action: 'phone' },
    { id: 'calendar', name: 'Calendar', group: 'WORKSPACE', detail: 'EventKit calendar integration is not implemented in this build', state: 'NOT CONNECTED', verified: false, local: true, icon: CalendarDays, action: 'info' },
    { id: 'mcp', name: 'MCP servers', group: 'WORKSPACE', detail: 'No MCP client transport or server is configured in this build. Tool discovery and execution are unavailable.', state: 'NOT CONNECTED', verified: false, local: true, icon: Workflow, action: 'info' },
    { id: 'capcut', name: 'CapCut', group: 'WORKSPACE', detail: 'No CapCut MCP endpoint or supported editing connection is configured. JARVIS exposes no CapCut editing actions.', state: 'UNAVAILABLE', verified: false, local: false, icon: Film, action: 'info' },
  ]
  const connected = items.filter(item => item.verified && item.group === 'AI PROVIDERS').length
  const filtered = items.filter(item => {
    const matchesSearch = `${item.name} ${item.detail} ${item.state}`.toLowerCase().includes(search.toLowerCase())
    const matchesView = view === 'Overview' || (view === 'AI' && item.group === 'AI PROVIDERS') || (view === 'Workspace' && item.group === 'WORKSPACE') || (view === 'Pipeline' && item.id === props.provider) || (view === 'Activity' && item.verified)
    return matchesSearch && matchesView
  })
  const open = (item: IntegrationItem) => {
    if (item.action === 'models') props.onModels()
    else if (item.action === 'knowledge') props.onKnowledge()
    else if (item.action === 'phone') props.onPhone()
    else setNotice(item.detail)
  }
  return <section className="mobile-page integrations-page">
    <header className="integrations-head"><div className="integrations-brand"><span><Sparkles size={17}/></span><strong>AgentOS</strong></div><div className="integrations-head-actions"><button onClick={props.onModels} aria-label="Open provider settings"><Cpu size={15}/></button><button onClick={() => setNotice('Integration activity is shown from verified provider and local-library state.')} aria-label="About integration status"><CircleHelp size={15}/></button></div></header>
    <div className="integrations-title-row"><div><h1>Integrations</h1><p>{connected} verified · {items.length - connected} available or requiring setup</p></div><span className="integrations-live-mark"><i/></span></div>
    <label className="integrations-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search integrations"/><button type="button" aria-label="Integration filters" onClick={() => setView(view === 'Overview' ? 'AI' : 'Overview')}><Layers3 size={14}/></button></label>
    <nav className="integration-segments" aria-label="Integration sections">{(['Overview', 'Workspace', 'AI', 'Pipeline', 'Activity'] as const).map(label => <button key={label} className={view === label ? 'selected' : ''} onClick={() => setView(label)}>{label}</button>)}</nav>
    {view === 'Overview' && <article className="integration-overview-card"><div className="integration-overview-top"><div><span>LIVE CONNECTION MAP</span><strong>JARVIS integrations</strong></div><span className="integration-count-pill"><i/>{connected} VERIFIED</span></div><div className="integration-network"><svg viewBox="0 0 340 136" preserveAspectRatio="none" aria-hidden="true"><path d="M170 68H82M170 68h88M170 68V20M170 68v48"/><path className="integration-flow" d="M170 68H82M170 68h88M170 68V20M170 68v48"/></svg><div className="integration-core"><Sparkles size={21}/><span>JARVIS</span></div><div className="integration-endpoint ep-left"><Cpu size={15}/><small>{props.provider === 'foundation' ? 'ON DEVICE' : 'PROVIDER'}</small></div><div className="integration-endpoint ep-right"><Cloud size={15}/><small>{props.provider === 'foundation' || props.provider === 'ollama' ? 'LOCAL' : 'CLOUD'}</small></div><div className="integration-endpoint ep-top"><BookOpen size={15}/><small>KNOWLEDGE</small></div><div className="integration-endpoint ep-bottom"><Workflow size={15}/><small>WORKFLOWS</small></div></div><div className="integration-overview-foot"><span><i/> {props.model || (props.provider === 'foundation' ? 'Apple on-device provider' : props.provider)} selected</span><small>Status updates only after a real provider check.</small></div></article>}
    {view === 'Pipeline' && <article className="integration-current-model"><span><Activity size={16}/> ACTIVE PROVIDER PIPELINE</span><strong>{props.providerStatus.name}</strong><p>{props.providerStatus.detail}</p><button onClick={props.onModels}>Manage model and connections <ArrowUpRight size={14}/></button></article>}
    <div className="integrations-list-head"><strong>{view === 'Overview' ? 'Connected & available' : view === 'Workspace' ? 'Workspace tools' : view === 'AI' ? 'AI providers' : view === 'Activity' ? 'Verified integrations' : 'Selected provider'}</strong><small>{filtered.length} ITEM{filtered.length === 1 ? '' : 'S'}</small></div>
    <div className="integration-cards">{filtered.map(item => { const Icon = item.icon; return <article className={`integration-card ${item.verified ? 'is-verified' : ''}`} key={item.id}><div className="integration-card-art"><span className="integration-card-icon"><Icon size={17}/></span><span className="integration-card-state"><i/>{item.state}</span><button aria-label={`Open ${item.name}`} onClick={() => open(item)}><ChevronRight size={15}/></button><div className="integration-signal"><i/><i/><i/><i/></div></div><div className="integration-card-copy"><div><div className="integration-card-title"><strong>{item.name}</strong><span>{item.local ? 'LOCAL' : 'CLOUD'}</span></div><p>{item.detail}</p></div><button className="integration-open-button" onClick={() => open(item)}>{item.action === 'info' ? 'Details' : item.action === 'models' ? 'Manage' : 'Open'} <ArrowUpRight size={13}/></button></div></article> })}</div>
    {filtered.length === 0 && <p className="integration-empty">No integrations match this view.</p>}{notice && <div className="integration-notice"><ShieldCheck size={15}/><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss"><Check size={13}/></button></div>}
    <p className="integration-privacy-note"><ShieldCheck size={13}/> Cloud providers send prompts to their provider after you configure and select them. Local provider status is reported separately.</p>
  </section>
}
