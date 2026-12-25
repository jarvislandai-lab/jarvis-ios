import { authClient } from './auth'

export type ImageQuota = { limit: number; used: number; remaining: number }
export type ImageReservation = { allowed: boolean; reservationId?: string; quota: ImageQuota }

export function quotaRpcErrorMessage(code?: string) {
  if (code === 'PGRST202' || code === '42883') return 'The deployed Supabase project is missing the JARVIS image-quota RPCs. Apply supabase/migrations/202612250001_image_generation_quota.sql and refresh the API schema cache.'
  if (code === '42501' || code === 'PGRST301') return 'Supabase rejected the authenticated image-quota request. Sign in again and confirm the quota RPC execute grants are deployed.'
  return 'Supabase could not verify image-generation credits. No image was requested. Check the deployed quota migration, authentication, and Supabase availability.'
}

function quotaPayload(value: unknown): ImageQuota {
  const data = value as Partial<ImageQuota> | null
  if (!data || !Number.isInteger(data.limit) || !Number.isInteger(data.used) || !Number.isInteger(data.remaining)) {
    throw new Error('Supabase returned an invalid image quota response.')
  }
  return { limit: data.limit!, used: data.used!, remaining: data.remaining! }
}

async function authenticatedClient() {
  if (!authClient) throw new Error('Image generation requires the configured Supabase account service.')
  const { data, error } = await authClient.auth.getUser()
  if (error || !data.user) throw new Error('Sign in to check your image generation credits.')
  return authClient
}

export async function currentImageUserId() {
  if(!authClient)throw new Error('Account service unavailable.')
  const { data, error } = await authClient.auth.getUser()
  if (error || !data.user) throw new Error('Sign in to generate images.')
  return data.user.id
}

export async function getImageQuota(): Promise<ImageQuota> {
  const client = await authenticatedClient()
  const { data, error } = await client.rpc('jarvis_image_quota_status')
  if (error) throw new Error(quotaRpcErrorMessage(error.code))
  return quotaPayload(data)
}

export async function reserveImageGeneration(): Promise<ImageReservation> {
  const client = await authenticatedClient()
  const reservationId = crypto.randomUUID()
  const { data, error } = await client.rpc('jarvis_reserve_image_generation', { p_reservation_id: reservationId })
  if (error) throw new Error(quotaRpcErrorMessage(error.code))
  const result = data as { allowed?: boolean; reservation_id?: string } & Partial<ImageQuota>
  const quota = quotaPayload(result)
  if (result.allowed !== true) return { allowed: false, quota }
  if (result.reservation_id !== reservationId) throw new Error('Supabase did not confirm the image quota reservation.')
  return { allowed: true, reservationId, quota }
}

export async function completeImageGeneration(reservationId: string): Promise<ImageQuota> {
  const client = await authenticatedClient()
  const { data, error } = await client.rpc('jarvis_complete_image_generation', { p_reservation_id: reservationId })
  if (error) throw new Error('The generated image is ready, but Supabase could not confirm its quota credit. Keep this image and check account usage before trying again.')
  return quotaPayload(data)
}

export async function releaseImageGeneration(reservationId: string): Promise<void> {
  const client = await authenticatedClient()
  const { error } = await client.rpc('jarvis_release_image_generation', { p_reservation_id: reservationId })
  if (error) throw new Error('The failed image request reservation could not be released. It will expire automatically after 30 minutes.')
}
