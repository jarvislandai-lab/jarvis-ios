const MAX_IMAGE_BYTES = 8 * 1024 * 1024
export const MAX_DECK_IMAGE_CHARS = 2 * 1024 * 1024

/** Decode only user-selected/generated raster data. Never fetch arbitrary image URLs. */
export async function prepareSlideImage(source: Blob, signal: AbortSignal): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(source.type) || source.size > MAX_IMAGE_BYTES || !source.size) {
    throw new Error('Choose a PNG, JPEG or WebP image up to 8 MB.')
  }
  signal.throwIfAborted()
  const url = URL.createObjectURL(source)
  const image = new Image()
  try {
    image.src = url
    await image.decode()
    signal.throwIfAborted()
    if (!image.naturalWidth || image.naturalWidth * image.naturalHeight > 24_000_000) throw new Error('Use an image smaller than 24 megapixels.')
    const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    try {
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Image processing is unavailable on this device.')
      ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      let quality = .86, data = canvas.toDataURL('image/jpeg', quality)
      while (data.length > 400_000 && quality > .45) { quality -= .1; data = canvas.toDataURL('image/jpeg', quality) }
      signal.throwIfAborted()
      if (data.length > 500_000) throw new Error('This image is too detailed for a saved slide. Choose a smaller image.')
      return data
    } finally { canvas.width = 0; canvas.height = 0 }
  } finally { image.src = ''; URL.revokeObjectURL(url) }
}

export function assertSlideImageBudget(slides: { imageDataUri?: string }[]) {
  if (slides.reduce((total, slide) => total + (slide.imageDataUri?.length || 0), 0) > MAX_DECK_IMAGE_CHARS) {
    throw new Error('This presentation has reached its 2 MB embedded-image limit. Remove an image before adding another.')
  }
}
