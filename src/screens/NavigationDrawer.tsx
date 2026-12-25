import {labels} from '../services/preferences'
import { useEffect, useRef, useMemo, useState } from 'react'
import { Bookmark, CalendarClock, ChevronRight, FileText, Film, Image, Library, MoreHorizontal, Pencil, Pin, Plus, Search, Settings, Sparkles, Trash2, X } from 'lucide-react'
import type { Conversation } from '../services/types'

export type DrawerRoute = 'dots' | 'assistant' | 'phone' | 'notes' | 'integrations' | 'skydive' | 'library' | 'images' | 'scheduled' | 'customize' | 'videos'
type Props = {
  locale:keyof typeof labels
  accountId:string
  conversations: Conversation[]
  activeConversationId: string
  displayName: string
  syncNotice?: string
  onClose: () => void
  onNewChat: () => void
  onSelectConversation: (conversation: Conversation) => void
  onRoute: (route: DrawerRoute) => void
  onSettings: () => void
  onPin: (conversation: Conversation) => void
  onRename: (conversation: Conversation) => void
  onDelete: (conversation: Conversation) => void
}

const routeItems = [
  { id: 'library' as const, label: 'Library', icon: Library, enabled: true },
  { id: 'images' as const, label: 'Images', icon: Image, enabled: true },
  { id: 'scheduled' as const, label: 'Scheduled', icon: CalendarClock, enabled: true },
  { id: 'customize' as const, label: 'Customize', icon: Sparkles, enabled: true },
  { id: 'videos' as const, label: 'Videos', icon: Film, enabled: true },
]

export function NavigationDrawer({ locale,accountId,conversations, activeConversationId, displayName, syncNotice = '', onClose, onNewChat, onSelectConversation, onRoute, onSettings, onPin, onRename, onDelete }: Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    return ()=>node.close()
  },[])
  const key='jarvis.organize.'+accountId
  const [folders,setFolders]=useState<Record<string,{archived?:boolean;book?:string}>>(()=>{
    try{const value=JSON.parse(localStorage.getItem(key)||'{}');return value && typeof value==='object'?value:{}}catch{return {}}
  })
  const [book,setBook]=useState('')
  const [archived,setArchived]=useState(false)
  const [problem,setProblem]=useState('')
  const update=(id:string,patch:{book?:string;archived?:boolean})=>{
    const next={...folders,[id]:{...folders[id],...patch}}
    try{localStorage.setItem(key,JSON.stringify(next));setFolders(next);setMenuFor(null)}
    catch{setProblem('Could not save organization on this device.')}
  }
  const books=[...new Set(conversations.map(item=>folders[item.id]?.book).filter((v):v is string=>typeof v==='string'&&!!v))]
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const normalized = query.trim().toLowerCase()
  const sorted = useMemo(() => [...conversations].filter(item => !item.temporary && !!folders[item.id]?.archived===archived && (!book||folders[item.id]?.book===book) && (!normalized || item.title.toLowerCase().includes(normalized) || item.messages.some(message => message.text.toLowerCase().includes(normalized)))).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt), [conversations, normalized, archived, folders, book])
  const choose = (action: () => void) => { action(); onClose() }

  return <dialog ref={dialog} onCancel={onClose} aria-label="Navigation" className="jarvis-drawer-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <aside className="jarvis-drawer" aria-label="JARVIS navigation">
      <header className="jarvis-drawer-head"><strong>JARVIS</strong><div><button onClick={() => setSearchOpen(value => !value)} aria-label="Search conversations"><Search size={18}/></button><button onClick={onClose} aria-label="Close navigation"><X size={19}/></button></div></header>
      {searchOpen && <label className="drawer-search"><Search size={15}/><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder={labels[locale][5]} aria-label="Search chats"/><button onClick={() => setQuery('')} aria-label="Clear search"><X size={14}/></button></label>}
      <nav className="drawer-routes" aria-label="JARVIS sections">{routeItems.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => choose(() => onRoute(id))}><Icon size={18}/><span>{label}</span><ChevronRight size={15}/></button>)}</nav>
      <details className="drawer-more"><summary>Tools and notebooks</summary>
        {(['dots','assistant','notes','phone','integrations','skydive'] as const).map((route,index)=><button key={route} onClick={()=>choose(()=>onRoute(route))}>{['Dots','Personal assistant','Notes','Phone Control','Connections','Team workflow'][index]}</button>)}
        <label>Notebook on this device<select value={book} onChange={e=>setBook(e.target.value)}><option value="">All chats</option>{books.map(b=><option key={b}>{b}</option>)}</select></label>
        <button onClick={()=>{setArchived(!archived);setBook('')}}>{archived?'Show active chats':'Show archive'}</button>
        {problem&&<p role="alert">{problem}</p>}
      </details>
      <section className="drawer-history"><div className="drawer-section-head"><span>{archived?'ARCHIVE':book|| (normalized ? 'SEARCH RESULTS' : 'YOUR CHATS')}</span><span>{sorted.length}</span></div><div className="drawer-history-list">{sorted.length ? sorted.map(item => <article key={item.id} className={`drawer-chat-row ${item.id === activeConversationId ? 'active' : ''}`}><button className="drawer-chat-open" onClick={() => choose(() => onSelectConversation(item))}><span className="drawer-chat-title">{item.pinned && <Pin size={12}/>}<strong>{item.title || 'New conversation'}</strong></span><small>{item.messages.length} messages · {new Date(item.updatedAt).toLocaleDateString()}</small></button><button className="drawer-chat-more" aria-label={`Actions for ${item.title}`} aria-expanded={menuFor === item.id} onClick={() => setMenuFor(value => value === item.id ? null : item.id)}><MoreHorizontal size={17}/></button>{menuFor === item.id && <div className="drawer-chat-menu"><button onClick={()=>update(item.id,{archived:!archived})}>{archived?'Restore':'Archive'}</button><button onClick={()=>{const value=prompt('Notebook name on this device. Leave blank to remove.',folders[item.id]?.book||'');if(value!==null){update(item.id,{book:value.trim().slice(0,60)});setBook('')}}}>Move to notebook</button><button onClick={() => { onPin(item); setMenuFor(null) }}><Pin size={14}/>{item.pinned ? 'Unpin chat' : 'Pin chat'}</button><button onClick={() => { onRename(item); setMenuFor(null) }}><Pencil size={14}/>Rename</button><button className="danger" onClick={() => { onDelete(item); setMenuFor(null) }}><Trash2 size={14}/>Delete</button></div>}</article>) : <div className="drawer-history-empty"><Bookmark size={16}/><span>{normalized ? 'No matching chats' : 'Your conversations will appear here.'}</span></div>}</div></section>
      {syncNotice && <p className="drawer-sync-note" role="status">{syncNotice}</p>}
      <footer className="jarvis-drawer-foot"><button onClick={() => choose(onSettings)}><Settings size={17}/>{labels[locale][3]}</button><button className="drawer-new-chat" onClick={() => choose(onNewChat)}><Plus size={17}/>{labels[locale][4]}</button><div className="drawer-identity"><span>{Array.from(displayName.trim())[0]?.toUpperCase() || 'J'}</span><strong>{displayName || 'JARVIS account'}</strong></div></footer>
    </aside>
  </dialog>
}
