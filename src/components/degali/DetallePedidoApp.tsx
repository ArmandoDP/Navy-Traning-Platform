'use client'
// Detalle de un pedido de la app (se abre al tocar la tarjeta en "Pedidos de la app").
// Mismo panel flotante que el editor de productos: el cliente, los tiempos y cada producto con su receta
// en medidas de cocina para ir palomeando mientras se prepara.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { X, MessageCircle, Check, CupSoda, UtensilsCrossed, Coffee, Cookie, FlaskConical, Shirt, ShoppingBag, RefreshCw } from 'lucide-react'
import type { PedidoApp } from './PedidosApp'

type Estado = 'Nuevo' | 'Preparando' | 'Listo' | 'Entregado'

const SIGUIENTE: Record<string, { estado: Estado; boton: string } | undefined> = {
  Nuevo:      { estado: 'Preparando', boton: 'Empezar a preparar' },
  Preparando: { estado: 'Listo',      boton: 'Listo para recoger · avisar al cliente' },
  Listo:      { estado: 'Entregado',  boton: 'Entregado' },
}

const ESTILO_ESTADO: Record<string, string> = {
  Nuevo:      'bg-red-950 text-red-300',
  Preparando: 'bg-amber-950 text-amber-300',
  Listo:      'bg-emerald-950 text-emerald-300',
}

interface Ingrediente { producto_id: string; cantidad: number; unidad: string; cantidad_medida?: number | null; unidad_medida?: string | null; es_opcional?: boolean; insumos?: { nombre: string } | null }

interface Props {
  pedido: PedidoApp
  ahora: number
  moviendo: boolean
  onMover: (p: PedidoApp, siguiente: Estado) => void
  onClose: () => void
}

function IconoCategoria({ categoria, size = 22 }: { categoria?: string; size?: number }) {
  const c = (categoria || '').toLowerCase()
  const Icono = c.includes('smoothie') ? CupSoda : c.includes('alimento') ? UtensilsCrossed : c.includes('bebida') ? Coffee
    : c.includes('snack') ? Cookie : c.includes('suplement') ? FlaskConical : c.includes('merch') ? Shirt : ShoppingBag
  return <Icono size={size} />
}

const numero = (n: number) => Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })
const hora = (iso?: string | null) => iso ? new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' }) : '—'
const iniciales = (nombre?: string) =>
  (nombre || 'Cliente').split(' ').filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('')

// WhatsApp: números de 10 dígitos se toman como de México
function linkWhatsApp(tel: string | undefined, nombre: string, folio: number) {
  const d = (tel || '').replace(/\D/g, '')
  if (d.length < 10) return null
  const num = d.length === 10 ? `52${d}` : d
  const texto = `Hola ${nombre.split(' ')[0]}, te escribimos de The Galley por tu pedido #${folio}.`
  return `https://wa.me/${num}?text=${encodeURIComponent(texto)}`
}

export default function DetallePedidoApp({ pedido: p, ahora, moviendo, onMover, onClose }: Props) {
  const [recetas, setRecetas] = useState<Record<string, Ingrediente[]>>({})
  const [cargando, setCargando] = useState(true)
  const [palomeados, setPalomeados] = useState<Set<string>>(new Set())

  // Recetas de los productos del pedido
  useEffect(() => {
    const ids = [...new Set(p.venta_items.map(i => i.producto_id).filter(Boolean))] as string[]
    setPalomeados(new Set())
    if (!ids.length) { setCargando(false); return }
    setCargando(true)
    supabase.from('receta_ingredientes')
      .select('producto_id, cantidad, unidad, cantidad_medida, unidad_medida, es_opcional, insumos(nombre)')
      .in('producto_id', ids)
      .then(({ data }) => {
        const m: Record<string, Ingrediente[]> = {}
        ;(data || []).forEach((r: any) => { (m[r.producto_id] ||= []).push(r) })
        Object.values(m).forEach(l => l.sort((a, b) => Number(!!a.es_opcional) - Number(!!b.es_opcional)))
        setRecetas(m)
        setCargando(false)
      })
  }, [p.id])

  // Cerrar con Esc
  useEffect(() => {
    const f = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [onClose])

  const palomear = (clave: string) => setPalomeados(prev => {
    const n = new Set(prev)
    n.has(clave) ? n.delete(clave) : n.add(clave)
    return n
  })

  const sig = SIGUIENTE[p.estado_preparacion]
  const nombre = p.clientes?.nombre_completo || 'Cliente'
  const wa = linkWhatsApp(p.clientes?.telefono, nombre, p.folio)
  const finEspera = p.listo_at ? new Date(p.listo_at).getTime() : ahora
  const espera = Math.max(0, Math.floor((finEspera - new Date(p.pagado_at).getTime()) / 60000))
  const desde = p.clientes?.created_at
    ? new Date(p.clientes.created_at).toLocaleDateString('es-MX', { month: 'short', year: 'numeric' }).replace('.', '')
    : null

  return (
    <>
      <style>{`
        @keyframes detalleEntra { 0% { transform: translateX(48px); opacity: 0 } 60% { transform: translateX(-6px); opacity: 1 } 100% { transform: translateX(0) } }
        @keyframes detalleFondo { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" style={{ animation: 'detalleFondo .2s ease-out' }} />

      <div className="fixed z-50 top-3 right-3 bottom-3 w-[560px] max-w-[calc(100vw-24px)] bg-white rounded-[28px] shadow-2xl overflow-hidden flex flex-col"
        style={{ animation: 'detalleEntra .45s cubic-bezier(.22,1,.36,1)' }}>

        {/* ── Encabezado oscuro ── */}
        <div className="px-6 pt-6 pb-5 text-white" style={{ backgroundColor: '#171B24' }}>
          <div className="flex items-start gap-4">
            <div>
              <p className="text-[10px] font-black tracking-[.15em] text-gray-400">PEDIDO DE LA APP</p>
              <p className="text-[44px] font-black leading-none tracking-tight mt-1">#{p.folio}</p>
            </div>
            <div className="flex flex-wrap gap-1.5 mt-6">
              <span className={`text-[10.5px] font-black px-2 py-0.5 rounded-md ${ESTILO_ESTADO[p.estado_preparacion] || 'bg-white/10 text-gray-300'}`}>
                {p.estado_preparacion === 'Listo' ? 'Listo para recoger' : p.estado_preparacion}
              </span>
              <span className="text-[10.5px] font-black px-2 py-0.5 rounded-md bg-white text-gray-900">
                ${Number(p.total).toLocaleString('es-MX')} · pagado
              </span>
            </div>
            <button onClick={onClose} className="ml-auto p-1.5 -mr-1.5 hover:bg-white/10 rounded-lg text-gray-400"><X size={18} /></button>
          </div>

          {/* Cliente */}
          <div className="flex items-center gap-3 mt-4 bg-[#252a35] rounded-2xl px-3 py-2.5">
            <span className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 text-xs font-black flex items-center justify-center flex-none">
              {iniciales(nombre)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-black truncate">{nombre}</p>
              <p className="text-[11px] text-gray-400 truncate">
                {[p.clientes?.telefono, desde && `cliente desde ${desde}`].filter(Boolean).join(' · ') || 'Sin teléfono registrado'}
              </p>
            </div>
            {wa && (
              <a href={wa} target="_blank" rel="noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3a404d] text-xs font-black hover:bg-white/5 transition">
                <MessageCircle size={13} /> WhatsApp
              </a>
            )}
          </div>

          {/* Tiempos */}
          <div className="grid grid-cols-4 gap-2 mt-3">
            {[
              { t: 'Pagado',     v: hora(p.pagado_at) },
              { t: 'Preparando', v: hora(p.preparando_at) },
              { t: 'Listo',      v: hora(p.listo_at) },
              { t: p.listo_at ? 'Tardó' : 'Esperando', v: `${espera} min`, c: !p.listo_at && espera >= 10 ? 'text-amber-300' : '' },
            ].map(d => (
              <div key={d.t} className="bg-[#252a35] rounded-xl px-3 py-2">
                <p className="text-[10px] text-gray-400">{d.t}</p>
                <p className={`text-sm font-black ${d.c || ''}`}>{d.v}</p>
              </div>
            ))}
          </div>
        </div>

        {/* ── Productos con receta ── */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {p.venta_items.map((it, idx) => {
            const prod = it.productos
            const receta = it.producto_id ? recetas[it.producto_id] || [] : []
            const conReceta = prod?.tipo === 'con_receta'
            return (
              <div key={idx} className="border border-gray-100 rounded-[18px] overflow-hidden">
                <div className="flex items-center gap-3 p-3">
                  <div className="w-16 h-16 rounded-2xl bg-gray-100 overflow-hidden flex-none flex items-center justify-center text-gray-300">
                    {prod?.imagen_url
                      ? <img src={prod.imagen_url} alt="" className="w-full h-full object-cover" />
                      : <IconoCategoria categoria={prod?.categoria} />}
                  </div>
                  <p className="text-[22px] font-black text-gray-900 w-10">{it.cantidad}×</p>
                  <div className="min-w-0">
                    <p className="text-[15px] font-black text-gray-900 truncate">{prod?.nombre || 'Producto'}</p>
                    <p className="text-xs text-gray-400">
                      {prod?.categoria || 'Producto'} · {conReceta ? 'con receta' : 'se entrega tal cual'}
                    </p>
                  </div>
                </div>

                {conReceta && (
                  <div className="bg-gray-50 px-4 pt-2.5 pb-3">
                    <p className="text-[9.5px] font-black tracking-[.12em] text-gray-500 mb-1.5">
                      RECETA · {it.cantidad > 1 ? 'POR CADA UNO' : 'PREPARACIÓN'}
                    </p>
                    {cargando ? (
                      <p className="text-xs text-gray-400 flex items-center gap-1.5 py-1"><RefreshCw size={11} className="animate-spin" /> Cargando receta…</p>
                    ) : receta.length === 0 ? (
                      <p className="text-xs text-gray-400 py-1">Este producto todavía no tiene receta registrada.</p>
                    ) : receta.map((r, k) => {
                      const clave = `${idx}-${k}`
                      const hecho = palomeados.has(clave)
                      const medida = r.cantidad_medida != null && r.unidad_medida
                        ? `${numero(r.cantidad_medida)} ${r.unidad_medida}`
                        : `${numero(r.cantidad)} ${r.unidad}`
                      return (
                        <button key={k} type="button" onClick={() => palomear(clave)}
                          className="w-full flex items-center gap-2.5 py-1 text-left group">
                          <span className={`w-4 h-4 rounded-[5px] border-[1.5px] flex items-center justify-center flex-none transition ${
                            hecho ? 'bg-gray-900 border-gray-900 text-white' : 'bg-white border-gray-300 group-hover:border-gray-500'}`}>
                            {hecho && <Check size={10} strokeWidth={3} />}
                          </span>
                          <span className={`text-[13px] ${hecho ? 'text-gray-400 line-through' : 'text-gray-800'}`}>
                            {r.insumos?.nombre || 'Ingrediente'}
                            {r.es_opcional && <span className="ml-1.5 text-[10px] text-gray-400 no-underline">opcional</span>}
                          </span>
                          <span className={`ml-auto text-[13px] font-bold ${hecho ? 'text-gray-300' : 'text-gray-600'}`}>{medida}</span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* ── Pie ── */}
        <div className="px-5 py-4 border-t border-gray-100 flex gap-2">
          <button onClick={onClose}
            className="flex-1 py-3 rounded-xl text-sm font-bold text-gray-600 border border-gray-200 hover:bg-gray-50 transition">
            Cerrar
          </button>
          {sig && (
            <button onClick={() => onMover(p, sig.estado)} disabled={moviendo}
              className={`flex-[2] py-3 rounded-xl text-sm font-black transition disabled:opacity-50 ${
                sig.estado === 'Entregado' ? 'border-2 border-gray-900 text-gray-900 hover:bg-gray-50' : 'text-white hover:opacity-90'}`}
              style={sig.estado === 'Entregado' ? undefined : { backgroundColor: '#171B24' }}>
              {moviendo ? 'Guardando…' : sig.boton}
            </button>
          )}
        </div>
      </div>
    </>
  )
}