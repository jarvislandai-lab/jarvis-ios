import { authClient } from './auth'

export type ImageQuota = { limit: number; used: number; remaining: number }
export type ImageReservation = { allowed: boolean; reservationId?: string; quota: ImageQuota }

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
  const client = await authenticatedClient()
  const { data, error } = await client.auth.getUser()
  if (error || !data.user) throw new Error('Sign in to generate images.')
  return data.user.id
}

export async function getImageQuota(): Promise<ImageQuota> {
  const client = await authenticatedClient()
  const { data, error } = await client.rpc('jarvis_image_quota_status')
  if (error) throw new Error('Image quota service is unavailable. Apply the Supabase quota migration before generating images.')
  return quotaPayload(data)
}

export async function reserveImageGeneration(): Promise<ImageReservation> {
  const client = await authenticatedClient()
  const reservationId = crypto.randomUUID()
  const { data, error } = await client.rpc('jarvis_reserve_image_generation', { p_reservation_id: reservationId })
  if (error) throw new Error('Secure image quota could not be checked. Apply the Supabase quota migration before generating images.')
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
