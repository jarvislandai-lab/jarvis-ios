import { useMemo, useState } from 'react'
import { Bookmark, CalendarClock, ChevronRight, FileText, Film, Image, Library, MoreHorizontal, Pencil, Pin, Plus, Search, Settings, Sparkles, Trash2, X } from 'lucide-react'
import type { Conversation } from '../services/types'

export type DrawerRoute = 'library' | 'images' | 'scheduled' | 'customize' | 'videos'
type Props = {
  conversations: Conversation[]
  activeConversationId: string
  displayName: string
  syncNotice?: string
  onClose: () => void
  onNewChat: () => void
  onSelectConversation: (conversation: Conversation) => void
  onRoute: (route: DrawerRoute) => void
  onSettings: () => void
  onUpgrade: () => void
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

export function NavigationDrawer({ conversations, activeConversationId, displayName, syncNotice = '', onClose, onNewChat, onSelectConversation, onRoute, onSettings, onUpgrade, onPin, onRename, onDelete }: Props) {
  const [searchOpen, setSearchOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const normalized = query.trim().toLowerCase()
  const sorted = useMemo(() => [...conversations].filter(item => !item.temporary && (!normalized || item.title.toLowerCase().includes(normalized) || item.messages.some(message => message.text.toLowerCase().includes(normalized)))).sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt - a.updatedAt), [conversations, normalized])
  const choose = (action: () => void) => { action(); onClose() }

  return <div className="jarvis-drawer-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose() }}>
    <aside className="jarvis-drawer" aria-label="JARVIS navigation">
      <header className="jarvis-drawer-head"><strong>JARVIS</strong><div><button onClick={() => setSearchOpen(value => !value)} aria-label="Search conversations"><Search size={18}/></button><button onClick={onClose} aria-label="Close navigation"><X size={19}/></button></div></header>
      {searchOpen && <label className="drawer-search"><Search size={15}/><input autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Search chats" aria-label="Search chats"/><button onClick={() => setQuery('')} aria-label="Clear search"><X size={14}/></button></label>}
      <nav className="drawer-routes" aria-label="JARVIS sections">{routeItems.map(({ id, label, icon: Icon }) => <button key={id} onClick={() => choose(() => onRoute(id))}><Icon size={18}/><span>{label}</span><ChevronRight size={15}/></button>)}</nav>
      <section className="drawer-notebooks"><div className="drawer-section-head"><span>NOTEBOOKS</span><button disabled aria-label="New notebook unavailable"><Plus size={15}/></button></div><div className="drawer-empty-note"><FileText size={16}/><span>No notebooks yet<small>Notebook storage is not available in this build.</small></span></div></section>
      <section className="drawer-history"><div className="drawer-section-head"><span>{normalized ? 'SEARCH RESULTS' : 'YOUR CHATS'}</span><span>{sorted.length}</span></div><div className="drawer-history-list">{sorted.length ? sorted.map(item => <article key={item.id} className={`drawer-chat-row ${item.id === activeConversationId ? 'active' : ''}`}><button className="drawer-chat-open" onClick={() => choose(() => onSelectConversation(item))}><span className="drawer-chat-title">{item.pinned && <Pin size={12}/>}<strong>{item.title || 'New conversation'}</strong></span><small>{item.messages.length} messages · {new Date(item.updatedAt).toLocaleDateString()}</small></button><button className="drawer-chat-more" aria-label={`Actions for ${item.title}`} aria-expanded={menuFor === item.id} onClick={() => setMenuFor(value => value === item.id ? null : item.id)}><MoreHorizontal size={17}/></button>{menuFor === item.id && <div className="drawer-chat-menu"><button onClick={() => { onPin(item); setMenuFor(null) }}><Pin size={14}/>{item.pinned ? 'Unpin chat' : 'Pin chat'}</button><button onClick={() => { onRename(item); setMenuFor(null) }}><Pencil size={14}/>Rename</button><button className="danger" onClick={() => { onDelete(item); setMenuFor(null) }}><Trash2 size={14}/>Delete</button></div>}</article>) : <div className="drawer-history-empty"><Bookmark size={16}/><span>{normalized ? 'No matching chats' : 'Your conversations will appear here.'}</span></div>}</div></section>
      {syncNotice && <p className="drawer-sync-note" role="status">{syncNotice}</p>}
      <footer className="jarvis-drawer-foot"><button onClick={() => choose(onSettings)}><Settings size={17}/>Settings</button><button disabled title="No upgrade service is configured" onClick={onUpgrade}>Upgrade</button><button className="drawer-new-chat" onClick={() => choose(onNewChat)}><Plus size={17}/>New chat</button><div className="drawer-identity"><span>{displayName.trim().slice(0, 1).toUpperCase() || 'J'}</span><strong>{displayName || 'JARVIS account'}</strong></div></footer>
    </aside>
  </div>
}
