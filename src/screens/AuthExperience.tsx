import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, CircleAlert, Eye, EyeOff, KeyRound, LogOut, ShieldCheck, Sparkles, UserRound } from 'lucide-react'
import { authClient, authConfigured, currentUser, recoverPassword, register, signIn, signInWithProvider, signOut, updateAccount } from '../services/auth'
import type { User } from '@supabase/supabase-js'
import { subscribeAuthLifecycle } from '../services/auth-lifecycle'

type Page = 'welcome' | 'login' | 'register' | 'recovery' | 'reset' | 'verify' | 'account'
export function AuthExperience({ close, required = false }: { close: () => void; required?: boolean }) {
  const [page, setPage] = useState<Page>('welcome')
  const [user, setUser] = useState<User | null>(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [name, setName] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const running = useRef(false)

  useEffect(() => {
    const unsubscribeLifecycle = subscribeAuthLifecycle(result => {
      if (result.status === 'success') {
        setNotice('Sign-in completed securely.')
        void currentUser().then(value => { setUser(value); if (value) setPage('account') }).catch(() => setError('Sign-in completed, but the account could not be loaded.'))
      } else if (result.status === 'cancelled') setNotice(result.message)
      else if (result.status === 'error') setError(result.message)
    })
    if (!authClient) return unsubscribeLifecycle
    void currentUser().then(value => { setUser(value); if (value) setPage('account') }).catch(cause => setError(String(cause)))
    const { data } = authClient.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      if (event === 'PASSWORD_RECOVERY') setPage('reset')
      else if (session?.user) setPage('account')
    })
    return () => { data.subscription.unsubscribe(); unsubscribeLifecycle() }
  }, [])

  const run = async (action: () => Promise<void>) => {
    if (running.current) return
    running.current = true; setBusy(true); setError(''); setNotice('')
    try { await action() } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)) } finally { setBusy(false) }
    running.current = false
  }
  const submit = (event: React.FormEvent) => {
    event.preventDefault()
    if (page === 'login') return void run(async () => { const result = await signIn(email, password); if (!result.user) throw new Error('Sign in did not return an account.') })
    if (page === 'register') return void run(async () => {
      if (password.length < 8) throw new Error('Choose a password with at least 8 characters.')
      if (password !== confirmPassword) throw new Error('The passwords do not match.')
      const result = await register(email, password, name.trim())
      if (result.message) { setNotice(result.message); setPage('verify') }
    })
    if (page === 'recovery') return void run(async () => { await recoverPassword(email); setNotice('If an account exists for this email, Supabase will send a password reset link.') })
    if (page === 'reset') return void run(async () => { if (password.length < 8) throw new Error('Choose a password with at least 8 characters.'); await updateAccount({ password }); setPassword(''); setNotice('Password updated. Your secure session is active.'); setPage('account') })
  }
  const title = page === 'welcome' ? 'Activate JARVIS' : page === 'login' ? 'Welcome back' : page === 'register' ? 'Create account' : page === 'recovery' || page === 'reset' ? 'Reset access' : page === 'verify' ? 'Verify your email' : 'Account control'

  return <div className={`auth-experience ${required ? 'auth-required' : ''}`}>
    <div className="auth-stars" aria-hidden="true"/>{!required && <button className="auth-exit" onClick={close} aria-label="Close account"><ArrowLeft size={18}/></button>}
    <div className="auth-orbit-stage" aria-hidden="true"><span className="auth-ring auth-ring-one"/><span className="auth-ring auth-ring-two"/><span className="auth-ring auth-ring-three"/><span className="auth-orb"><i/><b/></span><span className="auth-scan"/></div>
    <div className="auth-brand"><span>JARVIS SYSTEM</span><i/> SECURE IDENTITY</div>
    <section className="auth-panel">
      <div className="auth-panel-eyebrow"><Sparkles size={13}/> AUTHENTICATION</div><h1>{title}</h1>
      {!authConfigured && <div className="auth-callout"><KeyRound size={17}/><span><strong>Supabase setup required</strong><small>Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in the iOS build environment. This screen does not fake sign in.</small></span></div>}
      {page === 'welcome' && <><p>Secure your personal intelligence across sessions with an account protected by Supabase.</p><button className="auth-primary" disabled={!authConfigured} onClick={() => setPage('login')}>Sign in <span>→</span></button><button className="auth-secondary" disabled={!authConfigured} onClick={() => setPage('register')}>Create an account</button><div className="auth-divider">OR CONTINUE WITH</div><div className="auth-socials"><button disabled={!authConfigured} onClick={() => void run(() => signInWithProvider('google'))}>Google</button><button disabled={!authConfigured} onClick={() => void run(() => signInWithProvider('apple'))}>Apple</button></div><div className="auth-trust"><ShieldCheck size={14}/> Encrypted session storage on iPhone</div></>}
      {(page === 'login' || page === 'register' || page === 'recovery' || page === 'reset') && <form onSubmit={submit} className="auth-form">
        {page === 'register' && <label>Display name<input value={name} onChange={event => setName(event.target.value)} placeholder="Your name" autoComplete="name"/></label>}
        <label>Email address<input type="email" value={email} onChange={event => setEmail(event.target.value)} placeholder="you@example.com" autoComplete="email" required/></label>
        {(page === 'login' || page === 'register' || page === 'reset') && <label>{page === 'reset' ? 'New password' : 'Password'}<span className="auth-password"><input type={showPassword ? 'text' : 'password'} value={password} onChange={event => setPassword(event.target.value)} autoComplete={page === 'login' ? 'current-password' : 'new-password'} required minLength={8}/><button type="button" onClick={() => setShowPassword(v => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span></label>}
        {page === 'register' && <label>Confirm password<input type={showPassword ? 'text' : 'password'} value={confirmPassword} onChange={event => setConfirmPassword(event.target.value)} autoComplete="new-password" required/></label>}
        {page === 'login' && <button type="button" className="auth-link auth-forgot" onClick={() => setPage('recovery')}>Forgot password?</button>}
        <button className="auth-primary" type="submit" disabled={busy || !authConfigured}>{busy ? 'Connecting…' : page === 'login' ? 'Sign in securely' : page === 'register' ? 'Create account' : page === 'reset' ? 'Update password' : 'Send recovery link'}</button>
        {(page === 'login' || page === 'register') && <button type="button" className="auth-link" onClick={() => { setError(''); setNotice(''); setPage(page === 'login' ? 'register' : 'login') }}>{page === 'login' ? 'New to JARVIS? Create an account' : 'Already registered? Sign in'}</button>}
      </form>}
      {page === 'verify' && <><p>Follow the verification link Supabase sent to <strong>{email}</strong>. Once verified, return to sign in.</p><button className="auth-primary" onClick={() => setPage('login')}>Return to sign in</button><button className="auth-link" onClick={() => setPage('register')}>Use a different email</button></>}
      {page === 'account' && user && <div className="auth-account"><div className="auth-user-icon"><UserRound size={23}/></div><strong>{user.user_metadata?.display_name || user.email}</strong><span>{user.email}</span><div className="auth-callout"><CheckCircle2 size={17}/><span><strong>Authenticated</strong><small>Session managed by Supabase. Offline access is available only while the previously stored session remains valid; expired sessions need internet to refresh.</small></span></div><label>Display name<input value={name || String(user.user_metadata?.display_name || '')} onChange={event => setName(event.target.value)}/></label><button className="auth-primary" disabled={busy} onClick={() => void run(async () => { const changed = await updateAccount({ data: { display_name: name } }); setUser(changed); setNotice('Profile updated.') })}>Save profile</button><button className="auth-danger" disabled={busy} onClick={() => void run(async () => { await signOut(); setUser(null); setPage('welcome') })}><LogOut size={16}/> Sign out</button></div>}
      {notice && <div className="auth-notice"><CheckCircle2 size={15}/>{notice}</div>}{error && <div className="auth-error"><CircleAlert size={15}/>{error}</div>}
      {page !== 'welcome' && page !== 'account' && page !== 'verify' && page !== 'reset' && <button className="auth-back" onClick={() => setPage('welcome')}>← Back to activation</button>}
    </section>
    <footer className="auth-footer">JARVIS · PRIVATE PERSONAL INTELLIGENCE</footer>
  </div>
}
