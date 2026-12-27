import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Eye, EyeOff, CheckCircle2 } from 'lucide-react'
import { authConfigured, recoverPassword, register, resendVerification, signIn, signInWithProvider, updateAccount } from '../services/auth'
import { subscribeAuthLifecycle } from '../services/auth-lifecycle'
import { bounded, labels, localeFor } from '../services/preferences'
import { VoiceOrb } from './VoiceOrb'

type Page='login'|'register'|'recovery'|'reset'|'verify'
const social = String(import.meta.env.VITE_AUTH_PROVIDERS || '').split(',')

export function AuthExperience({ close, required=false, reset=false, initialError='' }: {initialError?:string;close:()=>void; required?:boolean; reset?:boolean}) {
  const [page,setPage]=useState<Page>(reset?'reset':'login')
  const [name,setName]=useState('')
  const [email,setEmail]=useState('')
  const [password,setPassword]=useState('')
  const [confirm,setConfirm]=useState('')
  const [show,setShow]=useState(false)
  const [notice,setNotice]=useState('')
  const [error,setError]=useState(initialError)
  const [busy,setBusy]=useState(false)
  const running=useRef(false)
  const login=page==='login'
  const signup=page==='register'
  const newPassword=signup||page==='reset'
  const strength=Number(password.length>=8)+Number(password.length>=14)+Number(/\p{L}/u.test(password)&&/\d/.test(password))+Number(/[^\p{L}\d]/u.test(password))
  const l=labels[localeFor('auto',navigator.language)]
  const go=(next:Page)=>{
    if(running.current)return
    setPassword('');setConfirm('');setShow(false);setError('');setNotice('');setPage(next)
  }
  useEffect(()=>subscribeAuthLifecycle(result=>{
    if(result.status==='error')setError(result.message)
    if(result.status==='cancelled')setNotice(result.message)
  }),[])
  const run=async(action:()=>Promise<void>)=>{
    if(running.current)return
    running.current=true;setBusy(true);setNotice('');setError('')
    try{await bounded(action(),30000)}
    catch(cause){setError(cause instanceof Error?cause.message:'Could not reach the account service. Try again.')}
    finally{running.current=false;setBusy(false)}
  }
  const submit=async()=>{
    if(newPassword && password!==confirm)throw new Error('The passwords do not match.')
    if(newPassword && password.length<8)throw new Error('Use at least eight characters.')
    if(login){await signIn(email,password);return}
    if(signup){
      if(!name.trim())throw new Error('Enter your full name.')
      await register(email,password,name.trim());setPassword('');setConfirm('');setPage('verify');return
    }
    if(page==='verify'){await resendVerification(email);setNotice('Check your inbox for the new link.');return}
    if(page==='reset'){await updateAccount({password});setPassword('');setConfirm('');close();return}
    await recoverPassword(email);setNotice('If this address has an account, check your inbox for a reset link.')
  }
  return <main className="identity auth-experience" data-auth-page={page} aria-labelledby="auth-title">
    <section className="identity-card">
      <div className="identity-brand"><VoiceOrb size={66} phase={busy?'thinking':'idle'}/>JARVIS</div>
      <h1 id="auth-title">{login?l[15]:signup?l[12]:page==='verify'?'Verify your email':page==='reset'?'Choose a new password':'Reset your password'}</h1>
      <p>{login?'Sign in to continue your conversations.':signup?'One account for your conversations and personal workspace.':page==='verify'?'Open the verification link Supabase sent to '+email+'.':page==='reset'?'Choose a unique password to finish recovery.':'Use the email address associated with your account.'}</p>
      {!authConfigured && <p role="alert">Account service unavailable. This build needs Supabase configuration.</p>}
      <form key={page} className="identity-form" aria-busy={busy} onSubmit={event=>{event.preventDefault();void run(submit)}}>
        <fieldset disabled={busy||!authConfigured}>
          {signup&&<label>Full name<input required maxLength={80} autoComplete="name" value={name} onChange={e=>setName(e.target.value)}/></label>}
          {page!=='reset'&&page!=='verify'&&<label>{l[13]}<input required type="email" autoCapitalize="none" spellCheck={false} autoComplete={login?'username':'email'} value={email} onChange={e=>setEmail(e.target.value)}/></label>}
          {(login||newPassword)&&<><label>{l[14]}<span className="secret"><input required minLength={newPassword?8:1} autoComplete={login?'current-password':'new-password'} type={show?'text':'password'} value={password} onChange={e=>setPassword(e.target.value)}/><button className="identity-password-toggle" type="button" onClick={()=>setShow(!show)} aria-label={show?'Hide password':'Show password'}>{show?<EyeOff/>:<Eye/>}</button></span></label>
          {newPassword&&<><meter aria-label="Password strength estimate" value={password.length<8?0:strength} min={0} max={4}/><small>Use at least 8 characters. Longer passwords are stronger.</small>
          <label>Confirm password<input required type={show?'text':'password'} autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
          {confirm&&password!==confirm&&<small role="alert">Passwords do not match.</small>}</>}</>}
          {login&&<button type="button" className="text-link identity-link" onClick={()=>go('recovery')}>Forgot password?</button>}
          <button className="primary-action identity-submit" type="submit">{busy?'Connecting…':login?l[11]:signup?l[12]:page==='verify'?'Resend verification email':page==='reset'?'Save password':'Send reset link'}</button>
        </fieldset>
      </form>
      {error&&<p className="identity-message identity-error" role="alert">{error}</p>}{notice&&<p className="identity-message identity-notice" role="status"><CheckCircle2 size={16}/> {notice}</p>}
      {login&&authConfigured&&(['apple','google'] as const).filter(provider=>social.includes(provider)).map(provider=><button className="identity-social" key={provider} disabled={busy} onClick={()=>void run(()=>signInWithProvider(provider))}>Continue with {provider==='apple'?'Apple':'Google'}</button>)}
      {page!=='reset'&&<button className="identity-secondary" disabled={busy} onClick={()=>go(login?'register':'login')}>{login?l[12]:<><ArrowLeft size={16}/> Back to sign in</>}</button>}
      {(!required||reset)&&<button className="identity-cancel" disabled={busy} onClick={close}>Cancel</button>}
    </section>
  </main>
}
