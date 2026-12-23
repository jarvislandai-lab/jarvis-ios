export function normalizeCompanionAddress(value: string): string {
  let url: URL
  try { url = new URL(value.trim()) } catch { throw new Error('Enter the exact JARVIS phone-control address shown on the Windows PC.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('Use only the companion origin, such as http://192.168.1.20:8765/.')
  }
  const host = url.hostname.toLowerCase()
  const localIPv4 = /^(10\.(?:\d{1,3}\.){2}\d{1,3}|192\.168\.(?:\d{1,3}\.)\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.(?:\d{1,3}\.)\d{1,3})$/.test(host)
  if (!localIPv4 && host !== 'localhost' && host !== '127.0.0.1' && !host.endsWith('.local')) {
    throw new Error('Phone Control accepts a local-network PC address only.')
  }
  return url.origin + '/'
}
