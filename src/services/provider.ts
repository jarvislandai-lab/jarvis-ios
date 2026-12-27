import { registerPlugin, Capacitor } from '@capacitor/core'
import type { CloudProviderId, DeviceCapabilities, GenerateInput, InferenceProvider, ProviderId, ProviderStatus } from './types'
import { GEMINI_IMAGE_MODEL_ID, requireGeminiImageModel } from './image-model.ts'
import { GeminiImageProviderError, mapNativeGeminiImageError } from './image-provider-errors.ts'
import type { LocalImageMode, ImageOptions } from './local-image-prompt.ts'

type NativeAI = {
  status(): Promise<{ available: boolean; detail: string; model: string; capabilities?: DeviceCapabilities }>
  initialize(): Promise<{ available: boolean; detail: string; model: string; capabilities?: DeviceCapabilities; probe?: string }>
  generate(options: { conversationId: string; system: string; prompt: string }): Promise<{ text: string }>
  cancel(options: { conversationId: string }): Promise<void>
  addListener(eventName: 'generation', listener: (event: { conversationId: string; text: string }) => void): Promise<{ remove(): Promise<void> }>
}
const NativeAIPlugin = registerPlugin<NativeAI>('LocalAI')
type NativeCloud = {
  hasKey(input: { owner: string; provider: CloudProviderId }): Promise<{ configured: boolean }>
  storeKey(input: { owner: string; provider: CloudProviderId; key: string }): Promise<{ configured: boolean }>
  deleteKey(input: { owner: string; provider: CloudProviderId }): Promise<{ configured: boolean }>
  listModels(input: { owner: string; provider: CloudProviderId }): Promise<{ models: { id: string; name: string }[] }>
  generate(input: { owner: string; provider: CloudProviderId; model: string; conversationId: string; system: string; prompt: string; images?: { mimeType: string; dataBase64: string }[] }): Promise<{ text: string }>
  cancel(input: { conversationId: string }): Promise<void>
  generateImage(input: { owner: string; provider: 'gemini'; conversationId: string; prompt: string; model: typeof GEMINI_IMAGE_MODEL_ID; images?: { mimeType: string; dataBase64: string }[] }): Promise<{ mimeType: string; dataBase64: string; text?: string; model: string }>
}
const NativeCloudPlugin = registerPlugin<NativeCloud>('CloudAI')
type NativeLocalImageResult = { durationMs: number; seed: number; mode: LocalImageMode; negativePrompt: string; steps: number; imageId: string; mimeType: 'image/png'; dataBase64: string; model: string; createdAt: string; width: number; height: number }
type NativeLocalImage = {
  status(): Promise<{ modelId: string; installed: boolean; availableStorageBytes: number; availableMemoryBytes: number; physicalMemoryBytes: number; downloadBytes: number; minimumIOS: string; license: string; licenseURL: string; offlineInference: boolean; imageToImage: boolean }>
  installModel(input: { acceptModelLicense: boolean }): Promise<{ installed: boolean; modelId: string; downloadedBytes: number }>
  deleteModel(): Promise<{ installed: boolean }>
  generate(input: { conversationId: string; prompt: string; mode: LocalImageMode;temporary?:boolean } & ImageOptions): Promise<NativeLocalImageResult>
  cancel(input: { conversationId: string }): Promise<{ cancelled: boolean }>
  addListener(event: 'localImageProgress', listener: (event: { conversationId?: string; percent: number; completedBytes?: number; totalBytes?: number; step?: number; steps?: number; stage: string }) => void): Promise<{ remove(): Promise<void> }>
}
const NativeLocalImagePlugin = registerPlugin<NativeLocalImage>('LocalImageGeneration')

export async function localImageModelStatus() {
  if (!Capacitor.isNativePlatform()) throw new Error('Local image generation requires the native iPhone app.')
  return NativeLocalImagePlugin.status()
}

export async function installLocalImageModel(onProgress?: (percent: number) => void, signal?: AbortSignal) {
  if (!Capacitor.isNativePlatform()) throw new Error('The local model can only be installed in the native iPhone app.')
  if (signal?.aborted) throw new DOMException('Model download cancelled', 'AbortError')
  const listener = await NativeLocalImagePlugin.addListener('localImageProgress', event => {
    if (event.stage === 'download') onProgress?.(event.percent)
  })
  const abort = () => { void NativeLocalImagePlugin.cancel({ conversationId: 'model-install' }).catch(()=>console.warn('Image cancellation was not confirmed.')) }
  signal?.addEventListener('abort', abort, { once: true })
  try { return await NativeLocalImagePlugin.installModel({ acceptModelLicense: true }) }
  finally { signal?.removeEventListener('abort', abort); await listener.remove() }
}

export async function deleteLocalImageModel() {
  if (!Capacitor.isNativePlatform()) throw new Error('The local model can only be removed in the native iPhone app.')
  return NativeLocalImagePlugin.deleteModel()
}

export async function generateLocalImage(input: ImageOptions & { temporary?:boolean; conversationId: string; prompt: string; mode?: LocalImageMode; signal?: AbortSignal; onProgress?: (percent: number) => void }) {
  if (!Capacitor.isNativePlatform()) throw new Error('Local image generation requires the native iPhone app.')
  const model = await NativeLocalImagePlugin.status()
  if (!model.installed) throw new Error('Install the local Stable Diffusion model in Settings before generating an image.')
  if (input.signal?.aborted) throw new DOMException('Generation cancelled', 'AbortError')
  const listener = await NativeLocalImagePlugin.addListener('localImageProgress', event => {
    if (event.conversationId === input.conversationId && event.stage === 'inference') input.onProgress?.(event.percent)
  })
  const abort = () => { void NativeLocalImagePlugin.cancel({ conversationId: input.conversationId }).catch(()=>console.warn('Image cancellation was not confirmed.')) }
  input.signal?.addEventListener('abort', abort, { once: true })
  try {
    if (input.signal?.aborted) throw new DOMException('Generation cancelled', 'AbortError')
    return await NativeLocalImagePlugin.generate({
      conversationId: input.conversationId, prompt: input.prompt, mode: input.mode || 'balanced',
      seed: input.seed, negativePrompt: input.negativePrompt, temporary: input.temporary,
    })
  }
  finally { input.signal?.removeEventListener('abort', abort); await listener.remove() }
}

export async function cancelLocalImage(conversationId: string) {
  if (Capacitor.isNativePlatform()) await NativeLocalImagePlugin.cancel({ conversationId })
}
type NativeOllama = {
  configure(input: { endpoint: string }): Promise<{ endpoint: string }>
  listModels(): Promise<{ models: { id: string; name: string; sizeBytes?: number }[] }>
  generate(input: { model: string; conversationId: string; system: string; prompt: string }): Promise<{ text: string }>
  cancel(input: { conversationId: string }): Promise<void>
}
const NativeOllamaPlugin = registerPlugin<NativeOllama>('OllamaAI')


export class FoundationModelsProvider implements InferenceProvider {
  private lastCapabilities?: DeviceCapabilities
  private initialization?: Promise<ProviderStatus>

  async status(): Promise<ProviderStatus> {
    if (!Capacitor.isNativePlatform()) return { id: 'foundation', name: 'Apple Foundation Models', available: false, detail: 'Native device capability checks and Foundation Models inference require the iOS app; this browser preview has no local inference engine.', onDevice: true, requiresDownload: false, capabilities: { nativeApp: false, foundationCompatible: false, foundationSystemAvailable: false, foundationReady: false, downloadedModels: [] } }
    try {
      const result = await NativeAIPlugin.status()
      this.lastCapabilities = result.capabilities
      return { id: 'foundation', name: result.model || 'Apple Foundation Models', available: result.available, detail: result.detail, onDevice: true, requiresDownload: false, capabilities: result.capabilities }
    } catch (error) {
      return { id: 'foundation', name: 'Apple Foundation Models', available: false, detail: `Native provider status failed: ${String(error)}`, onDevice: true, requiresDownload: false }
    }
  }

  async initialize(): Promise<ProviderStatus> {
    if (!Capacitor.isNativePlatform()) return this.status()
    if (!this.initialization) this.initialization = (async () => {
      try {
        const result = await NativeAIPlugin.initialize()
        this.lastCapabilities = result.capabilities
        return { id: 'foundation', name: result.model || 'Apple Foundation Models', available: result.available, detail: result.detail, onDevice: true, requiresDownload: false, capabilities: result.capabilities }
      } catch (error) {
        const status = await this.status()
        return { ...status, available: false, detail: String(error), initializing: false, capabilities: status.capabilities || this.lastCapabilities }
      }
    })()
    try { return await this.initialization } finally { this.initialization = undefined }
  }

  async generate(input: GenerateInput): Promise<string> {
    if (!Capacitor.isNativePlatform()) throw new Error('Local inference requires the native iOS application. No network model fallback is configured.')
    const status = await this.status()
    if (!status.available) throw new Error(status.detail)
    let latest = ''
    const listener = await NativeAIPlugin.addListener('generation', event => {
      if (event.conversationId === input.conversationId) { latest = event.text; input.onText?.(latest) }
    })
    const abort = () => { void this.cancel(input.conversationId).catch(()=>console.warn('Native cancellation was not confirmed.')) }
    input.signal?.addEventListener('abort', abort, { once: true })
    try {
      if(input.signal?.aborted)throw new DOMException('Cancelled','AbortError')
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

export class CloudInferenceProvider implements InferenceProvider {
  readonly id: CloudProviderId
  readonly name: string
  readonly owner:string
  constructor(id: CloudProviderId, name: string, owner='') { this.owner=owner; this.id = id; this.name = name }
  async hasKey() {
    if (!Capacitor.isNativePlatform()) return false
    return (await NativeCloudPlugin.hasKey({ owner:this.owner, provider: this.id })).configured
  }
  async storeKey(key: string) {
    if (!Capacitor.isNativePlatform()) throw new Error('Cloud API keys can only be stored in the native iOS Keychain.')
    await NativeCloudPlugin.storeKey({ owner:this.owner, provider: this.id, key })
  }
  async deleteKey() {
    if (!Capacitor.isNativePlatform()) throw new Error('Cloud API keys can only be removed from the native iOS Keychain.')
    await NativeCloudPlugin.deleteKey({ owner:this.owner, provider: this.id })
  }
  async listModels(): Promise<{ id: string; name: string; sizeBytes?: number }[]> {
    if (!Capacitor.isNativePlatform()) throw new Error('Model discovery requires the native iOS app and a saved provider key.')
    return (await NativeCloudPlugin.listModels({ owner:this.owner, provider: this.id })).models
  }
  async status(): Promise<ProviderStatus> {
    const native = Capacitor.isNativePlatform()
    let configured = false
    try { configured = native && await this.hasKey() } catch { configured = false }
    return { id: this.id, name: this.name, available: configured, detail: !native ? 'Cloud provider setup requires the native iOS app.' : configured ? 'API key is stored in iOS Keychain. Run a provider test to confirm access.' : 'Add your API key to use this online provider.', onDevice: false, requiresDownload: false }
  }
  async generate(input: GenerateInput): Promise<string> {
    if (!Capacitor.isNativePlatform()) throw new Error('Online provider requests require the native iOS app.')
    if (!await this.hasKey()) throw new Error(`Add a ${this.name} API key in Settings first.`)
    if (!input.model) throw new Error(`Select a ${this.name} model in Settings first.`)
    if (input.images?.length && !['openai', 'gemini', 'claude'].includes(this.id)) throw new Error(`${this.name} image input is not wired in this app. Choose a vision-capable OpenAI, Gemini, or Claude model.`)
    if (input.signal?.aborted) throw new DOMException('Generation cancelled', 'AbortError')
    const abort = () => { void this.cancel(input.conversationId).catch(()=>console.warn('Native cancellation was not confirmed.')) }
    input.signal?.addEventListener('abort', abort, { once: true })
    try {
      const result = await NativeCloudPlugin.generate({ owner:this.owner, provider: this.id, model: input.model, conversationId: input.conversationId, system: input.system, prompt: input.prompt, images: input.images })
      input.onText?.(result.text)
      return result.text
    } finally { input.signal?.removeEventListener('abort', abort) }
  }
  async generateImage(input: { conversationId: string; prompt: string; model: string; images?: { mimeType: string; dataBase64: string }[]; signal?: AbortSignal }) {
    if (this.id !== 'gemini') throw new Error('Image generation is currently implemented only for a configured Google Gemini account.')
    requireGeminiImageModel(input.model)
    if (!Capacitor.isNativePlatform()) throw new Error('Gemini image generation requires the native iOS app and its Keychain protected Gemini key.')
    if (!await this.hasKey()) throw new GeminiImageProviderError({ code: 'INVALID_API_KEY', modelId: input.model, message: 'Google rejected or could not find the saved Gemini API key. Update it in JARVIS Settings.' })
    if (input.signal?.aborted) throw new GeminiImageProviderError({ code: 'REQUEST_CANCELLED', modelId: input.model, message: 'Image generation was cancelled. No image was returned.' })
    const abort = () => { void this.cancel(input.conversationId).catch(()=>console.warn('Native cancellation was not confirmed.')) }
    input.signal?.addEventListener('abort', abort, { once: true })
    try {
      return await NativeCloudPlugin.generateImage({ provider: 'gemini', conversationId: input.conversationId, prompt: input.prompt, model: input.model, images: input.images, owner:this.owner })
    } catch (cause) {
      throw mapNativeGeminiImageError(cause, input.model)
    } finally { input.signal?.removeEventListener('abort', abort) }
  }
  async cancel(conversationId: string) { if (Capacitor.isNativePlatform()) await NativeCloudPlugin.cancel({ conversationId }) }
}

export class OllamaServerProvider implements InferenceProvider {
  private endpoint=''
  readonly id = 'ollama' as const
  readonly name = 'Ollama · Local Server'
  private models: { id: string; name: string; sizeBytes?: number }[] = []
  async configure(endpoint: string) {
    if (!Capacitor.isNativePlatform()) throw new Error('Ollama connection requires the native iOS app.')
    const result = await NativeOllamaPlugin.configure({ endpoint })
    this.endpoint = result.endpoint
  }
  async listModels(): Promise<{ id: string; name: string; sizeBytes?: number }[]> {
    if (!Capacitor.isNativePlatform()) throw new Error('Connect from the native iOS app to discover models.')
    if (!this.endpoint) throw new Error('Enter and test an Ollama server URL first.')
    this.models = (await NativeOllamaPlugin.listModels()).models
    return this.models
  }
  async status(): Promise<ProviderStatus> {
    return { id: this.id, name: this.name, available: !!this.endpoint, detail: this.endpoint ? 'Ollama server configured. Model inference runs on that server, not on this iPhone.' : 'Enter a reachable Ollama server address. Inference runs on that server, not on this iPhone.', onDevice: false, requiresDownload: false }
  }
  async generate(input: GenerateInput) {
    if (!Capacitor.isNativePlatform()) throw new Error('Ollama server requests require the native iOS app.')
    if (!this.endpoint) throw new Error('Configure a reachable Ollama server in Settings first.')
    if (!input.model) throw new Error('Choose a model installed on the Ollama server first.')
    const abort = () => { void this.cancel(input.conversationId).catch(()=>console.warn('Native cancellation was not confirmed.')) }
    input.signal?.addEventListener('abort', abort, { once: true })
    try {
      if(input.signal?.aborted)throw new DOMException('Cancelled','AbortError')
      const result = await NativeOllamaPlugin.generate({ model: input.model, conversationId: input.conversationId, system: input.system, prompt: input.prompt })
      input.onText?.(result.text)
      return result.text
    } finally { input.signal?.removeEventListener('abort', abort) }
  }
  async cancel(conversationId: string) { if (Capacitor.isNativePlatform()) await NativeOllamaPlugin.cancel({ conversationId }) }
}

export function providersFor(owner:string):Record<ProviderId,InferenceProvider>{return {
  foundation: new FoundationModelsProvider(),
  llama: new UnavailableLlamaProvider(),
  ollama: new OllamaServerProvider(),
  openai: new CloudInferenceProvider('openai', 'OpenAI', owner),
  gemini: new CloudInferenceProvider('gemini', 'Google Gemini', owner),
  claude: new CloudInferenceProvider('claude', 'Claude · Anthropic', owner),
  deepseek: new CloudInferenceProvider('deepseek', 'DeepSeek', owner),
  grok: new CloudInferenceProvider('grok', 'Grok · xAI', owner),
}}
export const providers=providersFor('')

export type GeminiImageRequest = { conversationId: string; prompt: string; model: string; images?: { mimeType: string; dataBase64: string }[]; signal?: AbortSignal }
export async function generateGeminiImage(input: GeminiImageRequest, providers:Record<ProviderId,InferenceProvider>) {
  const provider = providers.gemini
  if (!(provider instanceof CloudInferenceProvider)) throw new Error('Gemini image generation is unavailable.')
  return provider.generateImage(input)
}

export { GEMINI_IMAGE_MODEL_ID }
