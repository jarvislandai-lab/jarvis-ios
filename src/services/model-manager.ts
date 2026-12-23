import type { DeviceCapabilities } from './types'

export type ModelRecommendation = {
  id: string
  name: string
  source: 'apple-system'
  compatible: boolean
  recommended: boolean
  downloadRequired: false
  sizeDescription: string
  memoryDescription: string
  storageDescription: string
  performanceDescription: string
  capabilities: string[]
  reason: string
}

export function recommendModels(device: DeviceCapabilities): ModelRecommendation[] {
  const readyOrSupported = device.foundationCompatible
  const modelName = device.foundationModelName || 'Apple Foundation Models · system-managed'
  return [{
    id: 'apple-foundation',
    name: modelName,
    source: 'apple-system',
    compatible: readyOrSupported,
    recommended: readyOrSupported,
    downloadRequired: false,
    sizeDescription: 'Apple does not expose the installed model file size to this app.',
    memoryDescription: 'Runs under iOS-managed memory limits; free runtime memory is not reported by this app.',
    storageDescription: 'System-managed model; no JARVIS model download or app storage reservation.',
    performanceDescription: 'System-managed on-device inference; no speed claim until measured on this device.',
    capabilities: ['On-device text generation', 'Streaming responses', 'Offline inference after Apple Intelligence assets are ready'],
    reason: readyOrSupported
      ? (device.foundationSystemAvailable ? 'Compatible on-device engine detected.' : device.foundationReason || 'Compatible hardware detected; Apple Intelligence is not ready yet.')
      : 'This device or OS does not report Apple Foundation Models compatibility.',
  }]
}
