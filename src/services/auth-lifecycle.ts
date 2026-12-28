import { App } from '@capacitor/app'
import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { authClient, authRedirectUrl } from './auth'
import { createOAuthCallbackProcessor, type OAuthCallbackResult } from './oauth-callback'
import { consumeOAuthAttemptCancellation, finishOAuthAttempt } from './oauth-attempt'

type WidgetRoute='chat'|'images'|'scheduled'
let pendingRoute:WidgetRoute|undefined
let routeListener:((route:WidgetRoute)=>void)|undefined
export function listenWidget(listener:(route:WidgetRoute)=>void){
  routeListener=listener
  if(pendingRoute){listener(pendingRoute);pendingRoute=undefined}
  return ()=>{routeListener=undefined}
}

type Listener = (result: OAuthCallbackResult) => void
const listeners = new Set<Listener>()
let startup: Promise<void> | null = null
let pendingResult: OAuthCallbackResult | null = null

function publish(result: OAuthCallbackResult) {
  if (listeners.size === 0) { pendingResult = result; return }
  for (const listener of listeners) listener(result)
}

export function subscribeAuthLifecycle(listener: Listener) {
  listeners.add(listener)
  if (pendingResult) { const result = pendingResult; pendingResult = null; listener(result) }
  return () => { listeners.delete(listener) }
}

export function startAuthLifecycle() {
  if (startup) return startup
  startup = (async () => {
    const client = authClient
    if (!Capacitor.isNativePlatform() || !client) return
    const processCallback = createOAuthCallbackProcessor({
      redirectUrl: authRedirectUrl,
      exchangeCode: async code => {
        const { error } = await client.auth.exchangeCodeForSession(code)
        if (error) throw error
      },
      closeBrowser: async () => { finishOAuthAttempt(); await Browser.close() },
      onResult: result => {
        if (result.status !== 'ignored') publish(result)
        if (result.status === 'cancelled' || result.status === 'error') finishOAuthAttempt()
      },
    })
    const acceptCallback = (url: string) => {
      const route=url.match(/^com\.jarvisdots\.mobile:\/\/widget\/(chat|images|scheduled)$/)?.[1] as WidgetRoute|undefined
      if(route){
        if(routeListener)routeListener(route)
        else pendingRoute=route
        return null
      }
      if (url !== authRedirectUrl && !url.startsWith(`${authRedirectUrl}?`) && !url.startsWith(`${authRedirectUrl}#`)) return null
      // Stop the browser-cancel timer immediately; Safari can emit its close event
      // before the asynchronous PKCE exchange finishes.
      finishOAuthAttempt()
      return processCallback(url)
    }

    // Install the warm callback listener before checking the cold-start URL.
    await App.addListener('appUrlOpen', ({ url }) => { acceptCallback(url) })
    await Browser.addListener('browserFinished', () => {
      if (!consumeOAuthAttemptCancellation()) return
      publish({ status: 'cancelled', message: 'Sign-in was canceled.' })
    })
    try {
      const launch = await App.getLaunchUrl()
      if (launch?.url) await acceptCallback(launch.url)
    } catch {
      // A missing launch URL is normal. Never expose callback query values.
    }
  })().catch(() => {
    startup = null
    publish({ status: 'error', message: 'Authentication callback handling could not start.' })
  })
  return startup
}
