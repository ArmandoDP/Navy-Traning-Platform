'use client'
// Ajustar la foto antes de guardarla: se mueve arrastrando, se acerca con la barra (o la rueda del mouse)
// y al lado se ve cómo queda la tarjeta en la app y cuánto pesa ya lista.
import { useEffect, useMemo, useRef, useState } from 'react'
import { Minus, Plus, Check, X, Crop } from 'lucide-react'
import { abrirImagen, prepararFoto, prepararFotoCorreo, pesoTexto, Recorte } from '@/lib/fotoProducto'

const CAJA = 320, MARGEN = 30, MARCO = CAJA - MARGEN * 2      // el cuadro que se guarda mide MARCO px en pantalla
const PREV_W = 150, PREV_H = 130                               // tarjeta de la app (misma proporción que en el celular)

interface Props {
  archivo: File
  nombre: string
  descripcion?: string
  precio?: number | null
  onCancelar: () => void
  onListo: (foto: Blob, vistaPrevia: string, fotoCorreo: Blob | null) => void
}

export default function ModalRecorteFoto({ archivo, nombre, descripcion, precio, onCancelar, onListo }: Props) {
  const [img, setImg] = useState<HTMLImageElement | null>(null)
  const [error, setError] = useState('')
  const [zoom, setZoom] = useState(1)
  const [off, setOff] = useState({ x: 0, y: 0 })
  const [peso, setPeso] = useState<number | null>(null)
  const [guardando, setGuardando] = useState(false)
  const arrastre = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null)

  useEffect(() => {
    abrirImagen(archivo).then(setImg).catch(e => setError(e.message))
  }, [archivo])

  // Geometría: la foto siempre cubre el cuadro completo
  const g = useMemo(() => {
    if (!img) return null
    const base = MARCO / Math.min(img.naturalWidth, img.naturalHeight)
    const escala = base * zoom
    const W = img.naturalWidth * escala, H = img.naturalHeight * escala
    const maxX = (W - MARCO) / 2, maxY = (H - MARCO) / 2
    const x = Math.max(-maxX, Math.min(maxX, off.x)), y = Math.max(-maxY, Math.min(maxY, off.y))
    const L = MARGEN + (MARCO - W) / 2 + x, T = MARGEN + (MARCO - H) / 2 + y
    const recorte: Recorte = { sx: (MARGEN - L) / escala, sy: (MARGEN - T) / escala, lado: MARCO / escala }
    return { W, H, L, T, maxX, maxY, recorte }
  }, [img, zoom, off])

  // Cuánto va a pesar ya lista (se calcula un momento después de dejar de mover)
  useEffect(() => {
    if (!img || !g) return
    const t = setTimeout(() => { prepararFoto(img, g.recorte).then(b => setPeso(b.size)).catch(() => {}) }, 250)
    return () => clearTimeout(t)
  }, [img, g?.recorte.sx, g?.recorte.sy, g?.recorte.lado])

  const mover = (e: React.PointerEvent) => {
    if (!arrastre.current || !g) return
    const nx = arrastre.current.ox + e.clientX - arrastre.current.x
    const ny = arrastre.current.oy + e.clientY - arrastre.current.y
    setOff({ x: Math.max(-g.maxX, Math.min(g.maxX, nx)), y: Math.max(-g.maxY, Math.min(g.maxY, ny)) })
  }

  const usar = async () => {
    if (!img || !g) return
    setGuardando(true)
    try {
      const foto = await prepararFoto(img, g.recorte)
      const correo = await prepararFotoCorreo(img, g.recorte).catch(() => null)   // copia JPG para los correos
      onListo(foto, URL.createObjectURL(foto), correo)
    } catch (e: any) {
      setError(e.message); setGuardando(false)
    }
  }

  const k = PREV_W / MARCO
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div onClick={onCancelar} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-[620px] z-10 overflow-hidden"
        style={{ animation: 'recorteEntra .35s cubic-bezier(.34,1.56,.64,1)' }}>
        <style>{`@keyframes recorteEntra{0%{transform:scale(.92);opacity:0}100%{transform:scale(1);opacity:1}}`}</style>

        {/* Encabezado igual que ModalConfirmacion */}
        <div className="flex items-start justify-between gap-3 px-6 py-5 border-b border-gray-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gray-100 text-gray-700 flex items-center justify-center flex-shrink-0">
              <Crop size={18} />
            </div>
            <div>
              <h3 className="text-base font-black text-gray-900">Ajusta la foto</h3>
              <p className="text-xs text-gray-400 mt-0.5">Arrastra para mover · usa la barra para acercar</p>
            </div>
          </div>
          <button onClick={onCancelar} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400"><X size={16} /></button>
        </div>

        {error ? (
          <div className="px-6 py-10 text-center">
            <p className="text-sm font-bold text-red-600">{error}</p>
            <button onClick={onCancelar} className="mt-4 px-4 py-2 rounded-xl text-sm font-bold border border-gray-200 text-gray-600 hover:bg-gray-50">Elegir otra</button>
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row gap-6 px-6 py-5">
            {/* Recorte */}
            <div>
              <div
                className="relative rounded-2xl bg-gray-900 overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing"
                style={{ width: CAJA, height: CAJA }}
                onPointerDown={e => { e.currentTarget.setPointerCapture?.(e.pointerId); arrastre.current = { x: e.clientX, y: e.clientY, ox: g ? Math.max(-g.maxX, Math.min(g.maxX, off.x)) : 0, oy: g ? Math.max(-g.maxY, Math.min(g.maxY, off.y)) : 0 } }}
                onPointerMove={mover}
                onPointerUp={() => { arrastre.current = null }}
                onPointerCancel={() => { arrastre.current = null }}
                onWheel={e => setZoom(z => Math.max(1, Math.min(3, z - e.deltaY * 0.0015)))}
              >
                {img && g ? (
                  <img src={img.src} alt="" draggable={false} className="absolute max-w-none pointer-events-none"
                    style={{ width: g.W, height: g.H, left: g.L, top: g.T }} />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-400">Abriendo foto…</div>
                )}
                {/* oscurece lo que se recorta y marca el cuadro */}
                <div className="absolute inset-0 pointer-events-none" style={{ boxShadow: `inset 0 0 0 ${MARGEN}px rgba(0,0,0,.55)` }} />
                <div className="absolute pointer-events-none border-2 border-white rounded-xl" style={{ inset: MARGEN }} />
                <div className="absolute pointer-events-none" style={{ inset: MARGEN,
                  backgroundImage: 'linear-gradient(#ffffff33,#ffffff33),linear-gradient(#ffffff33,#ffffff33),linear-gradient(#ffffff33,#ffffff33),linear-gradient(#ffffff33,#ffffff33)',
                  backgroundSize: '1px 100%,1px 100%,100% 1px,100% 1px', backgroundRepeat: 'no-repeat',
                  backgroundPosition: '33.3% 0,66.6% 0,0 33.3%,0 66.6%' }} />
              </div>
              <div className="flex items-center gap-3 mt-3" style={{ width: CAJA }}>
                <button onClick={() => setZoom(z => Math.max(1, z - 0.2))} className="p-1 text-gray-500 hover:text-gray-900"><Minus size={14} /></button>
                <input type="range" min={1} max={3} step={0.01} value={zoom} onChange={e => setZoom(Number(e.target.value))}
                  className="flex-1 accent-[#171B24]" />
                <button onClick={() => setZoom(z => Math.min(3, z + 0.2))} className="p-1 text-gray-500 hover:text-gray-900"><Plus size={14} /></button>
              </div>
            </div>

            {/* Así se ve en la app */}
            <div className="flex-1">
              <p className="text-[10.5px] font-black uppercase tracking-wider text-gray-500 mb-2">Así se ve en la app</p>
              <div className="bg-gray-50 rounded-2xl p-3 inline-block">
                <div className="bg-white rounded-2xl overflow-hidden border border-gray-100" style={{ width: PREV_W }}>
                  <div className="relative overflow-hidden bg-gray-100" style={{ height: PREV_H }}>
                    {img && g && (
                      <img src={img.src} alt="" className="absolute max-w-none"
                        style={{ width: g.W * k, height: g.H * k, left: (g.L - MARGEN) * k, top: (g.T - MARGEN) * k - (PREV_W - PREV_H) / 2 }} />
                    )}
                  </div>
                  <div className="px-2.5 py-2">
                    <p className="text-xs font-black text-gray-900 truncate">{nombre || 'Producto'}</p>
                    {descripcion && <p className="text-[10px] text-gray-400 truncate">{descripcion}</p>}
                    <div className="flex items-center justify-between mt-1.5">
                      <span className="text-[13px] font-black text-gray-900">{precio ? `$${Number(precio).toLocaleString('es-MX')}` : '$—'}</span>
                      <span className="w-6 h-6 rounded-full bg-[#171B24] text-white flex items-center justify-center"><Plus size={12} /></span>
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-xs font-bold text-emerald-700">
                <Check size={13} />
                {peso == null ? 'Preparando…' : `${pesoTexto(archivo.size)} → ${pesoTexto(peso)}`}
              </div>
              <p className="text-[11px] text-gray-400 mt-2 leading-snug">Se guarda en cuadro de 800 × 800 px. Es la misma foto para todas las sucursales.</p>
            </div>
          </div>
        )}

        <div className="px-6 py-4 border-t border-gray-100 flex gap-2">
          <button onClick={onCancelar}
            className="flex-1 py-3 rounded-xl text-sm font-bold text-gray-600 border border-gray-200 hover:bg-gray-50 transition">Cancelar</button>
          <button onClick={usar} disabled={!img || !!error || guardando}
            className="flex-1 py-3 rounded-xl text-sm font-black text-white transition disabled:opacity-40" style={{ backgroundColor: '#171B24' }}>
            {guardando ? 'Preparando…' : 'Usar esta foto'}
          </button>
        </div>
      </div>
    </div>
  )
}