import type { FotoProcesada } from './tipos'

const LADO_MAX = 1600
const CALIDAD_JPEG = 0.8

interface Decodificada {
  fuente: CanvasImageSource
  ancho: number
  alto: number
  liberar: () => void
}

async function decodificar(archivo: Blob): Promise<Decodificada> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(archivo, { imageOrientation: 'from-image' })
      return { fuente: bitmap, ancho: bitmap.width, alto: bitmap.height, liberar: () => bitmap.close() }
    } catch {
      // Navegador sin esa opción: usamos <img>.
    }
  }
  const url = URL.createObjectURL(archivo)
  const img = new Image()
  img.src = url
  try {
    await img.decode()
  } catch {
    URL.revokeObjectURL(url)
    throw new Error('No se pudo leer la foto. Prueba con otra.')
  }
  return { fuente: img, ancho: img.naturalWidth, alto: img.naturalHeight, liberar: () => URL.revokeObjectURL(url) }
}

function canvasABlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo preparar la foto.'))), 'image/jpeg', CALIDAD_JPEG)
  })
}

function blobADataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader()
    lector.onload = () => resolve(String(lector.result))
    lector.onerror = () => reject(new Error('No se pudo mostrar la foto.'))
    lector.readAsDataURL(blob)
  })
}

export async function sha256Hex(blob: Blob): Promise<string> {
  if (!crypto.subtle) throw new Error('Este navegador no puede calcular la huella de la foto. Abre la página con https.')
  const huella = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())
  return Array.from(new Uint8Array(huella), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Reduce a 1600 px, recodifica a JPEG 0,8 (lo que elimina el EXIF) y calcula la huella SHA-256 del resultado. */
export async function procesarFoto(archivo: File): Promise<FotoProcesada> {
  if (!archivo.type.startsWith('image/')) throw new Error('El archivo no es una imagen.')
  const origen = await decodificar(archivo)
  try {
    const escala = Math.min(1, LADO_MAX / Math.max(origen.ancho, origen.alto))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(origen.ancho * escala))
    canvas.height = Math.max(1, Math.round(origen.alto * escala))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Este navegador no puede preparar la foto.')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(origen.fuente, 0, 0, canvas.width, canvas.height)
    const blob = await canvasABlob(canvas)
    const [sha256, vistaPrevia] = await Promise.all([sha256Hex(blob), blobADataUrl(blob)])
    return { blob, sha256, vistaPrevia }
  } finally {
    origen.liberar()
  }
}
