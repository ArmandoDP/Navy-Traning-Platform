'use client'
// The Galley · Pedidos de la app
// Cola en vivo de los pedidos pagados en la app: Nuevos → Preparando → Listos para recoger → Entregado.
// usePedidosApp() se usa también en la página de The Galley para el contador de la pestaña y el sonido,
// así suena aunque estén en otra pestaña (Punto de venta, Inventario…).
import { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { RefreshCw, Smartphone, Volume2, VolumeX, Clock } from 'lucide-react'

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL

type Estado = 'Nuevo' | 'Preparando' | 'Listo' | 'Entregado'

export interface PedidoApp {
  id: string
  folio: number
  total: number
  estado_preparacion: Estado
  pagado_at: string
  listo_at: string | null
  entregado_at: string | null
  clientes: { nombre_completo: string; telefono?: string } | null
  venta_items: { cantidad: number; productos: { nombre: string } | null }[]
}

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
    const [{ data }, { count }] = await Promise.all([
      supabase.from('ventas')
        .select('id, folio, total, estado_preparacion, pagado_at, listo_at, entregado_at, clientes(nombre_completo, telefono), venta_items(cantidad, productos(nombre))')
        .eq('sucursal_id', sucursalId).eq('origen', 'app').not('pagado_at', 'is', null)
        .in('estado_preparacion', ['Nuevo', 'Preparando', 'Listo'])
        .gte('pagado_at', desde).order('pagado_at', { ascending: true }),
      supabase.from('ventas').select('id', { count: 'exact', head: true })
        .eq('sucursal_id', sucursalId).eq('origen', 'app').eq('estado_preparacion', 'Entregado')
        .gte('entregado_at', inicioHoy.toISOString()),
    ])
    const lista = (data || []) as any as PedidoApp[]
    // ¿Llegó uno nuevo desde la última vez? → suena (la primera carga no suena)
    const nuevos = lista.filter(p => p.estado_preparacion === 'Nuevo').map(p => p.id)
    if (vistos.current && nuevos.some(id => !vistos.current!.has(id)) && sonidoRef.current) sonar()
    vistos.current = new Set([...(vistos.current || []), ...nuevos])
    setPedidos(lista)
    setEntregadosHoy(count || 0)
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

  return { pedidos, setPedidos, entregadosHoy, cargando, cargar, sonido, setSonido,
           nuevos: pedidos.filter(p => p.estado_preparacion === 'Nuevo').length }
}

function haceCuanto(iso: string, ahora: number) {
  const min = Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000))
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const h = Math.floor(min / 60)
  return `hace ${h} h ${min % 60} min`
}

const COLUMNAS: { estado: Estado; titulo: string; boton: string; siguiente: Estado; ayuda: string }[] = [
  { estado: 'Nuevo',      titulo: 'Nuevos',              boton: 'Empezar a preparar',                  siguiente: 'Preparando', ayuda: 'Pagados en la app, nadie los ha empezado' },
  { estado: 'Preparando', titulo: 'Preparando',          boton: 'Listo para recoger · avisar al cliente', siguiente: 'Listo',   ayuda: 'Al marcarlo listo, al cliente le llega una notificación' },
  { estado: 'Listo',      titulo: 'Listos para recoger', boton: 'Entregado',                            siguiente: 'Entregado',  ayuda: 'Márcalo cuando el cliente se lo lleve' },
]

interface Props {
  sucursalId: string | null
  datos: ReturnType<typeof usePedidosApp>
}

export default function PedidosApp({ sucursalId, datos }: Props) {
  const { pedidos, setPedidos, entregadosHoy, cargando, cargar, sonido, setSonido } = datos
  const [moviendo, setMoviendo] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [ahora, setAhora] = useState(Date.now())

  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 30_000); return () => clearInterval(t) }, [])

  const mover = async (p: PedidoApp, siguiente: Estado) => {
    setMoviendo(p.id); setError('')
    const antes = pedidos
    setPedidos(siguiente === 'Entregado'
      ? pedidos.filter(x => x.id !== p.id)
      : pedidos.map(x => x.id === p.id ? { ...x, estado_preparacion: siguiente } : x))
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

  return (
    <div className="space-y-4">
      {/* Encabezado */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <p className="text-base font-black text-gray-900 flex items-center gap-2">
            <Smartphone size={16} /> Pedidos de la app
          </p>
          <p className="text-xs text-gray-400 mt-0.5">
            Ya están pagados. Solo prepáralos y entrégalos al cliente con su número de pedido.
            {entregadosHoy > 0 && <> · <b className="text-gray-600">{entregadosHoy}</b> entregados hoy</>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-600">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> En vivo
          </span>
          <button onClick={() => setSonido(!sonido)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition ${
              sonido ? 'border-gray-200 text-gray-600 hover:bg-gray-50' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>
            {sonido ? <Volume2 size={13} /> : <VolumeX size={13} />}
            {sonido ? 'Sonido activado' : 'Sonido apagado'}
          </button>
          <button onClick={cargar} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400" title="Actualizar">
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {error && <div className="text-xs font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-2.5">{error}</div>}

      {cargando ? (
        <div className="flex items-center justify-center h-40 text-gray-400 gap-2 text-sm">
          <RefreshCw size={14} className="animate-spin" /> Cargando pedidos…
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {COLUMNAS.map(col => {
            const lista = pedidos.filter(p => p.estado_preparacion === col.estado)
            return (
              <div key={col.estado} className="bg-gray-50 border border-gray-100 rounded-2xl p-3 min-h-[260px]">
                <div className="flex items-center gap-2 px-1 mb-1">
                  <p className="text-[11px] font-black uppercase tracking-wider text-gray-500">{col.titulo}</p>
                  <span className="text-[11px] font-black bg-gray-900 text-white rounded-full px-2 py-0.5">{lista.length}</span>
                </div>
                <p className="text-[11px] text-gray-400 px-1 mb-3">{col.ayuda}</p>

                {lista.length === 0 ? (
                  <p className="text-xs text-gray-300 italic text-center py-10">Sin pedidos</p>
                ) : (
                  <div className="space-y-3">
                    {lista.map(p => {
                      const min = (ahora - new Date(p.pagado_at).getTime()) / 60000
                      const tarde = col.estado !== 'Listo' && min >= 10
                      const nuevo = col.estado === 'Nuevo' && min < 2
                      return (
                        <div key={p.id}
                          className={`bg-white rounded-2xl p-4 shadow-sm border-2 transition ${nuevo ? 'border-gray-900' : 'border-transparent'}`}>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-2xl font-black text-gray-900 leading-none">#{p.folio}</p>
                            <span className={`flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full ${
                              tarde ? 'bg-amber-50 text-amber-700' : nuevo ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-500'}`}>
                              <Clock size={10} /> {nuevo ? 'Nuevo · ' : ''}{haceCuanto(p.pagado_at, ahora)}
                            </span>
                          </div>
                          <p className="text-sm font-black text-gray-900 mt-2">{p.clientes?.nombre_completo || 'Cliente'}</p>
                          <ul className="mt-1.5 space-y-0.5">
                            {p.venta_items.map((i, k) => (
                              <li key={k} className="text-sm text-gray-700">
                                <b>{i.cantidad} ×</b> {i.productos?.nombre || 'Producto'}
                              </li>
                            ))}
                          </ul>
                          <p className="text-[11px] text-gray-400 mt-2">Pagado en la app · ${Number(p.total).toLocaleString('es-MX')}</p>
                          <button onClick={() => mover(p, col.siguiente)} disabled={moviendo === p.id}
                            className={`w-full mt-3 py-2.5 rounded-xl text-sm font-black transition disabled:opacity-50 ${
                              col.estado === 'Listo' ? 'border-2 border-gray-900 text-gray-900 hover:bg-gray-50' : 'text-white'}`}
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
    </div>
  )
}
