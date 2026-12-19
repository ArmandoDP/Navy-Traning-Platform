'use client'
// src/app/dashboard/promociones/page.tsx — promociones y descuentos (solo dirección)
import { useEffect, useMemo, useState } from 'react'
import {
  Plus, Tag, Search, X, Loader2, Send, Pencil, Check, AlertTriangle, CreditCard, Users, Hash,
  CalendarDays, MapPin, Percent, DollarSign, BadgeDollarSign, Smartphone,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/context/SucursalContext'

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL
async function api(path: string, method: 'GET' | 'POST' | 'PUT' = 'GET', body?: any) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(`${BACKEND}/promociones${path}`, {
    method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || 'No se pudo completar')
  return data
}
const $ = (n: any) => `$${Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 0 })}`

type Promo = any
type Filtro = 'todas' | 'Activa' | 'problema' | 'Programada' | 'Terminada' | 'Agotada' | 'Apagada'
const VACIA = { nombre: '', mensaje: '', tipo: 'porcentaje', valor: 10, duracion: 'primera', meses: 3, audiencia: 'todos',
  sucursales: [] as string[], inicia: '', termina: '', usos_maximos: '', activa: true, items: [] as { tipo: string; id: string }[] }

const ESTADO: Record<string, { txt: string; cls: string }> = {
  Activa:     { txt: 'Prendida',   cls: 'bg-emerald-50 text-emerald-700' },
  Programada: { txt: 'Programada', cls: 'bg-blue-50 text-blue-700' },
  Terminada:  { txt: 'Terminada',  cls: 'bg-gray-100 text-gray-500' },
  Agotada:    { txt: 'Agotada',    cls: 'bg-amber-50 text-amber-700' },
  Apagada:    { txt: 'Apagada',    cls: 'bg-gray-100 text-gray-500' },
}

function precioCon(p: any, base: number) {
  const v = Number(p.valor || 0)
  const f = p.tipo === 'porcentaje' ? base * (1 - v / 100) : p.tipo === 'monto' ? base - v : v
  return Math.max(0, Math.min(base, Math.round(f * 100) / 100))
}
const textoDuracion = (p: any) => p.duracion === 'siempre' ? 'Para siempre, mientras tenga su plan'
  : p.duracion === 'meses' ? `Los primeros ${p.meses} meses, después paga normal` : 'Solo el primer pago, después paga normal'
const grande = (p: any) => p.tipo === 'porcentaje' ? `${Number(p.valor)}%` : p.tipo === 'monto' ? `-${$(p.valor)}` : $(p.valor)
const grandeSub = (p: any) => p.tipo === 'precio_especial' ? 'PRECIO' : 'DESCUENTO'
const textoAudiencia = (a: string) => a === 'todos' ? 'Todos los clientes' : a === 'nuevos' ? 'Solo clientes nuevos' : 'Solo staff y coaches'

// ── Fechas: la base guarda en UTC; la pantalla trabaja en hora de México ──
const aInputMx = (iso?: string | null) => {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() - 6 * 3600 * 1000)
  return d.toISOString().slice(0, 16)                     // "YYYY-MM-DDTHH:mm" en hora de México
}
const deInputMx = (v?: string) => (v ? new Date(`${v}:00-06:00`).toISOString() : null)
const fechaLarga = (iso: string) => new Date(iso).toLocaleString('es-MX', {
  day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit', timeZone: 'America/Mexico_City' })

function vigencia(p: any) {
  const ahora = Date.now()
  const ini = new Date(p.inicia || p.created_at || ahora).getTime()
  if (!p.activa) return { titulo: p.termina ? `Termina el ${fechaLarga(p.termina)}` : 'Sin fecha de fin', nota: 'apagada: nadie la ve', avance: 100, gris: true }
  if (p.termina && new Date(p.termina).getTime() < ahora) return { titulo: `Terminó el ${fechaLarga(p.termina)}`, nota: 'ya no se aplica', avance: 100, gris: true }
  if (p.inicia && ini > ahora) return { titulo: `Empieza el ${fechaLarga(p.inicia)}`, nota: p.termina ? `termina el ${fechaLarga(p.termina)}` : 'sin fecha de fin', avance: 0, gris: false }
  if (p.termina) {
    const fin = new Date(p.termina).getTime()
    const dias = Math.ceil((fin - ahora) / 86400000)
    return { titulo: `Termina el ${fechaLarga(p.termina)}`, nota: dias <= 1 ? 'termina hoy' : `quedan ${dias} días`,
      avance: Math.min(100, Math.max(0, ((ahora - ini) / Math.max(1, fin - ini)) * 100)), gris: false, pronto: dias <= 3 }
  }
  return { titulo: 'Sin fecha de fin', nota: 'sigue hasta que la apaguen', avance: 100, gris: true }
}

// ══════════════════════════════════════════════════════════════════════════════
export default function PromocionesPage() {
  const [promos, setPromos] = useState<Promo[]>([])
  const [catalogo, setCatalogo] = useState<any>({ paquetes: [], productos: [], sucursales: [] })
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [editando, setEditando] = useState<any>(null)
  const [notificando, setNotificando] = useState<Promo | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [buscar, setBuscar] = useState('')
  const { sucursalId, sucursalActiva } = useSucursal()

  const cargar = async () => {
    try {
      const [a, b] = await Promise.all([api(''), api('/catalogo')])
      setPromos(a.promociones || []); setCatalogo(b); setError('')
    } catch (e: any) { setError(e.message) }
    setCargando(false)
  }
  useEffect(() => { cargar() }, [])

  const nombreSuc = (id: string) => catalogo.sucursales.find((s: any) => s.id === id)?.nombre || '—'
  const prender = async (p: Promo) => { await api(`/${p.id}/activa`, 'POST', { activa: !p.activa }); cargar() }
  const conProblema = (p: any) => p.activa && p.estado !== 'Terminada' && p.sin_articulos?.length > 0

  // Filtro de sucursal de arriba: en Global salen todas; en una sucursal, las suyas y las que aplican a todas
  const deSucursal = useMemo(() => !sucursalId ? promos
    : promos.filter((p: any) => !p.sucursales?.length || p.sucursales.includes(sucursalId)), [promos, sucursalId])
  const cuenta = (f: Filtro) => deSucursal.filter((p: any) => f === 'todas' || (f === 'problema' ? conProblema(p) : p.estado === f)).length
  const visibles = deSucursal.filter((p: any) =>
    (filtro === 'todas' || (filtro === 'problema' ? conProblema(p) : p.estado === filtro))
    && (!buscar.trim() || `${p.nombre} ${p.mensaje || ''}`.toLowerCase().includes(buscar.trim().toLowerCase())))

  // Sucursales con problema (para el aviso de arriba)
  const problemas = deSucursal.filter(conProblema)
  const sucsProblema = [...new Set(problemas.flatMap((p: any) => p.sin_articulos))].map((id: any) => nombreSuc(id))
  const tot = deSucursal.reduce((t: any, p: any) => ({ usos: t.usos + (p.usos || 0), vendido: t.vendido + (p.vendido || 0), desc: t.desc + (p.descontado || 0) }),
    { usos: 0, vendido: 0, desc: 0 })

  if (cargando) return <div className="p-10 flex justify-center"><Loader2 className="animate-spin text-gray-400" /></div>
  if (error) return <div className="p-10 text-sm text-red-600">{error}</div>

  const FILTROS: [Filtro, string][] = [['todas', 'Todas'], ['Activa', 'Prendidas'], ['problema', 'Con problema'],
    ['Programada', 'Programadas'], ['Terminada', 'Terminadas'], ['Agotada', 'Agotadas'], ['Apagada', 'Apagadas']]

  return (
    <div className="p-4 xl:p-6 space-y-4 max-w-7xl">
      {/* Encabezado */}
      <div className="bg-[#171B24] rounded-[24px] p-6 text-white">
        <div className="flex items-start justify-between gap-5 flex-wrap">
          <div className="max-w-2xl">
            <h1 className="text-2xl font-extrabold flex items-center gap-2.5"><Tag size={22} /> Promociones</h1>
            <p className="text-[13px] text-white/65 mt-1.5 leading-relaxed">
              Descuentos que se aplican <b className="text-white">solos</b>: en la app, en los cobros de recepción, en los links de pago y en The Galley.
              El cliente no necesita ningún código. Si le tocan dos promociones al mismo paquete, se queda con la que le deja el precio más bajo.
            </p>
            <span className="inline-flex items-center gap-1.5 mt-3.5 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/10 text-xs font-bold">
              <MapPin size={12} /> Viendo: {sucursalId ? sucursalActiva?.nombre || 'esta sucursal' : 'todas las sucursales'}
            </span>
          </div>
          <button onClick={() => setEditando({ ...VACIA, sucursales: sucursalId ? [sucursalId] : [] })}
            className="flex items-center gap-2 px-4 py-3 rounded-2xl bg-white text-[#171B24] text-sm font-extrabold hover:bg-gray-100">
            <Plus size={16} /> Nueva promoción
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5 mt-5">
          {[[cuenta('Activa'), 'Promociones prendidas'], [tot.usos, 'Ventas con promoción'], [$(tot.vendido), 'Vendido con promoción'],
            [$(tot.desc), 'Descuento que se dio']].map(([v, l], i) => (
            <div key={i} className="rounded-2xl bg-white/[0.06] border border-white/[0.08] px-4 py-3.5">
              <p className="text-2xl font-extrabold">{v}</p><p className="text-[11.5px] font-semibold text-white/65">{l}</p>
            </div>
          ))}
          <button onClick={() => setFiltro('problema')}
            className={`text-left rounded-2xl px-4 py-3.5 border ${problemas.length ? 'bg-amber-500/15 border-amber-500/40' : 'bg-white/[0.06] border-white/[0.08]'}`}>
            <p className={`text-2xl font-extrabold ${problemas.length ? 'text-amber-300' : ''}`}>{problemas.length}</p>
            <p className="text-[11.5px] font-semibold text-white/65">Con un problema por revisar</p>
          </button>
        </div>
      </div>

      {/* Aviso de promociones mal armadas */}
      {problemas.length > 0 && (
        <div className="flex items-center gap-3.5 rounded-[18px] bg-amber-50 border border-amber-300 px-4 py-3.5">
          <div className="w-9 h-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0"><AlertTriangle size={18} className="text-amber-700" /></div>
          <div className="flex-1 min-w-0">
            <p className="text-[13.5px] font-extrabold text-amber-900">
              {problemas.length} {problemas.length === 1 ? 'promoción no se ve' : 'promociones no se ven'} en {sucsProblema.join(', ')}
            </p>
            <p className="text-[12.5px] text-amber-900 mt-0.5">
              La sucursal está marcada, pero ninguno de los paquetes de la promoción se vende ahí, así que esos clientes no ven el descuento.
              Entra a "Editar" y marca los paquetes de esa sucursal.
            </p>
          </div>
          <button onClick={() => setFiltro('problema')} className="shrink-0 px-3.5 py-2 rounded-xl bg-amber-800 text-white text-[12.5px] font-extrabold hover:bg-amber-900">Ver cuáles</button>
        </div>
      )}

      {/* Filtros */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex gap-1 bg-white border border-gray-200 rounded-2xl p-1 flex-wrap">
          {FILTROS.map(([k, l]) => {
            const n = cuenta(k)
            if (!n && k !== 'todas' && k !== filtro) return null
            return <button key={k} onClick={() => setFiltro(k)}
              className={`px-3.5 py-2 rounded-xl text-[12.5px] font-bold ${filtro === k ? 'bg-[#171B24] text-white' : 'text-gray-500 hover:text-gray-900'}`}>
              {l}<span className="ml-1 opacity-60">{n}</span></button>
          })}
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar promoción…"
            className="w-full pl-9 pr-3 py-2.5 bg-white border border-gray-200 rounded-2xl text-sm outline-none focus:border-gray-400" />
        </div>
      </div>

      {visibles.length === 0 && (
        <div className="border-2 border-dashed border-gray-200 rounded-[24px] p-10 text-center text-sm text-gray-400">
          {promos.length === 0 ? 'Todavía no hay promociones. Crea la primera con "Nueva promoción".'
            : 'No hay promociones con este filtro.'}
        </div>
      )}

      {/* Tarjetas */}
      <div className="grid lg:grid-cols-2 gap-4">
        {visibles.map((p: any) => {
          const v = vigencia(p), mal = conProblema(p), apagada = !p.activa
          const sucs: string[] = p.sucursales?.length ? p.sucursales : []
          return (
            <div key={p.id} className={`bg-white rounded-[24px] p-5 flex flex-col gap-3.5 border ${mal ? 'border-amber-300' : 'border-gray-200'}`}>
              <div className="flex items-start gap-3.5">
                <div className={`w-[74px] h-[74px] rounded-[18px] flex flex-col items-center justify-center shrink-0 ${apagada ? 'bg-gray-100 text-gray-400' : 'bg-[#171B24] text-white'}`}>
                  <p className={`font-extrabold leading-none ${grande(p).length > 6 ? 'text-base' : 'text-2xl'}`}>{grande(p)}</p>
                  <p className={`text-[10px] font-bold mt-1 ${apagada ? 'text-gray-400' : 'text-white/65'}`}>{grandeSub(p)}</p>
                </div>
                <div className="flex-1 min-w-0">
                  <p className={`text-base font-extrabold truncate ${apagada ? 'text-gray-500' : 'text-gray-900'}`}>{p.nombre}</p>
                  {p.mensaje && <p className="text-xs text-gray-500 mt-0.5">El cliente ve: <span className="text-gray-900 font-semibold">"{p.mensaje}"</span></p>}
                </div>
                <span className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold ${ESTADO[p.estado]?.cls || ''}`}>{ESTADO[p.estado]?.txt || p.estado}</span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 text-[11.5px] font-semibold"><CreditCard size={12} /> {textoDuracion(p)}</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 text-[11.5px] font-semibold"><Users size={12} /> {textoAudiencia(p.audiencia)}</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 text-[11.5px] font-semibold"><Hash size={12} />
                  {p.usos_maximos ? `Límite: ${p.usos}/${p.usos_maximos} ventas` : 'Sin límite de ventas'}</span>
              </div>

              <div className="rounded-2xl bg-gray-50 px-3 py-2.5">
                <div className="flex justify-between gap-2 text-xs font-bold text-gray-700">
                  <span className="flex items-center gap-1.5"><CalendarDays size={13} /> {v.titulo}</span>
                  <span className={`font-semibold ${v.pronto ? 'text-amber-700' : 'text-gray-500'}`}>{v.nota}</span>
                </div>
                <div className="h-1.5 rounded-full bg-gray-200 mt-2 overflow-hidden">
                  <div className={`h-full rounded-full ${v.gris ? 'bg-gray-300' : 'bg-[#171B24]'}`} style={{ width: `${v.avance}%` }} />
                </div>
              </div>

              <div>
                <p className="text-[11px] font-extrabold tracking-wide text-gray-400 mb-1.5">{apagada ? 'DÓNDE SE VERÍA AL PRENDERLA' : 'DÓNDE SE VE EL DESCUENTO'}</p>
                <div className="flex flex-wrap gap-1.5">
                  {sucs.length === 0
                    ? <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-bold"><Check size={12} /> Todas las sucursales</span>
                    : sucs.map(id => p.sin_articulos?.includes(id)
                      ? <span key={id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-300 text-[11.5px] font-bold"><AlertTriangle size={12} /> {nombreSuc(id)}: no se ve</span>
                      : <span key={id} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[11.5px] font-bold"><Check size={12} /> {nombreSuc(id)}</span>)}
                </div>
              </div>

              {mal && (
                <div className="rounded-xl bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900 leading-relaxed">
                  <b>{p.sin_articulos.map(nombreSuc).join(', ')} no {p.sin_articulos.length === 1 ? 'tiene' : 'tienen'} paquetes en esta promoción.</b> Está marcada, pero ahí no sale el descuento. Edítala y marca sus paquetes.
                </div>
              )}

              <div className="grid grid-cols-4 text-center rounded-2xl bg-gray-50 py-2.5">
                {[[p.items.length, p.items.length === 1 ? 'artículo' : 'artículos'], [p.usos, p.usos === 1 ? 'venta' : 'ventas'],
                  [$(p.vendido), 'vendido'], [$(p.descontado), 'de descuento']].map(([n, l], i) => (
                  <div key={i}><p className="text-base font-extrabold text-gray-900">{n}</p><p className="text-[10.5px] font-semibold text-gray-500">{l}</p></div>
                ))}
              </div>

              <div className="flex items-center gap-2.5 border-t border-gray-100 pt-3">
                <button onClick={() => prender(p)} title={p.activa ? 'Apagar' : 'Prender'}
                  className={`relative w-10 h-6 rounded-full transition shrink-0 ${p.activa ? 'bg-emerald-500' : 'bg-gray-300'}`}>
                  <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${p.activa ? 'left-[18px]' : 'left-0.5'}`} />
                </button>
                <p className="text-xs text-gray-500 flex-1 leading-tight"><b className="text-gray-900">{p.activa ? 'Prendida:' : 'Apagada:'}</b> {p.activa ? 'los clientes ya la ven' : 'los clientes no la ven'}</p>
                <button onClick={() => setNotificando(p)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-extrabold text-gray-700 hover:bg-gray-50">
                  <Send size={13} /> Avisar a clientes
                </button>
                <button onClick={() => setEditando({ ...p, inicia: aInputMx(p.inicia), termina: aInputMx(p.termina), usos_maximos: p.usos_maximos || '', sucursales: p.sucursales || [] })}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#171B24] text-white text-xs font-extrabold hover:bg-gray-700">
                  <Pencil size={13} /> Editar
                </button>
              </div>
            </div>
          )
        })}
      </div>

      {editando && <Editor inicial={editando} catalogo={catalogo} onClose={() => setEditando(null)} onGuardado={() => { setEditando(null); cargar() }} />}
      {notificando && <Avisar promo={notificando} catalogo={catalogo} onClose={() => setNotificando(null)} />}
    </div>
  )
}

// ══ Editor ═════════════════════════════════════════════════════════════════════
// Paquetes de prueba o sin precio: no salen en la lista (se pueden mostrar con "Mostrar de prueba")
const esOculto = (it: any) => /prueba|test/i.test(it.nombre || '') || !Object.values(it.precios || {}).some((v: any) => Number(v) > 0)
const ATAJOS: [string, number, number][] = [['Mensual', 28, 31], ['Bimestral', 55, 65], ['Trimestral', 85, 95], ['Semestral', 175, 185], ['Anual', 360, 366]]
const detallePaq = (it: any) => it.clases_incluidas
  ? `${it.clases_incluidas} ${it.clases_incluidas === 1 ? 'clase' : 'clases'}`
  : `${it.vigencia_dias || 30} días${it.es_recurrente ? ' · se renueva' : ''}${/founding/i.test(it.nombre || '') ? ' · precio de apertura' : ''}`
const periodoTxt = (dias: number) => dias >= 360 ? 'cada año' : dias >= 175 && dias <= 185 ? 'cada 6 meses' : dias >= 85 && dias <= 95 ? 'cada 3 meses'
  : dias >= 55 && dias <= 65 ? 'cada 2 meses' : dias >= 28 && dias <= 31 ? 'cada mes' : `cada ${dias} días`

function Caja({ cb }: { cb: boolean }) {
  return <span className={`w-[18px] h-[18px] rounded-[5px] border-2 flex items-center justify-center shrink-0 ${cb ? 'bg-[#171B24] border-[#171B24]' : 'border-gray-300'}`}>
    {cb && <Check size={11} strokeWidth={3.5} className="text-white" />}</span>
}

const lbl = 'block text-[11.5px] font-extrabold text-gray-700'
const inp = 'mt-1 w-full px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-normal outline-none focus:border-gray-400 bg-white'

// Fuera del Editor para que los inputs no pierdan el foco al escribir
function Seccion({ n, titulo, ayuda, warn, children }: any) {
  return (
    <div className="bg-white border border-gray-200 rounded-[20px] p-[18px]">
      <div className="flex gap-2.5 items-start mb-3.5">
        <span className={`w-7 h-7 rounded-[9px] text-white text-[13px] font-extrabold flex items-center justify-center shrink-0 ${warn ? 'bg-amber-500' : 'bg-[#171B24]'}`}>{n}</span>
        <div><p className="text-[15px] font-extrabold text-gray-900">{titulo}</p><p className="text-xs text-gray-500 mt-0.5 leading-relaxed">{ayuda}</p></div>
      </div>
      {children}
    </div>
  )
}
function Opcion({ activo, onClick, titulo, sub, icono }: any) {
  return (
    <button onClick={onClick} className={`flex-1 px-2 py-2.5 rounded-xl border text-center transition ${activo ? 'bg-[#171B24] text-white border-[#171B24]' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
      <span className="text-xs font-extrabold inline-flex items-center gap-1">{icono}{titulo}</span>
      {sub && <span className={`block text-[10.5px] font-semibold mt-0.5 ${activo ? 'text-white/60' : 'text-gray-400'}`}>{sub}</span>}
    </button>
  )
}

function Editor({ inicial, catalogo, onClose, onGuardado }: any) {
  const [p, setP] = useState<any>(inicial)
  const [pestana, setPestana] = useState<'paquete' | 'producto'>('paquete')
  const [buscar, setBuscar] = useState('')
  const [verOcultos, setVerOcultos] = useState(false)
  const [prevSuc, setPrevSuc] = useState<string>('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const set = (k: string, v: any) => setP((x: any) => ({ ...x, [k]: v }))
  const op = (k: string, v: any) => ({ activo: p[k] === v, onClick: () => set(k, v) })

  const elegido = (tipo: string, id: string) => p.items.some((i: any) => i.tipo === tipo && i.id === id)
  const alternar = (tipo: string, id: string) =>
    set('items', elegido(tipo, id) ? p.items.filter((i: any) => !(i.tipo === tipo && i.id === id)) : [...p.items, { tipo, id }])
  const ponerVarios = (tipo: string, ids: string[], marcar: boolean) => {
    const s = new Set(ids)
    const resto = p.items.filter((i: any) => !(i.tipo === tipo && s.has(i.id)))
    set('items', marcar ? [...resto, ...ids.map(id => ({ tipo, id }))] : resto)
  }
  const precioEn = (it: any, sucId: string) => Number(it.precios?.[sucId] || 0)
  const q = buscar.trim().toLowerCase()

  // Sucursales que se muestran: las marcadas, o todas (las que venden algo) si no hay ninguna marcada
  const todas = !p.sucursales.length
  const sucursalesVista: any[] = todas ? catalogo.sucursales : catalogo.sucursales.filter((s: any) => p.sucursales.includes(s.id))

  const paqVisibles = useMemo(() => catalogo.paquetes.filter((it: any) =>
    (verOcultos || !esOculto(it)) && (!q || (it.nombre || '').toLowerCase().includes(q))), [catalogo, verOcultos, q])

  const grupos = sucursalesVista.map((s: any) => {
    const lista = paqVisibles.filter((it: any) => precioEn(it, s.id) > 0)
      .sort((a: any, b: any) => Number(!!b.es_recurrente) - Number(!!a.es_recurrente) || precioEn(a, s.id) - precioEn(b, s.id))
    const conPromo = catalogo.paquetes.filter((it: any) => elegido('paquete', it.id) && precioEn(it, s.id) > 0).length
    return { suc: s, lista, conPromo }
  }).filter((g: any) => !todas || g.lista.length || g.conPromo)

  // ¿En qué sucursales marcadas NO se va a ver? (ningún paquete que se venda ahí ni producto de esa sucursal)
  const productosElegidos = catalogo.productos.filter((x: any) => elegido('producto', x.id))
  const prodGlobal = productosElegidos.some((x: any) => !x.sucursal_id)
  const seVeEn = (s: any) => catalogo.paquetes.some((it: any) => elegido('paquete', it.id) && precioEn(it, s.id) > 0)
    || productosElegidos.some((x: any) => !x.sucursal_id || x.sucursal_id === s.id)
  const sinArticulos = todas || prodGlobal ? [] : sucursalesVista.filter((s: any) => !seVeEn(s))
  const nSeVe = sucursalesVista.filter(seVeEn).length

  // Paquetes elegidos que no se venden en ninguna de las sucursales de la promo (o que ya no existen)
  const idsCatalogo = new Set(catalogo.paquetes.map((x: any) => x.id))
  const fuera = catalogo.paquetes.filter((it: any) => elegido('paquete', it.id) && !sucursalesVista.some((s: any) => precioEn(it, s.id) > 0))
  const retirados = p.items.filter((i: any) => i.tipo === 'paquete' && !idsCatalogo.has(i.id))

  const idsAtajo = (min: number, max: number): string[] => catalogo.paquetes.filter((it: any) => !it.clases_incluidas && !esOculto(it)
    && Number(it.vigencia_dias) >= min && Number(it.vigencia_dias) <= max
    && sucursalesVista.some((s: any) => precioEn(it, s.id) > 0)).map((it: any) => it.id)

  const listaProd = useMemo(() => catalogo.productos.filter((it: any) => !q || (it.nombre || '').toLowerCase().includes(q)), [catalogo, q])
  const todosProd = listaProd.length > 0 && listaProd.every((it: any) => elegido('producto', it.id))
  const nombreSucId = (id?: string) => catalogo.sucursales.find((s: any) => s.id === id)?.nombre

  // Ejemplo y vista previa: un paquete elegido con el precio de una sucursal donde de verdad se vende
  const sucsConEjemplo = sucursalesVista.filter((s: any) => catalogo.paquetes.some((x: any) => elegido('paquete', x.id) && precioEn(x, s.id) > 0))
  const sucEj = sucsConEjemplo.find((s: any) => s.id === prevSuc) || sucsConEjemplo[0]
  const ejemplo = (() => {
    if (sucEj) {
      const it = catalogo.paquetes.find((x: any) => elegido('paquete', x.id) && precioEn(x, sucEj.id) > 0)
      return { nombre: it.nombre, base: precioEn(it, sucEj.id), suc: sucEj.nombre, recurrente: !!it.es_recurrente, dias: Number(it.vigencia_dias || 30), clases: it.clases_incluidas }
    }
    const pr = productosElegidos[0]
    return pr ? { nombre: pr.nombre, base: Number(pr.precio || 0), suc: nombreSucId(pr.sucursal_id) || '', recurrente: false, dias: 0, clases: null } : null
  })()
  const fin = ejemplo ? precioCon(p, ejemplo.base) : 0
  const textoEjemplo = !ejemplo ? '' : !ejemplo.recurrente
    ? `el cliente paga ${$(fin)} en lugar de ${$(ejemplo.base)} (pago único).`
    : p.duracion === 'siempre' ? `el cliente paga ${$(fin)} ${periodoTxt(ejemplo.dias)} mientras mantenga su plan, en lugar de ${$(ejemplo.base)}.`
    : p.duracion === 'meses' ? `el cliente paga ${$(fin)} durante los primeros ${p.meses} meses. Después paga el precio normal de ${$(ejemplo.base)}.`
    : `el cliente paga ${$(fin)} hoy. En su siguiente cobro (${periodoTxt(ejemplo.dias)}) ya paga el precio normal de ${$(ejemplo.base)}.`
  const textoCliente = !ejemplo ? '' : `${p.mensaje || 'Precio especial'}: ${$(fin)}${ejemplo.recurrente
    ? (p.duracion === 'siempre' ? ' mientras mantengas tu plan.' : p.duracion === 'meses' ? ` los primeros ${p.meses} meses. Después, ${$(ejemplo.base)}.` : ` el primer pago. Después, ${$(ejemplo.base)}.`)
    : '.'}`

  // Pasos de arriba
  const pasoDonde = !p.items.length || sinArticulos.length ? 'warn' : 'ok'
  const PASOS: [string, 'ok' | 'warn' | 'pend'][] = [
    ['Nombre', (p.nombre || '').trim() ? 'ok' : 'pend'],
    ['Descuento', Number(p.valor) > 0 ? 'ok' : 'pend'],
    ['Para quién y cuándo', 'ok'],
    ['Dónde y qué paquetes', pasoDonde],
  ]

  const guardar = async () => {
    setError('')
    try {
      if (!(p.nombre || '').trim()) throw new Error('Ponle un nombre a la promoción (paso 1)')
      if (!p.items.length) throw new Error('Elige al menos un paquete o producto (paso 4)')
      if (p.inicia && p.termina && p.termina <= p.inicia) throw new Error('La fecha de fin tiene que ser después de la de inicio (paso 3)')
      if (todas && !window.confirm('No elegiste sucursales: la promoción va a aplicar en TODAS (incluidas las Gym y las que se abran después). ¿Seguir?')) return
      if (sinArticulos.length && !window.confirm(
        `${sinArticulos.map((s: any) => s.nombre).join(', ')} ${sinArticulos.length === 1 ? 'está marcada' : 'están marcadas'} pero no tiene${sinArticulos.length === 1 ? '' : 'n'} ningún paquete en esta promoción, así que ahí NO se va a ver.\n\n¿Guardar de todos modos?`)) return
      setGuardando(true)
      const body = { ...p, valor: Number(p.valor), meses: Number(p.meses) || null, usos_maximos: Number(p.usos_maximos) || null,
        inicia: deInputMx(p.inicia), termina: deInputMx(p.termina) }
      p.id ? await api(`/${p.id}`, 'PUT', body) : await api('', 'POST', body)
      onGuardado()
    } catch (e: any) { setError(e.message) }
    setGuardando(false)
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 p-0 sm:p-3" onClick={onClose}>
      <div className="w-full max-w-[780px] h-full bg-gray-50 sm:rounded-[24px] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
        {/* Encabezado oscuro con pasos */}
        <div className="bg-[#171B24] text-white px-6 py-5 shrink-0">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-[11px] font-extrabold tracking-widest text-white/50">{p.id ? 'EDITAR PROMOCIÓN' : 'NUEVA PROMOCIÓN'}</p>
              <p className="text-xl font-extrabold mt-0.5">{(p.nombre || '').trim() || 'Sin nombre todavía'}</p>
            </div>
            <button onClick={onClose} className="w-9 h-9 rounded-xl bg-white/[0.08] flex items-center justify-center hover:bg-white/15"><X size={17} /></button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-1.5 mt-4">
            {PASOS.map(([t, e], i) => (
              <div key={t} className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-[11.5px] font-bold border ${e === 'warn' ? 'border-amber-500/50 text-amber-300' : 'border-white/10 text-white/70'} bg-white/[0.06]`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${e === 'ok' ? 'bg-[#5EF0B6] text-[#171B24]' : e === 'warn' ? 'bg-amber-500 text-[#171B24]' : 'bg-white/15'}`}>
                  {e === 'ok' ? <Check size={12} strokeWidth={3.5} /> : e === 'warn' ? '!' : i + 1}</span>{t}
              </div>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-3.5">
          <Seccion n={1} titulo="¿Cómo se llama?" ayuda="El nombre interno solo lo ve el staff. El mensaje es lo que lee el cliente en la app junto al precio.">
            <div className="grid sm:grid-cols-2 gap-2.5">
              <label className={lbl}>Nombre interno<input value={p.nombre} onChange={e => set('nombre', e.target.value)} placeholder="Ej. TRIMESTRAL 15%" className={inp} /></label>
              <label className={lbl}>Lo que ve el cliente<input value={p.mensaje || ''} onChange={e => set('mensaje', e.target.value)} placeholder="Ej. Unlimited trimestral fin de año" className={inp} /></label>
            </div>
          </Seccion>

          <Seccion n={2} titulo="¿Cuánto descuento?" ayuda="Elige cómo se descuenta y cuánto dura en los planes que se cobran solos cada periodo.">
            <p className={`${lbl} mb-1.5`}>Tipo de descuento</p>
            <div className="flex gap-1.5">
              <Opcion {...op('tipo', 'porcentaje')} icono={<Percent size={12} />} titulo="Porcentaje" sub="ej. 15% menos" />
              <Opcion {...op('tipo', 'monto')} icono={<DollarSign size={12} />} titulo="Monto fijo" sub="ej. $500 menos" />
              <Opcion {...op('tipo', 'precio_especial')} icono={<BadgeDollarSign size={12} />} titulo="Precio especial" sub="ej. queda en $9,999" />
            </div>
            <div className="mt-2.5 flex items-center gap-2.5">
              <input type="number" min={0} value={p.valor} onChange={e => set('valor', e.target.value)}
                className="w-28 px-3 py-2.5 border border-gray-200 rounded-xl text-sm font-extrabold outline-none focus:border-gray-400" />
              <span className="text-xs text-gray-500">{p.tipo === 'porcentaje' ? '% de descuento' : p.tipo === 'monto' ? 'pesos menos' : 'pesos: el precio final'}</span>
            </div>
            <p className={`${lbl} mt-3.5 mb-1.5`}>¿Cuánto dura el descuento?</p>
            <div className="flex gap-1.5">
              <Opcion {...op('duracion', 'primera')} titulo="Solo el primer pago" sub="después paga normal" />
              <Opcion {...op('duracion', 'meses')} titulo="Los primeros meses" sub="tú eliges cuántos" />
              <Opcion {...op('duracion', 'siempre')} titulo="Para siempre" sub="mientras tenga su plan" />
            </div>
            {p.duracion === 'meses' && (
              <div className="mt-2 flex items-center gap-2 text-xs text-gray-600">
                Los primeros <input type="number" min={1} max={36} value={p.meses} onChange={e => set('meses', e.target.value)}
                  className="w-16 px-2 py-1.5 border border-gray-200 rounded-lg text-sm" /> meses; después paga el precio normal.
              </div>
            )}
            {ejemplo && (
              <div className="mt-2.5 rounded-xl bg-green-50 border border-green-200 px-3 py-2.5 text-xs text-green-800 leading-relaxed">
                <b>Ejemplo con {ejemplo.nombre}{ejemplo.suc ? ` de ${ejemplo.suc}` : ''}:</b> {textoEjemplo}
              </div>
            )}
          </Seccion>

          <Seccion n={3} titulo="¿Para quién y cuándo?" ayuda="Si no pones fechas, empieza al guardar y dura hasta que la apaguen.">
            <div className="flex gap-1.5">
              <Opcion {...op('audiencia', 'todos')} titulo="Todos los clientes" sub="nuevos y actuales" />
              <Opcion {...op('audiencia', 'nuevos')} titulo="Solo clientes nuevos" sub="nunca han pagado un plan" />
              <Opcion {...op('audiencia', 'staff')} titulo="Staff y coaches" sub='marcados como "Es staff"' />
            </div>
            <div className="grid sm:grid-cols-3 gap-2.5 mt-3">
              <label className={lbl}>Empieza <span className="font-semibold text-gray-400">(opcional)</span>
                <input type="datetime-local" value={p.inicia} onChange={e => set('inicia', e.target.value)} className={inp} /></label>
              <label className={lbl}>Termina <span className="font-semibold text-gray-400">(opcional)</span>
                <input type="datetime-local" value={p.termina} onChange={e => set('termina', e.target.value)} className={inp} /></label>
              <label className={lbl}>Límite de ventas <span className="font-semibold text-gray-400">(opcional)</span>
                <input type="number" min={1} value={p.usos_maximos} onChange={e => set('usos_maximos', e.target.value)} placeholder="Sin límite" className={inp} />
                <span className="block text-[11px] font-normal text-gray-400 mt-1">Al llegar al límite se apaga sola</span></label>
            </div>
          </Seccion>

          <Seccion n={4} warn={pasoDonde === 'warn'} titulo="¿En qué sucursales y a qué paquetes?"
            ayuda={<><b>Primero</b> marca las sucursales. <b>Después</b>, en cada sucursal, marca sus paquetes. Solo aparecen los paquetes que esa sucursal vende, con su precio de ahí.</>}>
            <p className={`${lbl} mb-1.5`}>Sucursales <span className="font-semibold text-gray-400">(sin elegir = todas)</span></p>
            <div className="flex flex-wrap gap-1.5">
              {catalogo.sucursales.map((s: any) => {
                const on = p.sucursales.includes(s.id)
                const falta = sinArticulos.some((x: any) => x.id === s.id)
                return <button key={s.id} onClick={() => set('sucursales', on ? p.sucursales.filter((x: string) => x !== s.id) : [...p.sucursales, s.id])}
                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-bold border ${on ? (falta ? 'bg-amber-500 text-white border-amber-500' : 'bg-[#171B24] text-white border-[#171B24]') : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
                  {falta && <AlertTriangle size={12} />}{s.nombre}</button>
              })}
            </div>
            {todas && <p className="text-[11.5px] text-amber-700 mt-2 font-semibold">Sin sucursales elegidas: aplica en todas, incluidas las Gym y las que se abran después.</p>}

            <div className="mt-4 border border-gray-200 rounded-2xl overflow-hidden">
              <div className="flex border-b border-gray-200">
                {(['paquete', 'producto'] as const).map(t => (
                  <button key={t} onClick={() => setPestana(t)} className={`flex-1 py-2.5 text-xs font-extrabold ${pestana === t ? 'bg-[#171B24] text-white' : 'bg-white text-gray-600'}`}>
                    {t === 'paquete' ? 'Paquetes y clases' : 'Productos de The Galley'} ({p.items.filter((i: any) => i.tipo === t).length})
                  </button>
                ))}
              </div>
              <div className="p-3 flex items-center gap-2 bg-white">
                <div className="relative flex-1">
                  <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar…" className="w-full pl-8 pr-3 py-2 border border-gray-200 rounded-xl text-sm outline-none" />
                </div>
                {pestana === 'paquete' ? (
                  <label className="flex items-center gap-1.5 text-[11px] text-gray-500 whitespace-nowrap cursor-pointer">
                    <input type="checkbox" checked={verOcultos} onChange={e => setVerOcultos(e.target.checked)} /> Mostrar de prueba
                  </label>
                ) : (
                  <button onClick={() => ponerVarios('producto', listaProd.map((x: any) => x.id), !todosProd)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-gray-200 text-xs font-extrabold text-gray-700 whitespace-nowrap">
                    <Caja cb={todosProd} /> {todosProd ? 'Quitar todos' : 'Seleccionar todos'}
                  </button>
                )}
              </div>

              {pestana === 'paquete' ? (
                <div className="px-3 pb-3 space-y-2.5 bg-white">
                  <div className="flex flex-wrap gap-1.5 items-center">
                    <span className="text-[11.5px] text-gray-500 font-bold mr-0.5">Marcar rápido en todas:</span>
                    {ATAJOS.map(([nom, min, max]) => {
                      const ids = idsAtajo(min, max)
                      if (!ids.length) return null
                      const on = ids.every(id => elegido('paquete', id))
                      return <button key={nom} onClick={() => ponerVarios('paquete', ids, !on)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[10px] border text-[11.5px] font-extrabold ${on ? 'bg-[#171B24] text-white border-[#171B24]' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}>
                        {on && <Check size={12} strokeWidth={3} />}{nom} ({ids.length})</button>
                    })}
                  </div>

                  {grupos.length === 0 && <p className="p-4 text-xs text-gray-400 text-center">Nada que mostrar</p>}
                  {grupos.map(({ suc, lista, conPromo }: any) => {
                    const ids = lista.map((x: any) => x.id)
                    const todosG = ids.length > 0 && ids.every((id: string) => elegido('paquete', id))
                    return (
                      <div key={suc.id} className={`rounded-2xl border overflow-hidden ${conPromo ? 'border-gray-200' : 'border-amber-300'}`}>
                        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-gray-50 border-b border-gray-100">
                          <p className="text-[13.5px] font-extrabold text-gray-900">{suc.nombre}</p>
                          <div className="flex items-center gap-2.5">
                            {conPromo
                              ? <span className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-[10.5px] font-extrabold">{conPromo} {conPromo === 1 ? 'paquete' : 'paquetes'} con descuento</span>
                              : <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 text-amber-700 text-[10.5px] font-extrabold"><AlertTriangle size={11} /> Ningún paquete: aquí no se verá</span>}
                            {ids.length > 0 && <button onClick={() => ponerVarios('paquete', ids, !todosG)} className="text-[11.5px] font-extrabold text-gray-500 hover:text-gray-900 underline">
                              {todosG ? 'Quitar todos' : 'Marcar todos'}</button>}
                          </div>
                        </div>
                        {lista.length === 0
                          ? <p className="px-3.5 py-3 text-xs text-gray-400">{q ? 'Ningún paquete coincide con la búsqueda' : 'Esta sucursal no tiene paquetes con precio'}</p>
                          : lista.map((it: any) => {
                            const on = elegido('paquete', it.id), base = precioEn(it, suc.id)
                            const otras = on ? sucursalesVista.filter((s: any) => s.id !== suc.id && precioEn(it, s.id) > 0) : []
                            return (
                              <button key={it.id} onClick={() => alternar('paquete', it.id)}
                                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left border-t border-gray-50 hover:bg-gray-50 ${on ? 'bg-green-50/60' : ''}`}>
                                <Caja cb={on} />
                                <span className="flex-1 min-w-0">
                                  <span className="block text-[13px] font-bold text-gray-900 truncate">{it.nombre}</span>
                                  <span className="block text-[11px] text-gray-400 truncate">{detallePaq(it)}{otras.length > 0 && ` · también aplica en ${otras.map((s: any) => s.nombre).join(', ')}`}</span>
                                </span>
                                {on
                                  ? <span className="text-[12.5px] whitespace-nowrap"><s className="text-gray-400 mr-1.5">{$(base)}</s><b className="text-emerald-700">{$(precioCon(p, base))}</b></span>
                                  : <span className="text-[12.5px] text-gray-400 whitespace-nowrap">{$(base)}</span>}
                              </button>
                            )
                          })}
                      </div>
                    )
                  })}

                  {(fuera.length > 0 || retirados.length > 0) && (
                    <div className="rounded-2xl border border-gray-200 bg-gray-50 p-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-extrabold text-gray-700">Elegidos que no se venden en estas sucursales ({fuera.length + retirados.length})</p>
                        <button onClick={() => ponerVarios('paquete', [...fuera.map((x: any) => x.id), ...retirados.map((x: any) => x.id)], false)}
                          className="text-[11.5px] font-extrabold text-red-600 underline">Quitarlos</button>
                      </div>
                      <p className="text-[11px] text-gray-500 mt-1">
                        {[...fuera.map((x: any) => x.nombre), ...(retirados.length ? [`${retirados.length} paquete(s) que ya no existen`] : [])].join(' · ')}
                      </p>
                    </div>
                  )}
                </div>
              ) : (
                <div className="max-h-80 overflow-y-auto bg-white">
                  {listaProd.length === 0 && <p className="p-4 text-xs text-gray-400 text-center">Nada que mostrar</p>}
                  {listaProd.map((it: any) => {
                    const on = elegido('producto', it.id), base = Number(it.precio || 0)
                    return (
                      <button key={it.id} onClick={() => alternar('producto', it.id)}
                        className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-left border-t border-gray-50 hover:bg-gray-50 ${on ? 'bg-green-50/60' : ''}`}>
                        <Caja cb={on} />
                        <span className="flex-1 min-w-0 text-[13px] font-bold text-gray-900 truncate">{it.nombre}
                          {it.sucursal_id && <span className="ml-1.5 text-[11px] font-normal text-gray-400">{nombreSucId(it.sucursal_id)}</span>}</span>
                        {base > 0 && (on
                          ? <span className="text-[12.5px] whitespace-nowrap"><s className="text-gray-400 mr-1.5">{$(base)}</s><b className="text-emerald-700">{$(precioCon(p, base))}</b></span>
                          : <span className="text-[12.5px] text-gray-400 whitespace-nowrap">{$(base)}</span>)}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>

            {sinArticulos.length > 0 && (
              <div className="mt-3 flex gap-2.5 rounded-2xl bg-amber-50 border border-amber-300 px-3.5 py-3 text-xs text-amber-900 leading-relaxed">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                <p><b>En {sinArticulos.map((s: any) => s.nombre).join(', ')} no se va a ver esta promoción.</b> Está{sinArticulos.length === 1 ? '' : 'n'} marcada{sinArticulos.length === 1 ? '' : 's'}, pero no tiene{sinArticulos.length === 1 ? '' : 'n'} ningún paquete elegido. Marca sus paquetes arriba o quíta{sinArticulos.length === 1 ? 'la' : 'las'} de las sucursales.</p>
              </div>
            )}
          </Seccion>

          {/* Vista previa como en la app */}
          {ejemplo && (
            <div className="rounded-[20px] bg-[#171B24] p-[18px] flex flex-col sm:flex-row gap-[18px] sm:items-center">
              <div className="w-full sm:w-[230px] bg-white rounded-[22px] p-3.5 shrink-0">
                <div className="border border-slate-100 rounded-2xl p-3">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 text-green-700 text-[10px] font-extrabold"><Tag size={10} /> Promoción</span>
                  <div className="flex justify-between items-end mt-2 gap-2">
                    <div className="min-w-0"><p className="text-sm font-extrabold text-gray-900 truncate">{ejemplo.nombre}</p>
                      <p className="text-[10px] text-gray-500">{ejemplo.clases ? `${ejemplo.clases} clases` : ejemplo.recurrente ? `Ilimitado · ${periodoTxt(ejemplo.dias)}` : 'Pago único'}</p></div>
                    <div className="text-right shrink-0"><s className="block text-[10px] text-gray-400">{$(ejemplo.base)}</s><b className="text-[17px] text-green-700">{$(fin)}</b></div>
                  </div>
                </div>
              </div>
              <div className="text-white min-w-0">
                <p className="text-[10.5px] font-extrabold tracking-widest text-white/50 flex items-center gap-1.5"><Smartphone size={12} /> ASÍ LO VE EL CLIENTE EN LA APP</p>
                <p className="text-[13px] text-white/80 mt-1.5 leading-relaxed">"{textoCliente}"</p>
                {sucsConEjemplo.length > 1 ? (
                  <select value={sucEj?.id} onChange={e => setPrevSuc(e.target.value)}
                    className="mt-2.5 bg-white/[0.08] border border-white/15 rounded-[10px] px-2.5 py-1.5 text-[11.5px] font-bold text-white outline-none">
                    {sucsConEjemplo.map((s: any) => <option key={s.id} value={s.id} className="text-gray-900">Viendo: {s.nombre}</option>)}
                  </select>
                ) : ejemplo.suc ? <span className="inline-block mt-2.5 bg-white/[0.08] border border-white/15 rounded-[10px] px-2.5 py-1.5 text-[11.5px] font-bold">Viendo: {ejemplo.suc}</span> : null}
              </div>
            </div>
          )}

          {error && <p className="text-xs text-red-600 bg-red-50 rounded-xl p-3 font-semibold">{error}</p>}
        </div>

        {/* Pie */}
        <div className="shrink-0 bg-white border-t border-gray-200 px-5 py-4 flex items-center gap-2.5 flex-wrap">
          <p className="flex-1 min-w-[200px] text-xs text-gray-500 leading-snug">
            {p.items.length === 0 ? 'Todavía no eliges paquetes' : <>Se verá en <b className="text-emerald-700">{nSeVe} {nSeVe === 1 ? 'sucursal' : 'sucursales'}</b>
              {sinArticulos.length > 0 && <> · <b className="text-amber-700">{sinArticulos.length} sin paquetes ({sinArticulos.map((s: any) => s.nombre).join(', ')})</b></>}</>}
          </p>
          <button onClick={onClose} className="px-5 py-3 rounded-2xl border border-gray-200 text-sm font-extrabold text-gray-700 hover:bg-gray-50">Cancelar</button>
          <button onClick={guardar} disabled={guardando} className="px-5 py-3 rounded-2xl bg-[#171B24] text-white text-sm font-extrabold disabled:opacity-50 flex items-center gap-2 hover:bg-gray-700">
            {guardando && <Loader2 size={14} className="animate-spin" />} Guardar promoción
          </button>
        </div>
      </div>
    </div>
  )
}

// ══ Avisar a los clientes ══════════════════════════════════════════════════════
function Avisar({ promo, catalogo, onClose }: any) {
  const item = promo.items[0] && ((promo.items[0].tipo === 'paquete' ? catalogo.paquetes : catalogo.productos).find((x: any) => x.id === promo.items[0].id))
  const suc = promo.sucursales?.length === 1 ? catalogo.sucursales.find((s: any) => s.id === promo.sucursales[0])?.nombre : ''
  const sucBase = item && promo.items[0].tipo === 'paquete'
    ? ((promo.sucursales?.length ? promo.sucursales : Object.keys(item.precios || {})).find((id: string) => Number(item.precios?.[id]) > 0)) : null
  const base = item ? Number(promo.items[0].tipo === 'paquete' ? (sucBase ? item.precios[sucBase] : item.precio) : item.precio) : 0
  const [titulo, setTitulo] = useState(item ? `Precio especial en ${item.nombre}${suc ? ` ${suc}` : ''}` : 'Precio especial en Navy')
  const [texto, setTexto] = useState(item && base ? `De ${$(base)} a ${$(precioCon(promo, base))}. ${promo.mensaje || 'Aprovéchalo desde la app.'}` : (promo.mensaje || ''))
  const [estado, setEstado] = useState<'' | 'enviando' | string>('')

  const enviar = async () => {
    setEstado('enviando')
    try { const r = await api(`/${promo.id}/notificar`, 'POST', { titulo, texto }); setEstado(`Listo: se envió a ${r.enviados} clientes`) }
    catch (e: any) { setEstado(e.message) }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-[24px] overflow-hidden" onClick={e => e.stopPropagation()}>
        <div className="bg-[#171B24] text-white px-5 py-4 flex items-center justify-between">
          <div>
            <p className="text-[11px] font-extrabold tracking-widest text-white/50">AVISAR A CLIENTES</p>
            <p className="font-extrabold">{promo.nombre}</p>
          </div>
          <button onClick={onClose} className="w-8 h-8 rounded-xl bg-white/[0.08] flex items-center justify-center"><X size={16} /></button>
        </div>
        <div className="p-5 space-y-3">
          <p className="text-xs text-gray-500 leading-relaxed">Se manda una notificación al celular de los clientes con app de
            {promo.sucursales?.length ? ' las sucursales donde la promoción sí se ve' : ' todas las sucursales donde se ve'}
            {promo.audiencia === 'nuevos' ? ', solo a los que nunca han comprado' : promo.audiencia === 'staff' ? ', solo a los marcados como staff' : ''}.</p>
          <label className={lbl}>Título
            <input value={titulo} onChange={e => setTitulo(e.target.value)} className={`${inp} font-bold`} />
          </label>
          <label className={lbl}>Mensaje
            <textarea value={texto} onChange={e => setTexto(e.target.value)} rows={3} className={inp} />
          </label>
          {estado && estado !== 'enviando' && <p className="text-xs font-bold text-gray-700 bg-gray-50 rounded-xl px-3 py-2">{estado}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={onClose} className="flex-1 py-3 rounded-2xl border border-gray-200 text-sm font-extrabold text-gray-700">Cerrar</button>
            <button onClick={enviar} disabled={estado === 'enviando'} className="flex-1 py-3 rounded-2xl bg-[#171B24] text-white text-sm font-extrabold flex items-center justify-center gap-2 disabled:opacity-50">
              {estado === 'enviando' ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Enviar aviso
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}