/** Measures and clears CacheStorage entries without touching chat or account data. */
export async function cacheSizeBytes(): Promise<number> {
  if (typeof caches === 'undefined') return 0
  let total = 0
  for (const name of await caches.keys()) {
    const cache = await caches.open(name)
    for (const request of await cache.keys()) {
      {
        const response = await cache.match(request)
        if (!response) continue
        const reader=response.body?.getReader()
        if(!reader)continue
        for(;;){
          const chunk=await reader.read()
          if(chunk.done)break
          total+=chunk.value.byteLength
        }
      }
    }
  }
  return total
}

export async function clearCacheStorage(): Promise<number> {
  if (typeof caches === 'undefined') return 0
  const names = await caches.keys()
  const results = await Promise.all(names.map(name => caches.delete(name)))
  if (results.some(deleted => !deleted)) throw new Error('Some cached files could not be removed.')
  return names.length
}
