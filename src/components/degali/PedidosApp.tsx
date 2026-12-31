'use client'
// The Galley · Pedidos de la app
// Cola en vivo de los pedidos pagados en la app: Nuevos → Preparando → Listos para recoger → Entregado.
// usePedidosApp() se usa también en la página de The Galley para el contador de la pestaña y el sonido,
// así suena aunque estén en otra pestaña (Punto de venta, Inventario…).
import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { RefreshCw, Smartphone, Volume2, VolumeX, Clock, Inbox, CupSoda, UtensilsCrossed, Coffee, Cookie, FlaskConical, Shirt, ShoppingBag, CheckCircle2, ChevronRight } from 'lucide-react'
import DetallePedidoApp from './DetallePedidoApp'

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL

type Estado = 'Nuevo' | 'Preparando' | 'Listo' | 'Entregado'

export interface PedidoApp {
  id: string
  folio: number
  total: number
  estado_preparacion: Estado
  pagado_at: string
  preparando_at: string | null
  listo_at: string | null
  entregado_at: string | null
  clientes: { nombre_completo: string; telefono?: string; created_at?: string } | null
  venta_items: { producto_id?: string; cantidad: number; productos: { nombre: string; imagen_url?: string | null; categoria?: string; tipo?: string } | null }[]
}

interface Entregado { id: string; folio: number; entregado_at: string; clientes: { nombre_completo: string } | null }

async function api(path: string, body: any) {
  const { data: { session } } = await supabase.auth.getSession()
  const r = await fetch(`${BACKEND}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}` },
    body: JSON.stringify(body),
  })
  const d = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(d.detail || 'No se pudo actualizar el pedido')
  return d
}

// Sonido corto de dos tonos (sin archivos). El navegador solo deja sonar después de un clic en la página.
function sonar() {
  try {
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext
    const ctx = new Ctx()
    ;[880, 1320].forEach((f, i) => {
      const o = ctx.createOscillator(), g = ctx.createGain()
      o.type = 'sine'; o.frequency.value = f
      const t = ctx.currentTime + i * 0.18
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(0.35, t + 0.02)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16)
      o.connect(g); g.connect(ctx.destination)
      o.start(t); o.stop(t + 0.17)
    })
    setTimeout(() => ctx.close(), 800)
  } catch {}
}

function leerSonido() {
  try { return localStorage.getItem('galley_sonido') !== 'off' } catch { return true }
}

export function usePedidosApp(sucursalId: string | null) {
  const [pedidos, setPedidos] = useState<PedidoApp[]>([])
  const [entregadosHoy, setEntregadosHoy] = useState(0)
  const [ultimosEntregados, setUltimosEntregados] = useState<Entregado[]>([])
  const [cargando, setCargando] = useState(true)
  const [sonido, setSonidoState] = useState(true)
  const vistos = useRef<Set<string> | null>(null)
  const sonidoRef = useRef(true)

  useEffect(() => { const s = leerSonido(); setSonidoState(s); sonidoRef.current = s }, [])
  const setSonido = (v: boolean) => {
    setSonidoState(v); sonidoRef.current = v
    try { localStorage.setItem('galley_sonido', v ? 'on' : 'off') } catch {}
    if (v) sonar()
  }

  const cargar = useCallback(async () => {
    if (!sucursalId) return
    const desde = new Date(Date.now() - 2 * 24 * 3600 * 1000).toISOString()
    const inicioHoy = new Date(); inicioHoy.setHours(0, 0, 0, 0)
    const [{ data }, { data: entregados, count }] = await Promise.all([
      supabase.from('ventas')
        .select('id, folio, total, estado_preparacion, pagado_at, preparando_at, listo_at, entregado_at, clientes(nombre_completo, telefono, created_at), venta_items(producto_id, cantidad, productos(nombre, imagen_url, categoria, tipo))')
        .eq('sucursal_id', sucursalId).eq('origen', 'app').not('pagado_at', 'is', null)
        .in('estado_preparacion', ['Nuevo', 'Preparando', 'Listo'])
        .gte('pagado_at', desde).order('pagado_at', { ascending: true }),
      supabase.from('ventas').select('id, folio, entregado_at, clientes(nombre_completo)', { count: 'exact' })
        .eq('sucursal_id', sucursalId).eq('origen', 'app').eq('estado_preparacion', 'Entregado')
        .gte('entregado_at', inicioHoy.toISOString())
        .order('entregado_at', { ascending: false }).limit(8),
    ])
    const lista = (data || []) as any as PedidoApp[]
    // ¿Llegó uno nuevo desde la última vez? → suena (la primera carga no suena)
    const nuevos = lista.filter(p => p.estado_preparacion === 'Nuevo').map(p => p.id)
    if (vistos.current && nuevos.some(id => !vistos.current!.has(id)) && sonidoRef.current) sonar()
    vistos.current = new Set([...(vistos.current || []), ...nuevos])
    setPedidos(lista)
    setEntregadosHoy(count || 0)
    setUltimosEntregados((entregados || []) as any)
    setCargando(false)
  }, [sucursalId])

  useEffect(() => {
    if (!sucursalId) return
    vistos.current = null
    setCargando(true)
    cargar()
    const canal = supabase.channel(`galley-app-${sucursalId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ventas', filter: `sucursal_id=eq.${sucursalId}` },
        (p: any) => { if ((p.new?.origen || p.old?.origen) === 'app') cargar() })
      .subscribe()
    const respaldo = setInterval(cargar, 60_000)   // por si se cae el tiempo real
    return () => { supabase.removeChannel(canal); clearInterval(respaldo) }
  }, [sucursalId, cargar])

  return { pedidos, setPedidos, entregadosHoy, ultimosEntregados, cargando, cargar, sonido, setSonido,
           nuevos: pedidos.filter(p => p.estado_preparacion === 'Nuevo').length }
}

function haceCuanto(iso: string, ahora: number) {
  const min = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  return `hace ${h} h ${min % 60} min`
}

const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })

const iniciales = (nombre?: string) =>
  (nombre || 'Cliente').split(' ').filter(Boolean).slice(0, 2).map(p => p[0]?.toUpperCase()).join('')

// Ícono por categoría para los productos que todavía no tienen foto
function IconoCategoria({ categoria, size = 15 }: { categoria?: string; size?: number }) {
  const c = (categoria || '').toLowerCase()
  const Icono = c.includes('smoothie') ? CupSoda : c.includes('alimento') ? UtensilsCrossed : c.includes('bebida') ? Coffee
    : c.includes('snack') ? Cookie : c.includes('suplement') ? FlaskConical : c.includes('merch') ? Shirt : ShoppingBag
  return <Icono size={size} />
}

const COLUMNAS: { estado: Estado; titulo: string; boton: string; siguiente: Estado; ayuda: string }[] = [
  { estado: 'Nuevo',      titulo: 'Nuevos',              boton: 'Empezar a preparar',                     siguiente: 'Preparando', ayuda: 'Nadie los ha empezado' },
  { estado: 'Preparando', titulo: 'Preparando',          boton: 'Listo para recoger · avisar al cliente', siguiente: 'Listo',      ayuda: 'Al marcarlo listo, se avisa al cliente' },
  { estado: 'Listo',      titulo: 'Listos para recoger', boton: 'Entregado',                              siguiente: 'Entregado',  ayuda: 'Entrégalo con su número' },
]

interface Props {
  sucursalId: string | null
  datos: ReturnType<typeof usePedidosApp>
}

export default function PedidosApp({ sucursalId, datos }: Props) {
  const { pedidos, setPedidos, entregadosHoy, ultimosEntregados, cargando, cargar, sonido, setSonido } = datos
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(Date.now())
  const [abierto, setAbierto] = useState<string | null>(null)       // pedido con el detalle abierto

  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30_000); return () => clearInterval(t) }, [])

  const mover = async (p: PedidoApp, siguiente: Estado) => {
    setMoviendo(p.id); setError('')
    const antes = pedidos
    setPedidos(siguiente === 'Entregado'
      ? pedidos.filter(x => x.id !== p.id)
      : pedidos.map(x => x.id === p.id ? { ...x, estado_preparacion: siguiente,
          ...(siguiente === 'Preparando' ? { preparando_at: new Date().toISOString() } : {}),
          ...(siguiente === 'Listo' ? { listo_at: new Date().toISOString() } : {}) } : x))
    if (siguiente === 'Entregado' && abierto === p.id) setAbierto(null)
    try {
      await api(`/galley/pedido/${p.id}/estado`, { estado: siguiente })
      cargar()
    } catch (e: any) {
      setPedidos(antes)
      setError(`Pedido #${p.folio}: ${e.message}`)
    }
    setMoviendo(null)
  }

  if (!sucursalId) return null

  const cuenta = (e: Estado) => pedidos.filter(p => p.estado_preparacion === e).length
  const kpis = [
    { t: 'Nuevos',         v: cuenta('Nuevo'),      c: 'text-red-300' },
    { t: 'Preparando',     v: cuenta('Preparando'), c: 'text-amber-300' },
    { t: 'Listos',         v: cuenta('Listo'),      c: 'text-emerald-300' },
    { t: 'Entregados hoy', v: entregadosHoy,        c: '' },
  ]

  return (
    <div className="space-y-4">
      {/* ── Barra oscura ── */}
      <div className="rounded-[22px] px-5 py-4 text-white flex flex-wrap items-center gap-4" style={{ backgroundColor: '#171B24' }}>
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <span className="w-11 h-11 rounded-2xl bg-[#252a35] flex items-center justify-center flex-none"><Smartphone size={18} /></span>
          <div className="min-w-0">
            <p className="text-[17px] font-black">Pedidos de la app</p>
            <p className="text-xs text-gray-400">Ya están pagados. Prepáralos y entrégalos con el número de pedido.</p>
          </div>
        </div>
        <div className="flex gap-2">
          {kpis.map(k => (
            <div key={k.t} className="bg-[#252a35] rounded-2xl px-3.5 py-2 min-w-[96px]">
              <p className="text-[10.5px] text-gray-400">{k.t}</p>
              <p className={`text-xl font-black ${k.v > 0 ? k.c : ''}`}>{k.v}</p>
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3a404d] text-xs font-black text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> En vivo
          </span>
          <div className="flex gap-1.5">
            <button onClick={() => setSonido(!sonido)}
              className={`flex-1 flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-black transition ${
                sonido ? 'border-[#3a404d] hover:bg-white/5' : 'border-amber-500/40 bg-amber-500/10 text-amber-300'}`}>
              {sonido ? <Volume2 size={13} /> : <VolumeX size={13} />}
              {sonido ? 'Sonido activado' : 'Sonido apagado'}
            </button>
            <button onClick={cargar} title="Actualizar"
              className="px-2 rounded-xl border border-[#3a404d] text-gray-400 hover:text-white hover:bg-white/5 transition">
              <RefreshCw size={13} />
            </button>
          </div>
        </div>
      </div>

      {error && <div className="text-xs font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5">{error}</div>}

      {/* ── Columnas ── */}
      {cargando ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {[0, 1, 2].map(i => <div key={i} className="h-[420px] rounded-[22px] bg-gray-100 animate-pulse" />)}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {COLUMNAS.map(col => {
            const lista = pedidos.filter(p => p.estado_preparacion === col.estado)
            return (
              <div key={col.estado} className="bg-gray-100/80 rounded-[22px] p-3 min-h-[420px]">
                <div className="flex items-center gap-2 px-1.5 pb-3 pt-1">
                  <p className="text-xs font-black uppercase tracking-wider text-gray-800">{col.titulo}</p>
                  <span className="text-[11px] font-black text-white rounded-full px-2 py-0.5" style={{ backgroundColor: '#171B24' }}>{lista.length}</span>
                  <p className="ml-auto text-[11px] font-semibold text-gray-500 text-right">{col.ayuda}</p>
                </div>

                {lista.length === 0 ? (
                  <div className="text-center py-16 text-gray-400">
                    <span className="mx-auto w-11 h-11 rounded-2xl bg-white flex items-center justify-center mb-2"><Inbox size={18} /></span>
                    <p className="text-xs">Sin pedidos</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {lista.map(p => {
                      const min = (ahora - new Date(p.pagado_at).getTime()) / 60000
                      const tarde = col.estado !== 'Listo' && min >= 10
                      const nuevo = col.estado === 'Nuevo' && min < 2
                      const etiqueta = col.estado === 'Listo' && p.listo_at
                        ? { txt: `Listo ${haceCuanto(p.listo_at, ahora)}`, cls: 'bg-emerald-50 text-emerald-700' }
                        : nuevo ? { txt: `Nuevo · ${haceCuanto(p.pagado_at, ahora)}`, cls: 'text-white', oscuro: true }
                        : tarde ? { txt: haceCuanto(p.pagado_at, ahora), cls: 'bg-amber-50 text-amber-700' }
                        : { txt: haceCuanto(p.pagado_at, ahora), cls: 'bg-gray-100 text-gray-600' }
                      return (
                        <div key={p.id} onClick={() => setAbierto(p.id)} role="button" title="Ver detalle y receta"
                          className={`bg-white rounded-[18px] p-4 border-2 transition cursor-pointer hover:-translate-y-0.5 hover:shadow-md ${
                            nuevo ? 'border-gray-900 shadow-lg' : tarde ? 'border-amber-300 shadow-sm' : 'border-transparent shadow-sm'}`}>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[30px] font-black text-gray-900 leading-none tracking-tight">#{p.folio}</p>
                            <span className={`flex items-center gap-1 text-[11px] font-black px-2.5 py-1 rounded-full whitespace-nowrap ${etiqueta.cls}`}
                              style={(etiqueta as any).oscuro ? { backgroundColor: '#171B24' } : undefined}>
                              {col.estado === 'Listo' ? <CheckCircle2 size={11} /> : <Clock size={11} />} {etiqueta.txt}
                            </span>
                          </div>

                          <div className="flex items-center gap-2 mt-3">
                            <span className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 text-[10px] font-black flex items-center justify-center flex-none">
                              {iniciales(p.clientes?.nombre_completo)}
                            </span>
                            <p className="text-sm font-black text-gray-900 truncate">{p.clientes?.nombre_completo || 'Cliente'}</p>
                            <p className="ml-auto text-xs text-gray-400">${Number(p.total).toLocaleString('es-MX')}</p>
                          </div>

                          <div className="mt-3 space-y-1.5">
                            {p.venta_items.map((i, k) => (
                              <div key={k} className="flex items-center gap-2.5">
                                <span className="w-9 h-9 rounded-xl bg-gray-100 overflow-hidden flex-none flex items-center justify-center text-gray-300">
                                  {i.productos?.imagen_url
                                    ? <img src={i.productos.imagen_url} alt="" className="w-full h-full object-cover" />
                                    : <IconoCategoria categoria={i.productos?.categoria} />}
                                </span>
                                <span className="text-sm font-black text-gray-900 w-7">{i.cantidad} ×</span>
                                <span className="text-sm font-semibold text-gray-800 truncate">{i.productos?.nombre || 'Producto'}</span>
                              </div>
                            ))}
                          </div>

                          <p className="flex items-center gap-1 text-[11px] font-bold text-gray-400 mt-3">
                            Ver detalle y receta <ChevronRight size={12} />
                          </p>

                          <button onClick={e => { e.stopPropagation(); mover(p, col.siguiente) }} disabled={moviendo === p.id}
                            className={`w-full mt-2 py-3 rounded-xl text-sm font-black transition disabled:opacity-50 ${
                              col.estado === 'Listo' ? 'border-2 border-gray-900 text-gray-900 hover:bg-gray-50' : 'text-white hover:opacity-90'}`}
                            style={col.estado === 'Listo' ? undefined : { backgroundColor: '#171B24' }}>
                            {moviendo === p.id ? 'Guardando…' : col.boton}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Detalle del pedido ── */}
      {(() => {
        const p = pedidos.find(x => x.id === abierto)
        return p ? (
          <DetallePedidoApp pedido={p} ahora={ahora} moviendo={moviendo === p.id}
            onMover={mover} onClose={() => setAbierto(null)} />
        ) : null
      })()}

      {/* ── Entregados hoy ── */}
      {entregadosHoy > 0 && (
        <div className="bg-white border border-gray-100 rounded-[18px] px-5 py-4">
          <p className="text-sm font-black text-gray-900">
            Entregados hoy · {entregadosHoy} <span className="text-xs font-semibold text-gray-400 ml-1">los últimos</span>
          </p>
          <div className="flex flex-wrap gap-2 mt-3">
            {ultimosEntregados.map(e => (
              <span key={e.id} className="flex items-center gap-2 bg-gray-50 rounded-xl px-3 py-1.5 text-xs text-gray-600">
                <b className="font-black text-gray-900">#{e.folio}</b>
                {e.clientes?.nombre_completo || 'Cliente'} · {hora(e.entregado_at)}
              </span>
            ))}
            {entregadosHoy > ultimosEntregados.length && (
              <span className="bg-gray-50 rounded-xl px-3 py-1.5 text-xs text-gray-400">+{entregadosHoy - ultimosEntregados.length} más</span>
            )}
          </div>
        </div>
      )}
    </div>
  )
}