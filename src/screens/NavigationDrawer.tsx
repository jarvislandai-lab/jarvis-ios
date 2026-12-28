import {currentChats, useOrganization, type Folder} from './homePreferences'
import {labels} from '../services/preferences'
import { Fragment, useEffect, useRef, useMemo, useState } from 'react'
import { Archive, BookOpen, Check, Bookmark, CalendarClock, ChevronRight, FileText, Film, Image, Library, MoreHorizontal, FolderOpen, Layers, NotebookPen, Pencil, Pin, Plus, Search, Settings, Sparkles, Trash2, X } from 'lucide-react'
import type { Conversation } from '../services/types'


export type DrawerRoute = 'dots' | 'assistant' | 'phone' | 'notes' | 'integrations' | 'skydive' | 'library' | 'images' | 'scheduled' | 'customize' | 'videos'
type Props = {
  initialSearch?:boolean
  locale:keyof typeof labels
  accountId:string
  conversations: Conversation[]
  activeConversationId: string
  displayName: string
  syncNotice?: string
  onClose: () => void
  active?:boolean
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
  { id: 'videos' as const, label: 'Videos', icon: Film, enabled: true },
]

export function NavigationDrawer({ initialSearch=false,locale,accountId,conversations, activeConversationId, displayName, syncNotice = '', onClose, active=true, onNewChat, onSelectConversation, onRoute, onSettings, onPin, onRename, onDelete }: Props) {
  const dialog=useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const node=dialog.current
    if(!node||!active)return
    node.showModal()
    return ()=>node.close()
  },[active])
  const {folders, update, problem, corrupt} = useOrganization(accountId)
  const [book,setBook] = useState('')
  const [archived,setArchived] = useState(false)
  const [searchOpen, setSearchOpen] = useState(initialSearch)
  const [query, setQuery] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const actions = useRef<HTMLDivElement>(null)
  useEffect(()=>{if(menuFor)actions.current?.scrollIntoView({block:'nearest'})},[menuFor])
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const sorted = useMemo(() => currentChats(conversations,folders,query,archived,book),[conversations,folders,query,archived,book])
  const showPinnedRecent = !query.trim()&&!archived&&!book
  const books = [...new Set(conversations.map(item => folders[item.id]?.book).filter((v):v is string => typeof v === 'string' && !!v))].sort()
  const choose = (action: () => void) => { action(); onClose() }
  const closeMenu = () => { setMenuFor(null); setEditing(false) }
  const save = (id: string, patch: Folder) => {
    if (!update(id,patch)) return
    if (patch.book !== undefined) setBook('')
    closeMenu()
  }

  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();onClose()}} data-active={active} aria-hidden={!active} aria-label="Navigation" className="jarvis-drawer-backdrop" onClick={event => { if (event.target === event.currentTarget) onClose() }}>
    <aside className="jarvis-drawer home-drawer" aria-label="JARVIS navigation">
      <header className="jarvis-drawer-head">
        <strong>JARVIS</strong>
        <div>
          <button onClick={() => { setSearchOpen(value => !value);setQuery('');closeMenu() }} aria-expanded={searchOpen} aria-label="Search conversations"><Search size={19}/></button>
          <button onClick={onClose} aria-label="Close navigation"><X size={20}/></button>
        </div>
      </header>
      <div className="drawer-scroll">
      {searchOpen && <div className="drawer-search"><Search size={17}/>
        <input autoFocus value={query} onChange={event=>setQuery(event.target.value)} placeholder={labels[locale][5]} aria-label="Search chats"/>
        <button onClick={()=>setQuery('')} aria-label="Clear search"><X size={16}/></button></div>}
      {!searchOpen && <nav className="drawer-routes" aria-label="JARVIS sections">
        {routeItems.map(({ id,label,icon:Icon })=>
          <button key={id} onClick={()=>choose(()=>onRoute(id))}><Icon size={18}/><span>{label}</span></button>)}
      </nav>}
      <details className="drawer-more" onToggle={event=>{ if(!event.currentTarget.open)closeMenu() }}>
        <summary>Tools and notebooks</summary>
        {!searchOpen && <nav aria-label="Explore tools">
          <button onClick={()=>choose(()=>onRoute('dots'))}><Sparkles/>Dots</button>
          <button onClick={()=>choose(()=>onRoute('skydive'))} aria-label="Team workflow"><Layers/>Team Mode</button>
          <button onClick={()=>choose(()=>onRoute('assistant'))}><BookOpen/>Personal assistant</button>
          <button onClick={()=>choose(()=>onRoute('notes'))}><NotebookPen/>Notes</button>
          <button onClick={()=>choose(()=>onRoute('phone'))}><ChevronRight/>Phone Control</button>
          <button onClick={()=>choose(()=>onRoute('integrations'))}><ChevronRight/>Connections</button>
        </nav>}
        <label>Projects and notebooks<select value={book} onChange={e=>{setBook(e.target.value);closeMenu()}}>
          <option value="">All chats</option>
          {books.map(b=><option key={b}>{b}</option>)}
        </select></label>
        {!books.length && <small>Choose a chat’s actions to create a notebook on this device.</small>}
        <button onClick={()=>{setArchived(!archived);setBook('');closeMenu()}}><Archive/>{archived?'Show active chats':'Show archive'}</button>
      </details>
      {problem&&<p role="alert">{problem}</p>}
      <section className="drawer-history" aria-label="Chat history">
        <div className="drawer-section-head" aria-live="polite">
          <span>{archived?'Archive':book||(query.trim()?'Search results':'Chats')}</span>
          <span>{sorted.length}</span>
        </div>
        {(archived||book) && <button className="folder-clear" onClick={()=>{setBook('');setArchived(false);closeMenu()}}>All active chats <X size={14}/></button>}
        <div className="drawer-history-list">
          {sorted.map((item,index)=><Fragment key={item.id}>{showPinnedRecent&&((item.pinned&&(index===0||!sorted[index-1]?.pinned))||(!item.pinned&&(index===0||sorted[index-1]?.pinned)))&&<div className="drawer-list-label">{item.pinned?'Pinned':'Recent'}</div>}<article className={`drawer-chat-row ${item.id===activeConversationId?'active':''}`}>
            <button className="drawer-chat-open" aria-current={item.id===activeConversationId ? 'page' : undefined} onClick={()=>choose(()=>onSelectConversation(item))}>
              <span className="drawer-chat-title">{item.pinned&&<Pin size={13}/>}<strong>{item.title||'New conversation'}</strong></span>
              <small>{typeof folders[item.id]?.book==='string'&&folders[item.id].book?folders[item.id].book+' · ':''}{new Date(item.updatedAt).toLocaleDateString(locale,{month:'short',day:'numeric'})}</small>
            </button>
            <button className="drawer-chat-more" aria-label={`Actions for ${item.title}`} aria-expanded={menuFor===item.id} onClick={()=>{setEditing(false);setMenuFor(value=>value===item.id?null:item.id)}}><MoreHorizontal size={18}/></button>
            {menuFor===item.id&&<div ref={actions} className="drawer-chat-menu">
              {editing ? <form onSubmit={event=>{event.preventDefault();save(item.id,{book:draft.trim()})}}>
                <label>Notebook name<input autoFocus value={draft} maxLength={60} onChange={e=>setDraft(e.target.value)} placeholder="New or existing notebook"/></label>
                {books.length>0&&<label>Choose existing<select value={books.includes(draft)?draft:''} onChange={e=>setDraft(e.target.value)}>
                  <option value="">None</option>{books.map(b=><option key={b}>{b}</option>)}
                </select></label>}
                <div><button type="submit"><Check/>{draft.trim()?'Save':'Remove from notebook'}</button><button type="button" onClick={()=>setEditing(false)}>Cancel</button></div>
              </form> : <>
                <button disabled={corrupt} onClick={()=>save(item.id,{archived:!archived})}><Archive/>{archived?'Restore':'Archive'}</button>
                <button disabled={corrupt} onClick={()=>{setDraft(typeof folders[item.id]?.book==='string'?folders[item.id].book||'':'');setEditing(true)}}><FolderOpen/>Move to notebook</button>
                <button onClick={()=>{onPin(item);closeMenu()}}><Pin/>{item.pinned?'Unpin chat':'Pin chat'}</button>
                <button onClick={()=>{onRename(item);closeMenu()}}><Pencil/>Rename</button>
                <button className="danger" onClick={()=>{onDelete(item);closeMenu()}}><Trash2/>Delete</button>
              </>}
            </div>}
          </article></Fragment>)}
          {!sorted.length&&<div className="drawer-history-empty"><Bookmark size={16}/><span>{query.trim()?'No matching chats':archived?'No archived chats':'Your conversations will appear here.'}</span></div>}
        </div>
      </section>
      {syncNotice&&<p className="drawer-sync-note" role="status">{syncNotice}</p>}
      </div>
      <footer className="jarvis-drawer-foot">
        <button onClick={()=>choose(onSettings)}><Settings size={17}/>{labels[locale][3]}</button>
        <button data-variant="primary" className="drawer-new-chat" onClick={()=>choose(onNewChat)}><Plus size={17}/>{labels[locale][4]}</button>
        <div className="drawer-identity"><span>{Array.from(displayName.trim())[0]?.toUpperCase()||'J'}</span><strong>{displayName||'JARVIS account'}</strong></div>
      </footer>
    </aside>
  </dialog>
}
