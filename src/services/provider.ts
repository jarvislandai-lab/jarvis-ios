import { registerPlugin, Capacitor } from '@capacitor/core'
import type { GenerateInput, InferenceProvider, ProviderStatus } from './types'

type NativeAI = {
  status(): Promise<{ available: boolean; detail: string; model: string }>
  generate(options: { conversationId: string; system: string; prompt: string }): Promise<{ text: string }>
  cancel(options: { conversationId: string }): Promise<void>
  addListener(eventName: 'generation', listener: (event: { conversationId: string; text: string }) => void): Promise<{ remove(): Promise<void> }>
}
const NativeAIPlugin = registerPlugin<NativeAI>('LocalAI')

export class FoundationModelsProvider implements InferenceProvider {
  async status(): Promise<ProviderStatus> {
    if (!Capacitor.isNativePlatform()) return { id: 'foundation', name: 'Apple Foundation Models', available: false, detail: 'Available only inside a compatible native iOS app.', onDevice: true, requiresDownload: false }
    try {
      const result = await NativeAIPlugin.status()
      return { id: 'foundation', name: result.model || 'Apple Foundation Models', available: result.available, detail: result.detail, onDevice: true, requiresDownload: false }
    } catch (error) {
      return { id: 'foundation', name: 'Apple Foundation Models', available: false, detail: `Native provider status failed: ${String(error)}`, onDevice: true, requiresDownload: false }
    }
  }

  async generate(input: GenerateInput): Promise<string> {
    if (!Capacitor.isNativePlatform()) throw new Error('Local inference requires the native iOS application. No network model fallback is configured.')
    const status = await this.status()
    if (!status.available) throw new Error(status.detail)
    let latest = ''
    const listener = await NativeAIPlugin.addListener('generation', event => {
      if (event.conversationId === input.conversationId) { latest = event.text; input.onText?.(latest) }
    })
    const abort = () => { void this.cancel(input.conversationId) }
    input.signal?.addEventListener('abort', abort, { once: true })
    try {
      const result = await NativeAIPlugin.generate({ conversationId: input.conversationId, system: input.system, prompt: input.prompt })
      return result.text || latest
    } finally {
      input.signal?.removeEventListener('abort', abort)
      await listener.remove()
    }
  }

  cancel(conversationId: string) { return NativeAIPlugin.cancel({ conversationId }) }
}

export class UnavailableLlamaProvider implements InferenceProvider {
  async status(): Promise<ProviderStatus> {
    return { id: 'llama', name: 'llama.cpp · GGUF', available: false, detail: 'The native llama.cpp Metal runtime is not bundled in this build. No GGUF model is falsely marked installed.', onDevice: true, requiresDownload: true }
  }
  async generate(_input: GenerateInput): Promise<string> { throw new Error((await this.status()).detail) }
  async cancel() {}
}

export const providers: Record<'foundation' | 'llama', InferenceProvider> = {
  foundation: new FoundationModelsProvider(),
  llama: new UnavailableLlamaProvider(),
}
