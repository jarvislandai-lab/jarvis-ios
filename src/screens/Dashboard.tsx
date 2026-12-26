import { useEffect,useRef,useState } from 'react'
import type {User} from '@supabase/supabase-js'
import { X, UserRound, ChevronRight, MessageSquare, Image, CircleCheck, ListChecks, Boxes, Cpu, Pencil } from 'lucide-react'
import { deletionAvailable,profileSyncAvailable,syncPicture,authClient, recoverPassword, updateAccount, validateAuthEmail, validateAuthPassword } from '../services/auth'
import { cleanPreferences,profileName,bounded, type Preferences } from '../services/preferences'
import type { Change } from './Preferences'
import { DOTS, type Conversation } from '../services/types'
import type {AssistantTask} from '../services/assistant-data'
import {recentImages,type GeneratedImage} from '../services/generated-images'

type Props={removeAccount:(confirmation:string)=>Promise<void>;user:User; prefs:Preferences;change:Change;close:()=>void;updated:(user:User)=>void;quota:string;items:Conversation[];tasks:AssistantTask[];installed?:boolean;provider:string;ready:boolean;open:(item:Conversation)=>void;go:(route:'tasks'|'images'|'settings'|'integrations'|'phone'|'dots')=>void;logout:()=>void}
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
export function Dashboard({removeAccount,user,prefs,change,close,updated,quota,items,tasks,installed,provider,ready,open,go,logout}:Props){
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
  return <dialog className="profile-sheet" ref={dialog} onCancel={close} aria-label="Account dashboard">
    <header><strong>My workspace</strong><button aria-label="Close dashboard" onClick={close}><X/></button></header>
    <div className="profile-title">{prefs.avatar?<img alt="Profile" src={prefs.avatar}/>:<UserRound size={40}/>}
      <div><h1>Hello, {profileName(user.user_metadata,user.email)}</h1><p>{user.email} · {user.email_confirmed_at?'Verified':'Unverified'}</p></div>
    </div>
    <button className="jump-edit" onClick={()=>{
      if(!editor.current)return
      editor.current.open=true
      editor.current.querySelector('summary')?.focus()
      editor.current.scrollIntoView({block:'center'})
    }}><Pencil size={16}/> Edit my profile</button>
    <div className="metrics">
      <div><MessageSquare/><b>{items.length}</b>Loaded chats</div><button onClick={()=>go('images')}><Image/><b>{images}</b>Saved images</button>
      <button onClick={()=>go('tasks')}><ListChecks/><b>{tasks.length-completed}</b>Active tasks</button><button onClick={()=>go('tasks')}><CircleCheck/><b>{completed}</b>Completed</button>
      <button onClick={()=>go('dots')} aria-label={`Open ${DOTS.length} JARVIS Dots`}><Boxes/><b>{DOTS.length}</b>Dots</button><button onClick={()=>go('settings')} aria-label="Open image model settings"><Cpu/><b>{installed===undefined?'—':Number(installed)}</b>Image models</button>
    </div>
    <section><h2>Usage</h2><p>{quota}</p><small>Billing, subscription plans and text usage are unavailable from this account service.</small></section>
    <section className="recent-activity"><h2>Recent conversations</h2>
      {items.slice(0,4).map(item=><button key={item.id} onClick={()=>open(item)}><MessageSquare size={16}/><span>{item.title}</span><ChevronRight size={16}/></button>)}
      {!items.length&&<p>Your saved conversations will appear here.</p>}
    </section>
    {!!recent.length&&<section className="recent-activity"><h2>Recent images</h2>
      {recent.map(image=>{
        const source=items.find(item=>item.id===image.conversationId)
        return <button key={image.id} onClick={()=>source?open(source):go('images')}><img alt="" src={'data:'+image.mimeType+';base64,'+image.dataBase64} decoding="async"/><span>{image.prompt.slice(0,72)}</span><ChevronRight size={16}/></button>
      })}</section>}
    {!!done.length&&<section className="recent-activity"><h2>Completed tasks</h2>
      {done.slice(0,3).map(task=><button key={task.id} onClick={()=>go('tasks')}><CircleCheck size={16}/><span>{task.title}</span><ChevronRight size={16}/></button>)}</section>}
    <section><h2>Intelligence and devices</h2>
      <p>{prefs.language==='auto'?'Automatic language':prefs.language.toUpperCase()} · {prefs.style} · {prefs.detail} detail · {prefs.instructions.trim()?'Custom instructions enabled':'No custom instructions'}</p>
      <button onClick={()=>go('settings')}>{provider} · {ready?'Verified':'Not verified'} · Memory {prefs.memory?'on':'off'}</button>
      <button onClick={()=>go('integrations')}>Connected services</button>
      <button onClick={()=>go('phone')}>Phone Control</button>
      <p>Computer Control requires an authenticated Windows companion. No session is active.</p>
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
