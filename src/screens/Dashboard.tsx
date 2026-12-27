import { useEffect,useRef,useState } from 'react'
import type {User} from '@supabase/supabase-js'
import { X, UserRound, ChevronRight, MessageSquare, Image, CircleCheck, ListChecks, Boxes, Cpu, Pencil } from 'lucide-react'
import { deletionAvailable,profileSyncAvailable,syncPicture,authClient, recoverPassword, updateAccount, validateAuthEmail, validateAuthPassword } from '../services/auth'
import { cleanPreferences,profileName,bounded, type Preferences } from '../services/preferences'
import type { Change } from './Preferences'
import { DOTS, type Conversation } from '../services/types'
import type {AssistantTask} from '../services/assistant-data'
import {recentImages,type GeneratedImage} from '../services/generated-images'

type Locale='en'|'hy'|'ru'
type Props={removeAccount:(confirmation:string)=>Promise<void>;user:User; prefs:Preferences;locale:Locale;change:Change;close:()=>void;updated:(user:User)=>void;quota:string;items:Conversation[];tasks:AssistantTask[];installed?:boolean;provider:string;ready:boolean;open:(item:Conversation)=>void;go:(route:'tasks'|'images'|'settings'|'integrations'|'phone'|'dots')=>void;logout:()=>void}
const dashboardCopy={
  en:{workspace:'My workspace',hello:'Hello',verified:'Verified',unverified:'Unverified',editProfile:'Edit my profile',loadedChats:'Loaded chats',savedImages:'Saved images',activeTasks:'Active tasks',completed:'Completed',dots:'Dots',imageModels:'Image models',usage:'Usage',billingUnavailable:'Billing, subscription plans and text usage are unavailable from this account service.',recentConversations:'Recent conversations',emptyConversations:'Your saved conversations will appear here.',recentImages:'Recent images',completedTasks:'Completed tasks',intelligenceDevices:'Intelligence and devices',automatic:'Automatic language',customInstructions:'Custom instructions enabled',noInstructions:'No custom instructions',ready:'Verified',notReady:'Not verified',connectedServices:'Connected services',phoneControl:'Phone Control',computerOffline:'Computer Control requires an authenticated Windows companion. No session is active.',natural:'Natural',formal:'Formal',friendly:'Friendly',casual:'Casual',technical:'Technical',adaptive:'Adaptive',concise:'Concise',detailed:'Detailed',memoryOn:'Memory on',memoryOff:'Memory off'},
  hy:{workspace:'Իմ տարածքը',hello:'Բարև',verified:'Հաստատված է',unverified:'Հաստատված չէ',editProfile:'Խմբագրել պրոֆիլը',loadedChats:'Բեռնված զրույցներ',savedImages:'Պահված պատկերներ',activeTasks:'Ակտիվ առաջադրանքներ',completed:'Ավարտված',dots:'Օգնականներ',imageModels:'Պատկերի մոդելներ',usage:'Օգտագործում',billingUnavailable:'Հաշիվների և տեքստի օգտագործման տվյալները հասանելի չեն այս ծառայության միջոցով։',recentConversations:'Վերջին զրույցներ',emptyConversations:'Պահված զրույցները կհայտնվեն այստեղ։',recentImages:'Վերջին պատկերներ',completedTasks:'Ավարտված առաջադրանքներ',intelligenceDevices:'Օգնական և սարքեր',automatic:'Լեզուն ավտոմատ է',customInstructions:'Անհատական հրահանգները միացված են',noInstructions:'Անհատական հրահանգներ չկան',ready:'Հաստատված է',notReady:'Չի հաստատվել',connectedServices:'Միացված ծառայություններ',phoneControl:'Հեռախոսի կառավարում',computerOffline:'Համակարգչի կառավարումը պահանջում է նույնականացված Windows ուղեկից։ Ակտիվ կապ չկա։',natural:'Բնական',formal:'Պաշտոնական',friendly:'Ընկերական',casual:'Ազատ',technical:'Տեխնիկական',adaptive:'Հարմարվող',concise:'Հակիրճ',detailed:'Մանրամասն',memoryOn:'Հիշողությունը միացված է',memoryOff:'Հիշողությունը անջատված է'},
  ru:{workspace:'Моё пространство',hello:'Здравствуйте',verified:'Подтверждён',unverified:'Не подтверждён',editProfile:'Изменить профиль',loadedChats:'Загруженные чаты',savedImages:'Сохранённые изображения',activeTasks:'Активные задачи',completed:'Завершено',dots:'Помощники',imageModels:'Модели изображений',usage:'Использование',billingUnavailable:'Данные об оплате, тарифах и текстовом использовании недоступны в этом сервисе аккаунта.',recentConversations:'Недавние чаты',emptyConversations:'Сохранённые чаты появятся здесь.',recentImages:'Недавние изображения',completedTasks:'Выполненные задачи',intelligenceDevices:'Помощник и устройства',automatic:'Автоматический язык',customInstructions:'Пользовательские инструкции включены',noInstructions:'Нет пользовательских инструкций',ready:'Проверено',notReady:'Не проверено',connectedServices:'Подключённые сервисы',phoneControl:'Управление телефоном',computerOffline:'Для управления компьютером нужен аутентифицированный Windows-компаньон. Активного подключения нет.',natural:'Естественный',formal:'Формальный',friendly:'Дружелюбный',casual:'Непринуждённый',technical:'Технический',adaptive:'Адаптивный',concise:'Кратко',detailed:'Подробно',memoryOn:'Память включена',memoryOff:'Память выключена'}
} as const
async function avatar(file:File){
  if(!/^image\/(png|jpeg|webp)$/.test(file.type)||file.size>8*1024*1024)throw new Error('Choose a JPEG, PNG or WebP up to 8 MB.')
  const bitmap=await createImageBitmap(file)
  try{
    const canvas=document.createElement('canvas');canvas.width=canvas.height=192
    const size=Math.min(bitmap.width,bitmap.height)
    canvas.getContext('2d')!.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,192,192)
    return canvas.toDataURL('image/jpeg',.86)
  }finally{bitmap.close()}
}
export function Dashboard({removeAccount,user,prefs,locale,change,close,updated,quota,items,tasks,installed,provider,ready,open,go,logout}:Props){
  const text=dashboardCopy[locale]
  const choice=(key:string)=>text[key as keyof typeof text]||key
  const dialog=useRef<HTMLDialogElement>(null)
  const editor=useRef<HTMLDetailsElement>(null)
  const [name,setName]=useState(profileName(user.user_metadata,user.email))
  const [email,setEmail]=useState(user.email||'')
  const [confirmation,setConfirmation]=useState('')
  const [password,setPassword]=useState('')
  const [repeat,setRepeat]=useState('')
  const [notice,setNotice]=useState('')
  const [busy,setBusy]=useState(false)
  const [images,setImages]=useState<number|string>('…')
  const [recent,setRecent]=useState<GeneratedImage[]>([])
  useEffect(()=>{
    const node=dialog.current!
    node.showModal()
    let active=true
    void recentImages(user.id,0,3).then(page=>{if(active){setImages(page.total);setRecent(page.images)}}).catch(()=>{if(active)setImages('Unavailable')})
    return ()=>{active=false;node.close()}
  },[user.id])
  const run=async(fn:()=>Promise<string>)=>{
    if(busy)return
    setBusy(true);setNotice('')
    try{setNotice(await bounded(fn(),30000))}
    catch(e){setNotice(e instanceof Error?e.message:'Account request failed. Try again.')}
    finally{setBusy(false)}
  }
  const done=tasks.filter(t=>t.completed).sort((a,b)=>(b.completedAt||0)-(a.completedAt||0))
  const completed=done.length
  return <dialog className="profile-sheet" ref={dialog} onCancel={close} aria-label={text.workspace}>
    <header><strong>{text.workspace}</strong><button aria-label="Close dashboard" onClick={close}><X/></button></header>
    <div className="profile-title">{prefs.avatar?<img alt="Profile" src={prefs.avatar}/>:<UserRound size={40}/>}
      <div><h1>{text.hello}, {profileName(user.user_metadata,user.email)}</h1><p>{user.email} · {user.email_confirmed_at?text.verified:text.unverified}</p></div>
    </div>
    <button className="jump-edit" onClick={()=>{
      if(!editor.current)return
      editor.current.open=true
      editor.current.querySelector('summary')?.focus()
      editor.current.scrollIntoView({block:'center'})
    }}><Pencil size={16}/> {text.editProfile}</button>
    <div className="metrics">
      <div><MessageSquare/><b>{items.length}</b>{text.loadedChats}</div><button onClick={()=>go('images')}><Image/><b>{images}</b>{text.savedImages}</button>
      <button onClick={()=>go('tasks')}><ListChecks/><b>{tasks.length-completed}</b>{text.activeTasks}</button><button onClick={()=>go('tasks')}><CircleCheck/><b>{completed}</b>{text.completed}</button>
      <button onClick={()=>go('dots')} aria-label={`Open ${DOTS.length} JARVIS Dots`}><Boxes/><b>{DOTS.length}</b>{text.dots}</button><button onClick={()=>go('settings')} aria-label="Open image model settings"><Cpu/><b>{installed===undefined?'—':Number(installed)}</b>{text.imageModels}</button>
    </div>
    <section><h2>{text.usage}</h2><p>{quota}</p><small>{text.billingUnavailable}</small></section>
    <section className="recent-activity"><h2>{text.recentConversations}</h2>
      {items.slice(0,4).map(item=><button key={item.id} onClick={()=>open(item)}><MessageSquare size={16}/><span>{item.title}</span><ChevronRight size={16}/></button>)}
      {!items.length&&<p>{text.emptyConversations}</p>}
    </section>
    {!!recent.length&&<section className="recent-activity"><h2>{text.recentImages}</h2>
      {recent.map(image=>{
        const source=items.find(item=>item.id===image.conversationId)
        return <button key={image.id} onClick={()=>source?open(source):go('images')}><img alt="" src={'data:'+image.mimeType+';base64,'+image.dataBase64} decoding="async"/><span>{image.prompt.slice(0,72)}</span><ChevronRight size={16}/></button>
      })}</section>}
    {!!done.length&&<section className="recent-activity"><h2>{text.completedTasks}</h2>
      {done.slice(0,3).map(task=><button key={task.id} onClick={()=>go('tasks')}><CircleCheck size={16}/><span>{task.title}</span><ChevronRight size={16}/></button>)}</section>}
    <section><h2>{text.intelligenceDevices}</h2>
      <p>{prefs.language==='auto'?text.automatic:prefs.language.toUpperCase()} · {choice(prefs.style)} · {choice(prefs.detail)} · {prefs.instructions.trim()?text.customInstructions:text.noInstructions}</p>
      <button onClick={()=>go('settings')}>{provider} · {ready?text.ready:text.notReady} · {prefs.memory?text.memoryOn:text.memoryOff}</button>
      <button onClick={()=>go('integrations')}>{text.connectedServices}</button>
      <button onClick={()=>go('phone')}>{text.phoneControl}</button>
      <p>{text.computerOffline}</p>
    </section>
    <fieldset disabled={busy}>
      <details ref={editor}><summary>Edit profile</summary>
        <label>Profile picture on this device<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const file=e.target.files?.[0];if(file)void run(async()=>{change({avatar:await avatar(file)});return 'Picture updated on this device.'})}}/></label>
        {prefs.avatar&&<button onClick={()=>change({avatar:''})}>Remove picture</button>}
        {profileSyncAvailable?<details><summary>Private account picture</summary>
          {prefs.avatar&&<button onClick={()=>void run(async()=>{await syncPicture(user.id,'save',prefs.avatar);return 'Picture saved to your account.'})}>Upload this picture</button>}
          <button onClick={()=>void run(async()=>{
            const image=cleanPreferences({avatar:await syncPicture(user.id,'restore')}).avatar
            if(!image)throw new Error('Invalid picture format.')
            change({avatar:image})
            return 'Account picture restored on this device.'
          })}>Restore account picture</button>
          <button onClick={()=>{if(confirm('Remove your private account picture?'))void run(async()=>{await syncPicture(user.id,'remove');return 'Account picture removed.'})}}>Remove account picture</button>
        </details>:<small>Private picture sync is unavailable. Your photo stays on this device.</small>}
        <label>Display name<input value={name} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
        <button disabled={!name.trim()} onClick={()=>void run(async()=>{updated(await updateAccount({data:{display_name:name.trim()}}));return 'Display name saved.'})}>Save profile</button>
        <label>Email address<input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)}/></label>
        <button disabled={email===user.email} onClick={()=>void run(async()=>{updated(await updateAccount({email:validateAuthEmail(email)}));return 'Email change requested. Check your inboxes for verification instructions.'})}>Request email change</button>
      </details>
      <details><summary>Account security</summary>
        <label>New password<input type="password" autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
        <label>Confirm password<input type="password" autoComplete="new-password" value={repeat} onChange={e=>setRepeat(e.target.value)}/></label>
        <button onClick={()=>void run(async()=>{if(password!==repeat)throw new Error('Passwords do not match.');await updateAccount({password:validateAuthPassword(password)});setPassword('');setRepeat('');return 'Password changed.'})}>Change password</button>
        {user.email&&<button onClick={()=>void run(async()=>{await recoverPassword(user.email!);return 'Check your inbox for a reset link.'})}>Send reset email</button>}
        <button onClick={()=>void run(async()=>{if(!authClient)throw new Error('Account service unavailable.');const {error}=await authClient.auth.signOut({scope:'others'});if(error)throw error;return 'Other refresh sessions revoked.'})}>Sign out other sessions</button>
        {deletionAvailable?<details><summary>Delete account permanently</summary>
          <p>Sign in again first if it has been more than five minutes. This removes your account, synced history, credits and account data on this device. Export anything you want to keep. Copies on other devices and manual exports may remain.</p>
          <label>Type DELETE to confirm<input value={confirmation} autoComplete="off" onChange={e=>setConfirmation(e.target.value)}/></label>
          <button className="mobile-danger-action" disabled={confirmation!=='DELETE'} onClick={()=>{
            if(confirm('Permanently delete this JARVIS account? This cannot be undone.'))void run(async()=>{await removeAccount(confirmation);return 'Account deleted.'})
          }}>Permanently delete my account</button>
        </details>:<p>Permanent account deletion requires a server-side deletion service. Clearing history does not delete your account.</p>}
      </details>
      <button onClick={logout}>Sign out of this device</button>
    </fieldset>
    {(busy||notice)&&<div className="settings-result" role="status">{busy?'Updating…':notice}</div>}
  </dialog>
}
