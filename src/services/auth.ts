import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { Browser } from '@capacitor/browser'
import { beginOAuthAttempt, finishOAuthAttempt } from './oauth-attempt.ts'

type KeychainBridge = { get(options: { key: string }): Promise<{ value?: string | null }>; set(options: { key: string; value: string }): Promise<void>; remove(options: { key: string }): Promise<void> }
const Keychain = registerPlugin<KeychainBridge>('JarvisKeychain')
const nativeStorage = {
  async getItem(key: string) {
    if (Capacitor.isNativePlatform()) return (await Keychain.get({ key })).value ?? null
    return sessionStorage.getItem(key)
  },
  async setItem(key: string, value: string) {
    if (Capacitor.isNativePlatform()) return Keychain.set({ key, value })
    sessionStorage.setItem(key, value)
  },
  async removeItem(key: string) {
    if (Capacitor.isNativePlatform()) return Keychain.remove({ key })
    sessionStorage.removeItem(key)
  },
}

const viteEnvironment = (import.meta as ImportMeta & { env?: ImportMetaEnv }).env
const url = viteEnvironment?.VITE_SUPABASE_URL as string | undefined
const anonKey = viteEnvironment?.VITE_SUPABASE_ANON_KEY as string | undefined
const browserOrigin = typeof globalThis.location === 'undefined' ? 'http://localhost' : globalThis.location.origin
export const authRedirectUrl = Capacitor.isNativePlatform() ? 'com.jarvisdots.mobile://auth/callback' : `${browserOrigin}/auth/callback`
export function validAuthEndpoint(value?:string) {
  if(!value)return false
  try{
    const endpoint=new URL(value)
    return !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash &&
      (endpoint.protocol==='https:' || (endpoint.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(endpoint.hostname)))
  }catch{return false}
}
export const authConfigured = Boolean(validAuthEndpoint(url) && anonKey?.trim())
export const authClient: SupabaseClient | null = authConfigured ? createClient(url!, anonKey!, {
  auth: { storage: nativeStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
}) : null

export type AuthResult = { user: User | null; message?: string }
function requireClient() { if (!authClient) throw new Error('Connect a Supabase project by setting VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.') ; return authClient }
export function validateAuthEmail(value: string) {
  const email = value.trim()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address.')
  return email
}
export function validateAuthPassword(value: string) {
  if (value.length < 8) throw new Error('Choose a password with at least 8 characters.')
  return value
}
export async function signIn(email: string, password: string): Promise<AuthResult> {
  const { data, error } = await requireClient().auth.signInWithPassword({ email: validateAuthEmail(email), password })
  if (error) throw error
  return { user: data.user }
}
export async function register(email: string, password: string, displayName: string): Promise<AuthResult> {
  const { data, error } = await requireClient().auth.signUp({ email: validateAuthEmail(email), password: validateAuthPassword(password), options: { data: { display_name: displayName }, emailRedirectTo: authRedirectUrl } })
  if (error) throw error
  if(data.user?.id && data.user.identities?.length) {
    try { localStorage.setItem('jarvis.new.'+data.user.id,'1') } catch { /* optional onboarding */ }
  }
  return { user: data.user, message: data.session ? 'Account created and signed in.' : 'Check your email for a verification link, then return here to sign in.' }
}
export async function recoverPassword(email: string) {
  const { error } = await requireClient().auth.resetPasswordForEmail(validateAuthEmail(email), { redirectTo: authRedirectUrl })
  if (error) throw error
}
export async function signInWithProvider(provider: 'google' | 'apple') {
  const { data, error } = await requireClient().auth.signInWithOAuth({ provider, options: { redirectTo: authRedirectUrl, skipBrowserRedirect: true } })
  if (error) throw error
  if (Capacitor.isNativePlatform()) {
    if (!data.url) throw new Error('Supabase did not provide an OAuth URL.')
    beginOAuthAttempt()
    try { await Browser.open({ url: data.url, presentationStyle: 'popover' }) }
    catch (cause) { finishOAuthAttempt(); throw cause }
  } else if (data.url) location.assign(data.url)
}
export async function signOut() { const { error } = await requireClient().auth.signOut({ scope: 'local' }); if (error) throw error }
export async function currentUser() {
  // getSession reads the persisted Keychain session without requiring network,
  // which keeps local JARVIS available during a temporary offline period.
  const { data, error } = await requireClient().auth.getSession()
  if (error) throw error
  return data.session?.user ?? null
}
export async function updateAccount(input: { email?: string; password?: string; data?: Record<string, unknown> }) {
  const { data, error } = await requireClient().auth.updateUser(input)
  if (error) throw error
  return data.user
}

export async function resendVerification(email:string) {
  const {error}=await requireClient().auth.resend({type:'signup',email:validateAuthEmail(email),options:{emailRedirectTo:authRedirectUrl}})
  if(error) throw error
}

export const profileSyncAvailable=viteEnvironment?.VITE_JARVIS_PRIVATE_PICTURES==='true'
export const deletionAvailable=viteEnvironment?.VITE_JARVIS_ACCOUNT_DELETION==='true'

async function ownedClient(userId:string){
  const client=requireClient()
  const {data,error}=await client.auth.getUser()
  if(error||data.user?.id!==userId)throw new Error('Sign in to this account again to continue.')
  return client
}
export async function syncPicture(owner:string, action:'save'|'restore'|'remove',picture=''){
  if(!profileSyncAvailable)throw new Error('Private picture storage has not been configured.')
  const client=await ownedClient(owner)
  const table=client.from('jarvis_profile_pictures')
  if(action==='restore'){
    const {data,error}=await table.select('picture').eq('user_id',owner).maybeSingle()
    if(error||!data?.picture)throw new Error('No account picture could be loaded.')
    return data.picture as string
  }
  const {error}=action==='save'
    ?await table.upsert({user_id:owner,picture},{onConflict:'user_id'})
    :await table.delete().eq('user_id',owner)
  if(error)throw new Error('The private picture service could not save this change.')
}
export async function deleteOwnAccount(owner:string, confirmation:string){
  if(!deletionAvailable||confirmation!=='DELETE')throw new Error('Account deletion is unavailable or unconfirmed.')
  const client=await ownedClient(owner)
  const {data,error}=await client.functions.invoke('delete-jarvis-account',{body:{account:owner,confirmation}})
  if(error||data?.deleted!==true)throw new Error('Deletion could not be confirmed. Check your account and network. A sign-in within five minutes is required.')
}
