import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Menu, Check, Circle, Square, ArrowUp, AudioLines, BookOpen, Bot, ChevronDown, Clock3, CornerUpLeft, Eye, FileText, ImagePlus, Paperclip, Search, ScanSearch, Sparkles, UserRound, X } from 'lucide-react'
import { DOTS, type ChatMessage, type DotId } from '../services/types'
import { filterChatCommands, parseChatCommand } from '../services/chat-commands'
import { VoiceOrb } from './VoiceOrb'
import { Answer, ChatTools, type Act } from './ChatTools'
import { labels } from '../services/preferences'
import { GeneratedImageCard } from './GeneratedImageCard'
import { DotArtwork } from './DotArtwork'
const PresentationCard = lazy(() => import('./PresentationCard').then(module => ({ default: module.PresentationCard })))
import type { GeneratedImage } from '../services/generated-images'
import { validSeed, type ImageOptions, type LocalImageMode } from '../services/local-image-prompt'

const homeCopy={
  en:{nav:'Open navigation drawer',model:'Choose AI model',temporaryStart:'Start temporary chat',temporaryEnd:'End temporary chat',account:'Open account menu',conversation:'JARVIS conversation',earlier:'Show earlier messages',thinking:'JARVIS is thinking…',temporaryNote:'Temporary · excluded from saved chats and memory. Provider policies still apply.',suggested:'Suggested actions',image:'Open image generation',attachment:'Add attachment',removeImage:(name:string)=>`Remove ${name}`,removeFile:(name:string)=>`Remove ${name}`,removeVideo:(name:string)=>`Remove ${name}`,send:'Send',talk:'Talk to JARVIS',stop:'Stop generation',cancelImage:'Cancel image generation',tools:'Tools',automatic:'Automatic',chooseDot:'Choose a Dot',routeSpecialist:'Route the next request to a specialist',team:'Team Mode',delegate:'Delegate a task to the available Dots',personal:'Personal assistant',personalTools:'Open memory, tasks and saved notes',search:'Search conversations',findChat:'Find a saved chat in history',createImage:'Create an image',generateImage:'Generate with local SDXL Lightning or connected Gemini'},
  hy:{nav:'Բացել նավիգացիան',model:'Ընտրել ԱԲ մոդելը',temporaryStart:'Սկսել ժամանակավոր զրույց',temporaryEnd:'Ավարտել ժամանակավոր զրույց',account:'Բացել հաշվի ընտրացանկը',conversation:'JARVIS-ի զրույց',earlier:'Ցույց տալ նախորդ հաղորդագրությունները',thinking:'JARVIS-ը մտածում է…',temporaryNote:'Ժամանակավոր զրույց · չի պահվում պատմության մեջ և հիշողությունում։ Գործում են մատակարարի կանոնները։',suggested:'Առաջարկվող գործողություններ',image:'Բացել պատկերի ստեղծումը',attachment:'Կցել ֆայլ',removeImage:(name:string)=>`Հեռացնել ${name}`,removeFile:(name:string)=>`Հեռացնել ${name}`,removeVideo:(name:string)=>`Հեռացնել ${name}`,send:'Ուղարկել',talk:'Խոսել JARVIS-ի հետ',stop:'Դադարեցնել ստեղծումը',cancelImage:'Չեղարկել պատկերի ստեղծումը',tools:'Գործիքներ',automatic:'Ավտոմատ',chooseDot:'Ընտրել օգնական',routeSpecialist:'Ուղղել հաջորդ հարցումը մասնագետին',team:'Թիմային ռեժիմ',delegate:'Առաջադրանքը հանձնարարել հասանելի օգնականներին',personal:'Անձնական օգնական',personalTools:'Բացել հիշողությունը, առաջադրանքներն ու նշումները',search:'Որոնել զրույցները',findChat:'Գտնել պահպանված զրույցը պատմությունում',createImage:'Ստեղծել պատկեր',generateImage:'Ստեղծել տեղային SDXL Lightning-ով կամ միացված Gemini-ով'},
  ru:{nav:'Открыть навигацию',model:'Выбрать модель ИИ',temporaryStart:'Начать временный чат',temporaryEnd:'Завершить временный чат',account:'Открыть меню аккаунта',conversation:'Чат JARVIS',earlier:'Показать предыдущие сообщения',thinking:'JARVIS думает…',temporaryNote:'Временный чат · не сохраняется в истории и памяти. Действуют правила провайдера.',suggested:'Предлагаемые действия',image:'Открыть генерацию изображений',attachment:'Добавить вложение',removeImage:(name:string)=>`Удалить ${name}`,removeFile:(name:string)=>`Удалить ${name}`,removeVideo:(name:string)=>`Удалить ${name}`,send:'Отправить',talk:'Говорить с JARVIS',stop:'Остановить генерацию',cancelImage:'Отменить создание изображения',tools:'Инструменты',automatic:'Автоматически',chooseDot:'Выбрать помощника',routeSpecialist:'Направить следующий запрос специалисту',team:'Командный режим',delegate:'Назначить задачу доступным помощникам',personal:'Личный помощник',personalTools:'Открыть память, задачи и заметки',search:'Поиск по чатам',findChat:'Найти сохранённый чат в истории',createImage:'Создать изображение',generateImage:'Создать локально через SDXL Lightning или подключённый Gemini'}
} as const
const studioCopy={
  en:{commands:'Commands',filter:'Type to filter',noMatch:'No matching commands',chooseDot:'Choose a Dot',selectDot:'Select who handles your next message',automatic:'Automatic',automaticRouting:'JARVIS routes each task to a suitable agent',closeDots:'Close Dot selector',camera:'Camera',photos:'Photo Library',videos:'Videos',files:'Files',documents:'Documents',imageStudio:'JARVIS IMAGE STUDIO',closeImage:'Close image generation',describe:'Describe your image',promptPlaceholder:'Subject, setting, style and light',engine:'Engine',local:'Local On-Device · SDXL Lightning',cloud:'Gemini · Cloud',connectSettings:'Connect in Settings',fastProfile:'Fast SDXL Lightning profile: 4 inference steps at 1024 × 1024.',advanced:'Advanced controls',seed:'Seed (optional)',random:'Random',invalidSeed:'Enter an integer from 0 to 4294967295.',negative:'Negative prompt',avoid:'Details to avoid',promptGuidance:'Put key details first. Long prompts may be truncated.',onlineCredit:'Local inference requires an online credit check.',temporaryHistory:'Temporary chat is excluded from history.',promptSync:'The prompt syncs with chat history.',editImages:'Edit attached images or the last generated image',geminiDisclose:'Your prompt and reference images will be sent to Google Gemini. Charges may apply.',generate:'Generate Image'},
  hy:{commands:'Հրամաններ',filter:'Գրեք՝ զտելու համար',noMatch:'Համապատասխան հրաման չկա',chooseDot:'Ընտրել օգնականին',selectDot:'Ընտրեք՝ ով կպատասխանի հաջորդ հաղորդագրությանը',automatic:'Ավտոմատ',automaticRouting:'JARVIS-ը յուրաքանչյուր առաջադրանքի համար ընտրում է համապատասխան օգնականին',closeDots:'Փակել օգնականների ընտրությունը',camera:'Տեսախցիկ',photos:'Լուսանկարների գրադարան',videos:'Տեսանյութեր',files:'Ֆայլեր',documents:'Փաստաթղթեր',imageStudio:'JARVIS ՊԱՏԿԵՐԻ ՍՏՈՒԴԻԱ',closeImage:'Փակել պատկերի ստեղծումը',describe:'Նկարագրեք պատկերը',promptPlaceholder:'Թեմա, միջավայր, ոճ և լուսավորություն',engine:'Շարժիչ',local:'Տեղային սարքում · SDXL Lightning',cloud:'Gemini · Ամպային',connectSettings:'Միացնել կարգավորումներում',fastProfile:'Արագ SDXL Lightning ռեժիմ․ 4 քայլ՝ 1024 × 1024 չափով։',advanced:'Լրացուցիչ կարգավորումներ',seed:'Սերմ (ըստ ցանկության)',random:'Պատահական',invalidSeed:'Մուտքագրեք 0-ից 4294967295 ամբողջ թիվ։',negative:'Բացասական հարցում',avoid:'Ինչից խուսափել',promptGuidance:'Կարևոր մանրամասները նշեք սկզբում։ Երկար հարցումը կարող է կրճատվել։',onlineCredit:'Տեղային ստեղծման համար պետք է առցանց ստուգել միավորները։',temporaryHistory:'Ժամանակավոր զրույցը չի պահվում պատմությունում։',promptSync:'Հարցումը համաժամացվում է զրույցի պատմության հետ։',editImages:'Խմբագրել կցված կամ վերջին ստեղծված պատկերը',geminiDisclose:'Հարցումն ու հղումային պատկերները կուղարկվեն Google Gemini-ին։ Կարող են գանձվել վճարներ։',generate:'Ստեղծել պատկեր'},
  ru:{commands:'Команды',filter:'Введите текст для фильтрации',noMatch:'Подходящих команд нет',chooseDot:'Выбрать помощника',selectDot:'Выберите, кто обработает следующее сообщение',automatic:'Автоматически',automaticRouting:'JARVIS выберет подходящего помощника для каждой задачи',closeDots:'Закрыть выбор помощника',camera:'Камера',photos:'Медиатека',videos:'Видео',files:'Файлы',documents:'Документы',imageStudio:'СТУДИЯ ИЗОБРАЖЕНИЙ JARVIS',closeImage:'Закрыть генератор изображений',describe:'Опишите изображение',promptPlaceholder:'Объект, место, стиль и освещение',engine:'Модель',local:'Локально на устройстве · SDXL Lightning',cloud:'Gemini · Облако',connectSettings:'Подключить в настройках',fastProfile:'Быстрый профиль SDXL Lightning: 4 шага, 1024 × 1024.',advanced:'Дополнительные настройки',seed:'Seed (необязательно)',random:'Случайный',invalidSeed:'Введите целое число от 0 до 4294967295.',negative:'Негативный промпт',avoid:'Каких деталей избегать',promptGuidance:'Укажите важные детали в начале. Длинный запрос может быть сокращён.',onlineCredit:'Для локальной генерации нужна онлайн-проверка кредитов.',temporaryHistory:'Временный чат не сохраняется в истории.',promptSync:'Промпт синхронизируется с историей чата.',editImages:'Изменить вложенное или последнее созданное изображение',geminiDisclose:'Запрос и референсные изображения будут отправлены в Google Gemini. Возможна плата.',generate:'Создать изображение'}
} as const

type Props = {
  retryImage?: { prompt: string; engine: 'local' | 'gemini'; options: ImageOptions; mode: LocalImageMode }
  locale?:keyof typeof labels
  avatar?:string
  defaultQuality?:LocalImageMode
  act?:Act
  initialDraft?: string
  onDraft?: (value: string) => void
  geminiAvailable?: boolean
  name: string
  email?: string
  modelLabel?: string
  modelChoices?: { id: string; label: string; description: string; selected?: boolean; locked?: boolean }[]
  temporary?: boolean
  onMenu?: () => void
  onOpenModelSelector?: () => void
  onSelectModel?: (id: string) => void
  onTemporary?: () => void
  onAccount?: () => void
  onTaskMode?: () => void
  busy: boolean
  phase?: 'idle' | 'listening' | 'thinking' | 'speaking' | 'executing'
  historyCount?: number
  initialAgent?: DotId | 'chat'
  onActiveDotChange?: (dot: DotId | 'chat') => void
  onTeamCommand?: (task: string) => void
  messages?: ChatMessage[]
  activity?: string
  imageQuotaText?: string
  generatedImages?: GeneratedImage[]
  onRegenerateImage?: (image: GeneratedImage) => void
  onGenerateImage?: (prompt: string, provider: 'local' | 'gemini', mode: LocalImageMode, options?: ImageOptions) => void
  onCancelImage?: () => void
  onAsk: (text: string, dot: DotId | 'chat', imageMode: LocalImageMode) => void
  onVoice: (dot: DotId | 'chat') => void
  onHistory?: () => void
  onAssistant?: () => void
  onCamera?: () => void
  onPhotos?: () => void
  onFiles?: () => void
  onDocuments?: () => void
  onVideos?: () => void
  imagePreviews?: { name: string; preview: string }[]
  filePreviews?: { name: string; mimeType: string; bytes: number; truncated?: boolean }[]
  videoPreviews?: { id: string; name: string; mimeType: string; bytes: number; duration?: number; src: string; poster?: string }[]
  notice?: string
  onRemoveImage?: (index: number) => void
  onRemoveFile?: (index: number) => void
  onRemoveVideo?: (index: number) => void
  onPresentationChange?: (messageId: string, spec: import('../services/presentation').DeckSpec) => void
  onPresentationRegenerate?: (messageId: string, index: number) => Promise<void>
}

export function HomeScreen({ locale='en',avatar,defaultQuality='balanced',act,retryImage, initialDraft, onDraft, geminiAvailable, name, modelLabel, modelChoices = [], temporary = false, onMenu, onOpenModelSelector, onSelectModel, onTemporary, onAccount, onTaskMode, busy, phase = 'idle', historyCount = 0, initialAgent = 'chat', onActiveDotChange, onTeamCommand, messages = [], activity = '', imageQuotaText, generatedImages = [], onRegenerateImage, onGenerateImage, onCancelImage, onAsk, onVoice, onHistory, onAssistant, onCamera, onPhotos, onFiles, onDocuments, onVideos, imagePreviews = [], filePreviews = [], videoPreviews = [], notice = '', onRemoveImage, onRemoveFile, onRemoveVideo, onPresentationChange, onPresentationRegenerate }: Props) {
  const ui=labels[locale]
  const copy=homeCopy[locale]
  const studioText=studioCopy[locale]
  const [limit,setLimit]=useState(40)
  const [text, updateText] = useState(initialDraft || '')
  const setText = (value: string) => { updateText(value); onDraft?.(value) }
  const composer = useRef<HTMLFormElement>(null)
  useEffect(() => {
    const form = composer.current
    if (!form) return
    const resize = new ResizeObserver(() => form.style.setProperty('--composer-height', form.offsetHeight + 'px'))
    resize.observe(form)
    return () => resize.disconnect()
  }, [])
  const list = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const studio = useRef<HTMLDialogElement>(null)
  const [seed, setSeed] = useState('')
  const [negative, setNegative] = useState('')
  const [edit, setEdit] = useState(false)
  useEffect(() => {
    const node = list.current
    if (!node) return
    const scroll = () => { if (follow.current) node.scrollTop = node.scrollHeight }
    const observer = new ResizeObserver(scroll)
    observer.observe(node)
    if (node.firstElementChild) observer.observe(node.firstElementChild)
    scroll()
    return () => observer.disconnect()
  }, [messages.length])
  const [dot, setDot] = useState<DotId | 'chat'>(initialAgent)
  const [attachmentsOpen, setAttachmentsOpen] = useState(false)
  const [showConversation, setShowConversation] = useState(false)
  const [imagePanelOpen, setImagePanelOpen] = useState(false)
  const [imagePrompt, setImagePrompt] = useState('')
  const [imageProvider, setImageProvider] = useState<'local' | 'gemini'>('local')
  const [imageMode, setImageMode] = useState<LocalImageMode>(defaultQuality)
  const [dotSelectorOpen, setDotSelectorOpen] = useState(false)
  const [modelSelectorOpen, setModelSelectorOpen] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(false)
  const commandQuery = text.match(/^\/([^\s]*)$/)?.[1] ?? ''
  const commandPickerOpen = text.startsWith('/') && !/\s/.test(text)
  const filteredCommands = filterChatCommands(commandQuery)
  useEffect(() => setDot(initialAgent), [initialAgent])
  const dismiss = () => { setAttachmentsOpen(false); setDotSelectorOpen(false); setModelSelectorOpen(false); setToolsOpen(false) }
  useEffect(() => {
    if (imagePanelOpen) { dismiss(); studio.current?.showModal() }
    else studio.current?.close()
  }, [imagePanelOpen])
  const size = 168
  const selected = DOTS.find(item => item.id === dot)
  const imageGenerationActive = busy && /generating locally|generating an image with gemini|preparing core ml inference/i.test(activity)
  const selectDot = (next: DotId | 'chat') => { setDot(next); onActiveDotChange?.(next); setDotSelectorOpen(false) }
  const submitText = () => {
    if (busy) return
    follow.current = true
    const parsed = parseChatCommand(text)
    if (parsed) {
      if (parsed.command.action === 'dot-picker') {
        const parts = parsed.prompt.match(/^([a-z-]+)(?:\s+([\s\S]*))?$/i)
        const requested = parts?.[1].toLowerCase()
        const requestedDot = DOTS.find(item => item.id === requested || item.name.toLowerCase().replace(/ dot$/, '').replaceAll(' ', '-') === requested)
        if (requested === 'automatic' || requested === 'auto') { selectDot('chat'); setText(parts?.[2] || ''); return }
        if (requestedDot) { selectDot(requestedDot.id); if (parts?.[2]) { onAsk(parts[2], requestedDot.id, imageMode); setShowConversation(true) } setText(''); return }
        setDotSelectorOpen(true); setText(''); return
      }
      if (parsed.command.action === 'select-dot' && parsed.command.dot) { selectDot(parsed.command.dot); if (!parsed.prompt) { setText(''); return } onAsk(parsed.prompt, parsed.command.dot, imageMode); setShowConversation(true); setText(''); return }
      if (parsed.command.action === 'image') { if (parsed.prompt) { onGenerateImage?.(parsed.prompt, 'local', imageMode); setShowConversation(true) } else setImagePanelOpen(true); setText(''); return }
      if (parsed.command.action === 'video') { onVideos?.(); setText(parsed.prompt); return }
      if (parsed.command.action === 'team') { onTeamCommand?.(parsed.prompt); setText(''); return }
    }
    if ((text.trim() || imagePreviews.length || filePreviews.length || videoPreviews.length) && !busy) { onAsk(text, dot, imageMode); setShowConversation(true); setText('') }
  }
  return <section onKeyDown={event => { if (event.key === 'Escape') dismiss() }} className={`home command-home phase-${phase}`}>
    <div className="home-particle-field" aria-hidden="true" />
    <header className="home-command-head app-topbar">
      <button className="topbar-menu-button" onClick={onMenu} aria-label={copy.nav}><Menu size={21}/></button>
      <div className="topbar-model-wrap"><button className="topbar-model-select" onClick={() => { dismiss(); setModelSelectorOpen(!modelSelectorOpen); onOpenModelSelector?.() }} aria-label={copy.model} aria-expanded={modelSelectorOpen}><span>{modelLabel || 'Auto'}</span><ChevronDown size={15}/></button>{modelSelectorOpen && <div className="topbar-model-menu" role="listbox" aria-label={copy.model}>{(modelChoices || []).map(choice => <button type="button" role="option" aria-selected={!!choice.selected} key={choice.id} disabled={choice.locked} className={choice.selected ? 'selected' : ''} onClick={() => { onSelectModel?.(choice.id); setModelSelectorOpen(false) }}><Bot size={20}/><span><strong>{choice.label}</strong><small>{choice.description}</small></span>{choice.locked ? <small>Off</small> : choice.selected ? <Check size={18}/> : <Circle size={14}/>}</button>)}</div>}</div>
      <div className="topbar-actions"><button onClick={onTemporary} className={temporary ? 'is-active' : ''} aria-label={temporary ? copy.temporaryEnd : copy.temporaryStart} title={temporary ? copy.temporaryEnd : copy.temporaryStart}><Eye size={17}/></button><button className="topbar-avatar" onClick={onAccount} aria-label={copy.account}>{avatar?<img src={avatar} alt=""/>:Array.from(name.trim())[0]?.toUpperCase() || <UserRound size={17}/>}</button></div>
    </header>
    <div className="chat-feed" ref={list} onScroll={event => {
      const node = event.currentTarget
      follow.current = node.scrollHeight - node.clientHeight - node.scrollTop < 32
    }} onPointerDown={dismiss}><div className="feed-content">
    {!messages.length && !text && <div className="home-command-hero">
      <div className="home-orb-wrap"><VoiceOrb phase={phase === 'executing' ? 'thinking' : phase} size={size}/></div>
      <div className="home-system-status">JARVIS</div>
      {!text && messages.length === 0 && !imagePreviews.length && !filePreviews.length && !videoPreviews.length && <div className="home-welcome"><h1>{ui[1]}{name ? `, ${name}` : ''}.</h1><p>{ui[2]}</p></div>}
    </div>}
    {(showConversation || messages.length > 0) && <section className="home-inline-conversation" aria-label={copy.conversation}><div className="home-inline-head"><strong>{selected?.name || 'JARVIS'} · {copy.conversation.toLocaleUpperCase(locale)}</strong></div><div className="home-inline-messages">{messages.length>limit&&<button className="earlier" onClick={()=>{follow.current=false;setLimit(v=>v+40)}}>{copy.earlier}</button>}{messages.slice(-limit).map(message => { const messageImages = message.role === 'user' ? imagePreviews.filter(item => message.text.includes(item.name)) : []; const messageFiles = message.role === 'user' ? filePreviews.filter(item => message.text.includes(item.name)) : []; const messageVideos = videoPreviews.filter(item => message.text.includes(item.name)); const generated = (message.generatedImageIds || []).flatMap(id => { const image = generatedImages.find(item => item.id === id); return image ? [image] : [] }); return <article key={message.id} className={`home-inline-message ${message.role}`}><small>{message.role === 'user' ? 'YOU' : 'JARVIS'}</small><Answer streaming={busy&&messages.at(-1)===message} text={message.text || (busy ? activity || copy.thinking : '')}/>{message.presentation&&<Suspense fallback={<p role="status">Opening presentation editor…</p>}><PresentationCard value={message.presentation} onChange={spec=>onPresentationChange?.(message.id,spec)} onRegenerateSlide={index=>onPresentationRegenerate?.(message.id,index) || Promise.resolve()}/></Suspense>}{generated.map(image => <GeneratedImageCard key={image.id} image={image} onRegenerate={onRegenerateImage}/>)}{messageImages.length > 0 && <div className="home-message-attachments">{messageImages.map((item, index) => <img key={`${item.name}-${index}`} src={item.preview} alt={item.name}/>)}</div>}{messageFiles.map((file, index) => <div className="home-message-file" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{(file.bytes / 1024).toFixed(0)} KB · attached document</small></span></div>)}{messageVideos.map(video => <video key={video.id} className="chat-video-preview" src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Video ${video.name}`} />)}{act&&!busy&&message.text&&<ChatTools message={message} act={act} temporary={temporary} latest={!retryImage&&messages.at(-1)===message}/>}</article> })}{busy && !!messages.at(-1)?.text && <div className="home-inline-thinking" role="status">{activity || copy.thinking}</div>}</div></section>}

      {!busy&&!text&&messages.at(-1)?.role==='assistant'&&!!messages.at(-1)?.text&&!retryImage&&
        <div className="followups" aria-label="Follow-up suggestions">
          {(locale==='hy'?['Ամփոփիր պատասխանը','Բեր օրինակ']:locale==='ru'?['Кратко перескажи ответ','Приведи пример']:
            filePreviews.length?['Summarize the attached document','Find key points in this document']:
            dot==='code'||messages.at(-1)?.text.includes('\x60\x60\x60')?['Explain the code','Write tests for this code']:['Summarize your answer','Give me an example']).map(value=>
          <button type="button" key={value} onClick={()=>{setText(value);composer.current?.querySelector('textarea')?.focus()}}>{value}</button>)}
        </div>}
      {temporary && <div className="temporary-chat-note" role="status">{copy.temporaryNote}</div>}
      {!text && messages.length === 0 && !imagePreviews.length && !filePreviews.length && !videoPreviews.length && <div className="home-suggestions" aria-label={copy.suggested}><button type="button" onClick={() => { setText(locale==='hy'?'Օգնիր ինձ ուսումնասիրել ':locale==='ru'?'Помоги мне разобраться в теме ':'Help me explore and learn about '); document.querySelector<HTMLTextAreaElement>('.home-ask textarea')?.focus() }}><BookOpen size={17}/><span>{ui[8]}</span><ChevronDown size={14}/></button><button type="button" onClick={() => { setImagePanelOpen(true) }}><ScanSearch size={17}/><span>{ui[7]}</span><ChevronDown size={14}/></button><button type="button" onClick={onHistory}><CornerUpLeft size={17}/><span>{ui[6]}</span><ChevronDown size={14}/></button></div>}
      {!text && messages.length === 0 && !imagePreviews.length && !filePreviews.length && !videoPreviews.length && <div className="home-chat-task-toggle"><span className="selected">{ui[9]}</span><button type="button" onClick={onTaskMode}>{ui[10]}</button></div>}
        {imagePreviews.length > 0 && <div className="home-image-previews">{imagePreviews.map((item, index) => <div className="home-image-preview" key={`${item.name}-${index}`}><img src={item.preview} alt={item.name}/><button onClick={() => onRemoveImage?.(index)} aria-label={copy.removeImage(item.name)}><X size={13}/></button></div>)}</div>}
      {filePreviews.map((file, index) => <div className="home-file-preview" key={`${file.name}-${index}`}><FileText size={15}/><span>{file.name}<small>{file.mimeType} · {(file.bytes / 1024).toFixed(0)} KB · {file.truncated ? 'text truncated at 30,000 characters' : 'text extracted locally'}</small></span><button onClick={() => onRemoveFile?.(index)} aria-label={copy.removeFile(file.name)}><X size={14}/></button></div>)}
      {videoPreviews.map((video, index) => <div className="home-video-preview" key={video.id}><video src={video.src} poster={video.poster} controls playsInline preload="metadata" aria-label={`Preview ${video.name}`}/><span><strong>{video.name}</strong><small>{video.mimeType} · {(video.bytes / 1024 / 1024).toFixed(1)} MB{video.duration ? ` · ${Math.floor(video.duration / 60)}:${String(Math.floor(video.duration % 60)).padStart(2, '0')}` : ''}</small></span><button onClick={() => onRemoveVideo?.(index)} aria-label={copy.removeVideo(video.name)}><X size={14}/></button></div>)}
      {notice && notice !== activity && messages.at(-1)?.text !== notice && <div className="home-attachment-notice" role="alert">{notice}</div>}
      {!busy && retryImage && <button className="retry-image" onClick={() => {
        setImagePrompt(retryImage.prompt)
        setImageProvider(retryImage.engine)
        setImageMode(retryImage.mode)
        setNegative(retryImage.options.negativePrompt || '')
        setSeed(retryImage.options.seed?.toString() || '')
        setEdit(!!retryImage.options.edit)
        setImagePanelOpen(true)
      }}>Review and retry image</button>}
      {activity && !messages.length && <p role="status">{activity}</p>}
    </div></div>
    <div className="home-composer-zone">
      <form ref={composer} className="home-ask command-composer" onSubmit={event => { event.preventDefault(); submitText() }}>
        <div className="home-composer-top">
          <button type="button" className={`home-agent-select ${dot !== 'chat' ? 'dot-selected' : ''}`} aria-expanded={dotSelectorOpen} aria-label={dot === 'chat' ? copy.chooseDot : `${selected?.name}. ${copy.chooseDot}`} onClick={() => { dismiss(); setDotSelectorOpen(!dotSelectorOpen) }}><Sparkles size={16}/>{dot === 'chat' && <span>{copy.automatic}</span>}{dot !== 'chat' && <span>{selected?.name.replace(/ Dot$/, '')}</span>}<ChevronDown size={14}/></button>
          <button type="button" className="home-tools-trigger" aria-expanded={toolsOpen} onClick={() => { setAttachmentsOpen(false); setDotSelectorOpen(false); setModelSelectorOpen(false); setToolsOpen(value => !value) }}><Sparkles size={15}/> {copy.tools}</button>
          {dot !== 'chat' && <button type="button" className="home-active-dot-clear" onClick={() => selectDot('chat')}>{copy.automatic}</button>}
        </div>
        {toolsOpen && <div className="home-tools-menu" role="menu" aria-label={copy.tools}><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setDotSelectorOpen(true) }}><Bot size={16}/><span><strong>{copy.chooseDot}</strong><small>{copy.routeSpecialist}</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); onTaskMode?.() }}><Sparkles size={16}/><span><strong>{copy.team}</strong><small>{copy.delegate}</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); onAssistant?.() }}><UserRound size={16}/><span><strong>{copy.personal}</strong><small>{copy.personalTools}</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); onHistory?.() }}><Search size={16}/><span><strong>{copy.search}</strong><small>{copy.findChat}</small></span></button><button type="button" role="menuitem" onClick={() => { setToolsOpen(false); setImagePrompt(text.trim()); setImagePanelOpen(true) }}><ImagePlus size={16}/><span><strong>{copy.createImage}</strong><small>{copy.generateImage}</small></span></button></div>}
        {commandPickerOpen && <div className="chat-command-picker" role="listbox" aria-label={studioText.commands}><div className="chat-command-picker-head"><Search size={14}/><span>{studioText.commands.toLocaleUpperCase(locale)}</span><small>{studioText.filter}</small></div>{filteredCommands.map(command => <button type="button" role="option" key={command.name} onMouseDown={event => event.preventDefault()} onClick={() => { if (command.name === '/dot') { setDotSelectorOpen(true); setText('') } else if (command.name === '/image') { setImagePanelOpen(true); setText('') } else setText(`${command.name} `) }}><span className="chat-command-icon"><Bot size={16}/></span><span><strong>{command.name}</strong><small>{command.description}</small></span></button>)}{filteredCommands.length === 0 && <p>{studioText.noMatch}</p>}</div>}
        {dotSelectorOpen && <div className="chat-dot-selector" role="dialog" aria-label={studioText.chooseDot}><div className="chat-dot-selector-head"><span><strong>{studioText.chooseDot}</strong><small>{studioText.selectDot}</small></span><button type="button" onClick={() => setDotSelectorOpen(false)} aria-label={studioText.closeDots}><X size={17}/></button></div><button type="button" className={`chat-dot-option ${dot === 'chat' ? 'selected' : ''}`} aria-pressed={dot === 'chat'} onClick={() => selectDot('chat')}><span className="chat-dot-option-art"><Sparkles size={18}/></span><span><strong>{studioText.automatic}</strong><small>{studioText.automaticRouting}</small></span>{dot === 'chat' ? <Check size={18}/> : <Circle size={14}/>}</button>{DOTS.filter(item => item.id !== 'jarvis').map(item => <button type="button" className={`chat-dot-option ${dot === item.id ? 'selected' : ''}`} key={item.id} aria-pressed={dot === item.id} onClick={() => selectDot(item.id)} style={{ '--dot-color': item.color } as React.CSSProperties}><DotArtwork dot={item.id} label={item.name} fallback={item.icon} className="chat-dot-option-art"/><span><strong>{item.name.replace(/ Dot$/, '')}</strong><small>{item.id === 'computer' ? 'Use Computer Control status and supported phone actions' : item.role}</small></span>{dot === item.id ? <Check size={18}/> : <Circle size={14}/>}</button>)}</div>}
        <textarea value={text} onFocus={dismiss} onChange={event => { dismiss(); setText(event.target.value) }} placeholder={ui[0]} aria-label={ui[0]} rows={2} enterKeyHint="enter" />
        <div className="home-composer-bottom">
          <button type="button" className="home-image-generate-toggle" aria-label={copy.image} aria-expanded={imagePanelOpen} onClick={() => { setImagePrompt(text.trim() || imagePrompt); setImagePanelOpen(true) }}><ImagePlus size={18}/></button>
          <div className="home-attach-wrap">
            <button type="button" aria-label={copy.attachment} onClick={() => { dismiss(); setAttachmentsOpen(!attachmentsOpen) }}><Paperclip size={19}/></button>
          {attachmentsOpen && <div className="home-attach-menu"><button type="button" onClick={() => { onCamera?.(); setAttachmentsOpen(false) }}>{studioText.camera}</button><button type="button" onClick={() => { onPhotos?.(); setAttachmentsOpen(false) }}>{studioText.photos}</button><button type="button" onClick={() => { onVideos?.(); setAttachmentsOpen(false) }}>{studioText.videos}</button><button type="button" onClick={() => { onFiles?.(); setAttachmentsOpen(false) }}>{studioText.files}</button><button type="button" onClick={() => { onDocuments?.(); setAttachmentsOpen(false) }}>{studioText.documents}</button></div>}
          </div>
          <span className="home-composer-hint">{imagePreviews.length ? `${imagePreviews.length} image${imagePreviews.length === 1 ? '' : 's'} attached` : temporary ? 'Temporary' : 'Voice'}</span>
          {busy ? <button type="button" className="home-send" aria-label={imageGenerationActive ? copy.cancelImage : copy.stop} onClick={onCancelImage}><Square size={16}/></button> : text.trim() || imagePreviews.length || filePreviews.length || videoPreviews.length ? <button type="submit" className="home-send" aria-label={copy.send} disabled={busy}><ArrowUp size={20}/></button> : <button type="button" className="home-send home-voice" aria-label={copy.talk} disabled={busy} onClick={() => onVoice(dot)}><AudioLines size={20}/></button>}
        </div>
      </form>
    </div>
    <dialog ref={studio} aria-label={copy.createImage} className="studio" onCancel={() => setImagePanelOpen(false)}>
      <form className="studio-form" onSubmit={event => {
        event.preventDefault()
        if (!imagePrompt.trim() || busy || (imageProvider === 'local' && !validSeed(seed))) return
        follow.current = true
        onGenerateImage?.(imagePrompt.trim(), imageProvider, imageMode, imageProvider === 'local'
          ? { seed: seed ? Number(seed) : undefined, negativePrompt: negative.trim() }
          : { edit })
        setShowConversation(true)
        setImageProvider('local')
        setEdit(false)
        setImagePanelOpen(false)
      }}>
        <header><strong>{studioText.imageStudio}</strong><button type="button" aria-label={studioText.closeImage} onClick={() => setImagePanelOpen(false)}><X size={20}/></button></header>
        <label>{studioText.describe}<textarea value={imagePrompt} onChange={event => setImagePrompt(event.target.value)} placeholder={studioText.promptPlaceholder} rows={3}/></label>
        <label>{studioText.engine}<select value={imageProvider} onChange={event => setImageProvider(event.target.value as 'local' | 'gemini')}>
          <option value="local">{studioText.local}</option>
          <option disabled={!geminiAvailable} value="gemini">{geminiAvailable ? studioText.cloud : `${studioText.cloud} · ${studioText.connectSettings}`}</option>
        </select></label>
        {imageProvider === 'local' ? <>
          <small>{studioText.fastProfile}</small>
          <details><summary>{studioText.advanced}</summary>
            <label>{studioText.seed}<input inputMode="numeric" placeholder={studioText.random} value={seed} onChange={event => setSeed(event.target.value)}/></label>
            {!validSeed(seed) && <small role="alert">{studioText.invalidSeed}</small>}
            <label>{studioText.negative}<input placeholder={studioText.avoid} value={negative} onChange={event => setNegative(event.target.value)}/></label>
          </details>
          <small>{studioText.promptGuidance} {studioText.onlineCredit} {temporary ? studioText.temporaryHistory : studioText.promptSync}</small>
        </> : <>
          <label><input type="checkbox" checked={edit} onChange={event => setEdit(event.target.checked)}/> {studioText.editImages}</label>
          <small>{studioText.geminiDisclose}</small>
        </>}
        {imageQuotaText && <small>{imageQuotaText}</small>}
        <button className="studio-submit" type="submit" disabled={!imagePrompt.trim() || busy || (imageProvider === 'local' ? !validSeed(seed) : !geminiAvailable)}>{studioText.generate}</button>
      </form>
    </dialog>
  </section>
}
