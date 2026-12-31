// lib/fotoProducto.ts — fotos de productos de The Galley
// La foto se recorta en cuadro y se hace ligera EN EL NAVEGADOR (800×800, WebP) antes de subirla a Supabase Storage.
// Una foto de celular de 5 MB queda en ~80 KB: la app carga rápido aunque haya muchos productos.
import { supabase } from '@/lib/supabase'

export const BUCKET = 'productos'
export const LADO = 800                // px del cuadro final
export const LADO_CORREO = 240         // copia JPG chica para los correos (Outlook no muestra WebP)

export interface Recorte { sx: number; sy: number; lado: number }   // en pixeles de la imagen original

/** Abre el archivo como imagen (lanza un error claro si el navegador no lo puede leer, p. ej. HEIC en Chrome) */
export function abrirImagen(archivo: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    if (!archivo.type.startsWith('image/') && !/\.(heic|heif)$/i.test(archivo.name)) {
      reject(new Error('Ese archivo no es una imagen.')); return
    }
    const url = URL.createObjectURL(archivo)
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error(/\.(heic|heif)$/i.test(archivo.name)
        ? 'Esta computadora no puede abrir fotos HEIC del iPhone. Súbela desde el iPhone o guárdala como JPG.'
        : 'No se pudo abrir la foto. Prueba con otra (JPG o PNG).'))
    }
    img.src = url
  })
}

/** Recorta y achica. Regresa la foto lista para subir (WebP; si el navegador no sabe hacer WebP, JPG). */
export async function prepararFoto(img: HTMLImageElement, r: Recorte): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = LADO; canvas.height = LADO
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#ffffff'                  // PNG con transparencia → fondo blanco
  ctx.fillRect(0, 0, LADO, LADO)
  ctx.drawImage(img, r.sx, r.sy, r.lado, r.lado, 0, 0, LADO, LADO)
  const blob = (t: string, q: number) => new Promise<Blob | null>(res => canvas.toBlob(res, t, q))
  const webp = await blob('image/webp', 0.82)
  if (webp && webp.type === 'image/webp') return webp
  const jpg = await blob('image/jpeg', 0.85)
  if (!jpg) throw new Error('No se pudo preparar la foto.')
  return jpg
}

/** Copia chica en JPG para los correos: 240×240, ~15 KB. Se ve en Gmail, iPhone y Outlook. */
export async function prepararFotoCorreo(img: HTMLImageElement, r: Recorte): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = LADO_CORREO; canvas.height = LADO_CORREO
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, LADO_CORREO, LADO_CORREO)
  ctx.drawImage(img, r.sx, r.sy, r.lado, r.lado, 0, 0, LADO_CORREO, LADO_CORREO)
  const jpg = await new Promise<Blob | null>(res => canvas.toBlob(res, 'image/jpeg', 0.82))
  if (!jpg) throw new Error('No se pudo preparar la foto para el correo.')
  return jpg
}

/** Sube la copia JPG para correos y regresa su URL pública */
export async function subirFotoCorreo(productoId: string, foto: Blob): Promise<string> {
  const ruta = `${productoId}/${Date.now()}-correo.jpg`
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, foto, {
    contentType: 'image/jpeg', cacheControl: '31536000', upsert: false,
  })
  if (error) throw new Error(error.message)
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl
}

/** Sube la foto del producto y regresa su URL pública. Cada foto tiene nombre nuevo (así la app no muestra la vieja). */
export async function subirFoto(productoId: string, foto: Blob): Promise<string> {
  const ext = foto.type === 'image/webp' ? 'webp' : 'jpg'
  const ruta = `${productoId}/${Date.now()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(ruta, foto, {
    contentType: foto.type, cacheControl: '31536000', upsert: false,
  })
  if (error) {
    throw new Error(/row-level security|not authorized|unauthorized/i.test(error.message)
      ? 'Tu usuario no tiene permiso para subir fotos. Avisa a sistemas.'
      : /bucket not found/i.test(error.message)
        ? 'Falta crear la carpeta de fotos en la base de datos. Avisa a sistemas.'
        : 'No se pudo subir la foto: ' + error.message)
  }
  return supabase.storage.from(BUCKET).getPublicUrl(ruta).data.publicUrl
}

/** Borra una foto vieja (si falla no pasa nada: solo queda el archivo guardado) */
export async function borrarFoto(url: string | null | undefined) {
  if (!url) return
  const i = url.indexOf(`/${BUCKET}/`)
  if (i < 0) return
  const ruta = decodeURIComponent(url.slice(i + BUCKET.length + 2).split('?')[0])
  await supabase.storage.from(BUCKET).remove([ruta]).catch(() => {})
}

export const pesoTexto = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`