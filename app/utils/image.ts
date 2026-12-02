// Product pictures are kept small, as data URLs inside the item itself: that way they live in the
// Google Sheet with everything else (a cell holds up to 50,000 characters) and show on every device.

/** Longest side, in px. Big enough for a card on a retina screen. */
const SIDE = 480
/** Leave room under the sheet's 50,000-character cell limit */
const MAX_CHARS = 42_000

export const isImageValue = (s: unknown): s is string =>
  typeof s === 'string' && (/^data:image\/(webp|jpeg|png);base64,[a-z0-9+/=]+$/i.test(s) || /^https?:\/\//i.test(s))

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('เปิดรูปนี้ไม่ได้'))
    img.src = src
  })
}

/** Shrink a picture to a small WebP (JPEG where WebP isn't supported) that fits in a sheet cell. */
export async function shrinkImage(file: Blob): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await load(url)
    let side = SIDE
    let quality = 0.8
    for (let tries = 0; tries < 8; tries++) {
      const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
      const ctx = canvas.getContext('2d')!
      // Transparent product shots go on white, like a shop page
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      let out = canvas.toDataURL('image/webp', quality)
      if (!out.startsWith('data:image/webp')) out = canvas.toDataURL('image/jpeg', quality)
      if (out.length <= MAX_CHARS) return out
      if (quality > 0.55) quality -= 0.1
      else side = Math.round(side * 0.8)
    }
    throw new Error('รูปนี้ใหญ่เกินไป')
  }
  finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * The picture in a paste or a drop: an image file, or failing that a picture's address
 * (dragging a photo out of a web page gives only its URL).
 */
export async function imageFrom(data: DataTransfer | null): Promise<string | null> {
  if (!data) return null
  const file = [...data.files].find(f => f.type.startsWith('image/'))
    ?? [...data.items].find(i => i.kind === 'file' && i.type.startsWith('image/'))?.getAsFile()
  if (file) return shrinkImage(file)
  const html = data.getData('text/html')
  const src = html && /<img[^>]+src="(https?:[^"]+)"/i.exec(html)?.[1]
  const uri = src || data.getData('text/uri-list').split('\n').find(l => /^https?:\/\//i.test(l.trim()))?.trim()
  if (!uri) return null
  // Copy it in when the shop allows; otherwise keep the address.
  try {
    const res = await fetch(uri, { mode: 'cors' })
    const blob = await res.blob()
    if (blob.type.startsWith('image/')) return await shrinkImage(blob)
  }
  catch { /* not allowed to read it */ }
  return uri
}

/** True when a drag carries something that might be a picture (not one of our own cards) */
export const dragHasImage = (e: DragEvent) => {
  const types = e.dataTransfer?.types ?? []
  return types.includes('Files') || (types.includes('text/uri-list') && !types.includes('application/x-wish'))
}
