import { useEffect, useRef, useState } from 'react'
import { Browser } from '@capacitor/browser'
import { Activity, ArrowUpRight, BookOpen, CalendarDays, Check, ChevronRight, CircleHelp, Cloud, Cpu, Film, Layers3, Search, Server, ShieldCheck, Smartphone, Sparkles, Workflow } from 'lucide-react'
import type { CloudProviderId, ProviderId, ProviderStatus } from '../services/types'
import { authClient } from '../services/auth'
import { CLOUD_PROVIDERS } from '../services/storage'
import { connectGitHub, disconnectGitHub, getGitHubConnectionStatus, type GitHubConnectionStatus, type GitHubDeviceCode } from '../services/github-connector'
import connectionCatalog from '../services/connections-catalog.generated.json'

type IntegrationItem = { id: string; name: string; group: 'AI PROVIDERS' | 'WORKSPACE'; detail: string; state: string; verified: boolean; local: boolean; icon: typeof Cpu; action: 'models' | 'knowledge' | 'phone' | 'github' | 'info'; logo?: string; category?: string; catalog?: boolean }
type Props = { initialSearch?: string; initialView?: 'marketplace' | 'overview'; provider: ProviderId; providerStatus: ProviderStatus; cloudConfigured: Record<CloudProviderId, boolean>; cloudVerified: CloudProviderId | null; ollamaConfigured: boolean; ollamaVerified: boolean; model: string; documentCount: number; onModels: () => void; onKnowledge: () => void; onPhone: () => void }
const cloudTitle = (provider: CloudProviderId) => CLOUD_PROVIDERS.find(item => item.id === provider)?.name || provider

export function IntegrationsScreen(props: Props) {
  const [view, setView] = useState<'Marketplace' | 'Overview' | 'AI' | 'Workspace' | 'Pipeline' | 'Activity'>(props.initialView === 'overview' ? 'Overview' : 'Marketplace')
  const [search, setSearch] = useState(props.initialSearch || '')
  const [category, setCategory] = useState('All categories')
  const [notice, setNotice] = useState('')
  const [github, setGithub] = useState<GitHubConnectionStatus>({ state: 'unavailable', detail: 'Checking GitHub connection…' })
  const [githubBusy, setGithubBusy] = useState(false)
  const [githubDeviceCode, setGithubDeviceCode] = useState<GitHubDeviceCode | null>(null)
  const githubAbort = useRef<AbortController | null>(null)
  useEffect(() => {
    let active = true
    const refresh = () => { void getGitHubConnectionStatus().then(value => { if (active) setGithub(value) }) }
    refresh()
    const authSubscription = authClient?.auth.onAuthStateChange(() => { window.setTimeout(refresh, 0) }).data.subscription
    const onFocus = () => refresh()
    const onVisibility = () => { if (document.visibilityState === 'visible') refresh() }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => { active = false; authSubscription?.unsubscribe(); window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onVisibility); githubAbort.current?.abort() }
  }, [])
  const integratedItems: IntegrationItem[] = [
    { id: 'foundation', name: 'Apple Foundation Models', group: 'AI PROVIDERS', detail: 'On-device system intelligence · private processing', state: props.providerStatus.available ? 'READY ON DEVICE' : props.providerStatus.initializing ? 'CHECKING DEVICE' : 'UNAVAILABLE ON THIS DEVICE', verified: props.providerStatus.available, local: true, icon: Cpu, action: 'models' },
    { id: 'ollama', name: 'Ollama', group: 'AI PROVIDERS', detail: props.ollamaConfigured ? 'Configured local network inference host' : 'Optional local network model server', state: props.ollamaVerified ? 'CONNECTION VERIFIED' : props.ollamaConfigured ? 'CONFIGURED · TEST NEEDED' : 'SETUP NEEDED', verified: props.ollamaVerified, local: true, icon: Server, action: 'models' },
    ...CLOUD_PROVIDERS.map(item => ({ id: item.id, name: item.name, group: 'AI PROVIDERS' as const, detail: props.cloudVerified === item.id ? 'Provider inference test succeeded this session' : props.cloudConfigured[item.id] ? 'API key saved in iOS Keychain · test needed' : 'Optional cloud provider · requires your API key', state: props.cloudVerified === item.id ? 'CONNECTION VERIFIED' : props.cloudConfigured[item.id] ? 'KEY SAVED · TEST NEEDED' : 'SETUP NEEDED', verified: props.cloudVerified === item.id, local: false, icon: Cloud, action: 'models' as const })),
    { id: 'knowledge', name: 'Knowledge Center', group: 'WORKSPACE', detail: `${props.documentCount} document${props.documentCount === 1 ? '' : 's'} imported locally · PDF, DOCX, TXT, Markdown`, state: props.documentCount ? 'LOCAL LIBRARY READY' : 'READY TO IMPORT', verified: true, local: true, icon: BookOpen, action: 'knowledge' },
    { id: 'phone', name: 'Phone Control', group: 'WORKSPACE', detail: 'Existing device actions and configured companion controls', state: 'OPEN CONTROLS', verified: false, local: true, icon: Smartphone, action: 'phone' },
    { id: 'github', name: 'GitHub', group: 'WORKSPACE', detail: github.detail, state: github.state === 'connected' ? `CONNECTED · ${github.login}` : github.state === 'authentication-required' ? 'READY · AUTHENTICATION REQUIRED' : github.state === 'needs-attention' ? 'NEEDS ATTENTION' : 'UNAVAILABLE', verified: github.state === 'connected', local: false, icon: Cloud, action: 'github' },
    { id: 'calendar', name: 'Calendar', group: 'WORKSPACE', detail: 'EventKit calendar integration is not implemented in this build', state: 'NOT CONNECTED', verified: false, local: true, icon: CalendarDays, action: 'info' },
    { id: 'mcp', name: 'MCP servers', group: 'WORKSPACE', detail: 'No MCP client transport or server is configured in this build. Tool discovery and execution are unavailable.', state: 'NOT CONNECTED', verified: false, local: true, icon: Workflow, action: 'info' },
    { id: 'capcut', name: 'CapCut', group: 'WORKSPACE', detail: 'No CapCut MCP endpoint or supported editing connection is configured. JARVIS exposes no CapCut editing actions.', state: 'UNAVAILABLE', verified: false, local: false, icon: Film, action: 'info' },
  ]
  const catalogItems: IntegrationItem[] = connectionCatalog.filter(item => item.id !== 'github').map(item => ({ id: item.id, name: item.name, group: 'WORKSPACE', category: item.category, logo: item.logo, catalog: true, detail: 'No JARVIS connector is implemented for this application. No credentials have been requested or stored.', state: 'UNSUPPORTED', verified: false, local: false, icon: CircleHelp, action: 'info' }))
  const items = [...integratedItems, ...catalogItems]
  const connected = items.filter(item => item.verified && item.group === 'AI PROVIDERS').length
  const filtered = items.filter(item => {
    const matchesSearch = `${item.name} ${item.detail} ${item.state} ${item.category || ''}`.toLowerCase().includes(search.toLowerCase())
    const matchesCategory = !item.catalog || category === 'All categories' || item.category === category
    const matchesView = view === 'Marketplace' ? !!item.catalog : view === 'Overview' ? !item.catalog : (view === 'AI' && item.group === 'AI PROVIDERS') || (view === 'Workspace' && item.group === 'WORKSPACE' && !item.catalog) || (view === 'Pipeline' && item.id === props.provider) || (view === 'Activity' && item.verified && !item.catalog)
    return matchesSearch && matchesView && matchesCategory
  })
  const open = (item: IntegrationItem) => {
    if (item.action === 'models') props.onModels()
    else if (item.action === 'knowledge') props.onKnowledge()
    else if (item.action === 'phone') props.onPhone()
    else if (item.action === 'github') { if (github.state === 'connected') setNotice(`GitHub connected as ${github.login}. Profile access was verified with a live API request.`); else setNotice(github.detail) }
    else setNotice(item.detail)
  }
  const connectGithub = async () => {
    const controller = new AbortController(); githubAbort.current = controller; setGithubBusy(true); setGithubDeviceCode(null); setNotice('')
    try {
      const status = await connectGitHub(code => { setGithubDeviceCode(code); void Browser.open({ url: code.verificationUri }).catch(()=>setNotice('The GitHub verification page could not open. Use the displayed URL and code.')) }, controller.signal)
      setGithub(status); setGithubDeviceCode(null)
    } catch (cause) {
      if (!controller.signal.aborted) setNotice(cause instanceof Error ? cause.message : 'GitHub connection failed. No connection was confirmed.')
      setGithubDeviceCode(null)
    } finally { if (githubAbort.current === controller) githubAbort.current = null; setGithubBusy(false) }
  }
  const disconnectGithub = async () => {
    setGithubBusy(true)
    try { await disconnectGitHub(); setGithub(await getGitHubConnectionStatus()); setNotice('GitHub token removed from this iPhone’s Keychain.') }
    catch (cause) { setNotice(cause instanceof Error ? cause.message : 'GitHub could not be disconnected.') }
    finally { setGithubBusy(false) }
  }
  return <section className="mobile-page integrations-page">
    <header className="integrations-head"><div className="integrations-brand"><span><Sparkles size={17}/></span><strong>JARVIS</strong></div><div className="integrations-head-actions"><button onClick={props.onModels} aria-label="Open provider settings"><Cpu size={15}/></button><button onClick={() => setNotice('Integration activity is shown from verified provider and local-library state.')} aria-label="About integration status"><CircleHelp size={15}/></button></div></header>
    <div className="integrations-title-row"><div><h1>Connections</h1><p>{connected} verified · {items.length - connected} available or requiring setup</p></div><span className="integrations-live-mark"><i/></span></div>
    <label className="integrations-search"><Search size={15}/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search integrations"/><button type="button" aria-label="Integration filters" onClick={() => setView(view === 'Overview' ? 'AI' : 'Overview')}><Layers3 size={14}/></button></label>
    {view === 'Marketplace' && <label className="integration-category-filter"><span>Category</span><select value={category} onChange={event => setCategory(event.target.value)}><option>All categories</option>{Array.from(new Set(connectionCatalog.map(item => item.category))).map(item => <option key={item}>{item}</option>)}</select></label>}
    <nav className="integration-segments" aria-label="Connection sections">{(['Marketplace', 'Overview', 'Workspace', 'AI', 'Pipeline', 'Activity'] as const).map(label => <button key={label} className={view === label ? 'selected' : ''} onClick={() => setView(label)}>{label}</button>)}</nav>
    {view === 'Overview' && <article className="integration-overview-card"><div className="integration-overview-top"><div><span>LIVE CONNECTION MAP</span><strong>JARVIS integrations</strong></div><span className="integration-count-pill"><i/>{connected} VERIFIED</span></div><div className="integration-network"><svg viewBox="0 0 340 136" preserveAspectRatio="none" aria-hidden="true"><path d="M170 68H82M170 68h88M170 68V20M170 68v48"/><path className="integration-flow" d="M170 68H82M170 68h88M170 68V20M170 68v48"/></svg><div className="integration-core"><Sparkles size={21}/><span>JARVIS</span></div><div className="integration-endpoint ep-left"><Cpu size={15}/><small>{props.provider === 'foundation' ? 'ON DEVICE' : 'PROVIDER'}</small></div><div className="integration-endpoint ep-right"><Cloud size={15}/><small>{props.provider === 'foundation' || props.provider === 'ollama' ? 'LOCAL' : 'CLOUD'}</small></div><div className="integration-endpoint ep-top"><BookOpen size={15}/><small>KNOWLEDGE</small></div><div className="integration-endpoint ep-bottom"><Workflow size={15}/><small>WORKFLOWS</small></div></div><div className="integration-overview-foot"><span><i/> {props.model || (props.provider === 'foundation' ? 'Apple on-device provider' : props.provider)} selected</span><small>Status updates only after a real provider check.</small></div></article>}
    {view === 'Pipeline' && <article className="integration-current-model"><span><Activity size={16}/> ACTIVE PROVIDER PIPELINE</span><strong>{props.providerStatus.name}</strong><p>{props.providerStatus.detail}</p><button onClick={props.onModels}>Manage model and connections <ArrowUpRight size={14}/></button></article>}
    <div className="integrations-list-head"><strong>{view === 'Marketplace' ? 'Application catalog' : view === 'Overview' ? 'Connected & available' : view === 'Workspace' ? 'Workspace tools' : view === 'AI' ? 'AI providers' : view === 'Activity' ? 'Verified integrations' : 'Selected provider'}</strong><small>{filtered.length} ITEM{filtered.length === 1 ? '' : 'S'}</small></div>
    <div className="integration-cards">{filtered.map(item => { const Icon = item.icon; return <article className={`integration-card ${item.verified ? 'is-verified' : ''} ${item.catalog ? 'is-unsupported' : ''}`} key={`${item.catalog ? 'catalog' : 'built-in'}-${item.id}`}><div className="integration-card-art"><span className="integration-card-icon">{item.logo ? <img src={item.logo} alt="" loading="lazy"/> : <Icon size={17}/>}</span><span className="integration-card-state"><i/>{item.state}</span><button aria-label={`Open ${item.name}`} onClick={() => open(item)}><ChevronRight size={15}/></button><div className="integration-signal"><i/><i/><i/><i/></div></div><div className="integration-card-copy"><div><div className="integration-card-title"><strong>{item.name}</strong><span>{item.category || (item.local ? 'LOCAL' : 'CLOUD')}</span></div><p>{item.detail}</p>{item.catalog && <small className="integration-unsupported-note">Official API docs are not linked until a real connector is implemented.</small>}</div>{item.id === 'github' ? <div className="github-connector-actions">{github.state === 'connected' ? <button className="integration-open-button" disabled={githubBusy} onClick={() => void disconnectGithub()}>Disconnect <ArrowUpRight size={13}/></button> : <button className="integration-open-button" disabled={githubBusy || github.state === 'unavailable'} onClick={() => void connectGithub()}>{githubBusy ? 'Authorizing…' : github.state === 'needs-attention' ? 'Reconnect' : 'Connect'} <ArrowUpRight size={13}/></button>}</div> : <button className="integration-open-button" onClick={() => open(item)}>{item.catalog ? 'Why unavailable' : item.action === 'info' ? 'Details' : item.action === 'models' ? 'Manage' : 'Open'} <ArrowUpRight size={13}/></button>}</div>{item.id === 'github' && githubDeviceCode && <div className="github-device-code"><span>On GitHub, enter this one-time code:</span><strong>{githubDeviceCode.userCode}</strong><button onClick={() => githubAbort.current?.abort()}>Cancel</button></div>}</article> })}</div>
    {filtered.length === 0 && <p className="integration-empty">No integrations match this view.</p>}{notice && <div className="integration-notice"><ShieldCheck size={15}/><span>{notice}</span><button onClick={() => setNotice('')} aria-label="Dismiss"><Check size={13}/></button></div>}
    <p className="integration-privacy-note"><ShieldCheck size={13}/> Cloud providers send prompts to their provider after you configure and select them. Local provider status is reported separately.</p>
  </section>
}
