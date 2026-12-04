'use client'
// src/components/clases/DrawerPublicarPendientes.tsx — clases que todavía no están en Wellhub y/o TotalPass,
// para publicarlas todas juntas (en vez de abrir una por una). Las clases se crean antes para dar ventaja de
// reserva a los clientes de Navy y se publican aquí cuando el equipo decide.
import { useEffect, useMemo, useRef, useState } from 'react'
import { X, Search, Loader2, Rocket, CheckCircle2, XCircle, RefreshCw } from 'lucide-react'
import { cargarPendientes, publicarWellhub, publicarTotalpass, ClasePendiente } from '@/lib/publicarClases'
import { CANALES, NEGRO, TZ } from './marca'

interface Props {
  sucursalId: string | null
  onClose:    () => void
  onCambio:   () => void          // se publicó algo: la pantalla de Clases se actualiza
}

type Est = 'hecha' | 'pendiente' | 'publicando' | 'ok' | 'error'
type Estados = { w: Est; t: Est; motivo?: string }

const CONCURRENCIA = 2           // clases a la vez: no se satura a Wellhub ni a TotalPass

const dia = (iso: string) => new Date(iso).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ })
const hora = (iso: string) => new Date(iso).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: TZ })
const fechaCDMX = (iso: string) => new Date(new Date(iso).getTime() - 6 * 3600000).toISOString().slice(0, 10)
const quitar = (s = '') => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export default function DrawerPublicarPendientes({ sucursalId, onClose, onCambio }: Props) {
  const [clases,   setClases]   = useState<ClasePendiente[]>([])
  const [cargando, setCargando] = useState(true)
  const [errorCarga, setErrorCarga] = useState('')
  const [estados,  setEstados]  = useState<Record<string, Estados>>({})
  const estRef = useRef<Record<string, Estados>>({})
  const [elegidas, setElegidas] = useState<Set<string>>(new Set())
  const [buscar,   setBuscar]   = useState('')
  const [desde,    setDesde]    = useState('')
  const [hasta,    setHasta]    = useState('')
  const [confirmar, setConfirmar] = useState(false)
  const [corriendo, setCorriendo] = useState(false)
  const [progreso,  setProgreso]  = useState({ hechas: 0, total: 0 })
  const huboCambios = useRef(false)

  const poner = (id: string, cambios: Partial<Estados>) => {
    estRef.current = { ...estRef.current, [id]: { ...estRef.current[id], ...cambios } }
    setEstados(estRef.current)
  }

  const cargar = async () => {
    setCargando(true); setErrorCarga('')
    try {
      const filas = await cargarPendientes(sucursalId)
      const est: Record<string, Estados> = {}
      for (const c of filas) est[c.id] = { w: c.wellhub_slot_id ? 'hecha' : 'pendiente', t: c.totalpass_occurrence_uuid ? 'hecha' : 'pendiente' }
      estRef.current = est
      setEstados(est); setClases(filas)
      setElegidas(new Set(filas.map(c => c.id)))
    } catch (e: any) { setErrorCarga(e?.message || 'No se pudieron cargar las clases') }
    setCargando(false)
  }
  useEffect(() => { cargar() }, [sucursalId])   // eslint-disable-line react-hooks/exhaustive-deps

  const visibles = useMemo(() => clases.filter(c => {
    const f = fechaCDMX(c.horario)
    const q = quitar(buscar.trim())
    const coach = Array.isArray(c.staff) ? c.staff[0] : c.staff
    const texto = quitar(`${c.nombre_clase} ${coach?.nombre || ''} ${coach?.primer_apellido || ''}`)
    return (!desde || f >= desde) && (!hasta || f <= hasta) && (!q || texto.includes(q))
  }), [clases, buscar, desde, hasta])

  const faltaAlgo = (id: string) => ['pendiente', 'error'].includes(estados[id]?.w) || ['pendiente', 'error'].includes(estados[id]?.t)
  const porPublicar = visibles.filter(c => faltaAlgo(c.id))
  const aPublicar = porPublicar.filter(c => elegidas.has(c.id))
  const todasElegidas = porPublicar.length > 0 && porPublicar.every(c => elegidas.has(c.id))

  const alternar = (id: string) => setElegidas(p => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n })
  const alternarTodas = () => setElegidas(p => {
    const n = new Set(p)
    if (todasElegidas) porPublicar.forEach(c => n.delete(c.id)); else porPublicar.forEach(c => n.add(c.id))
    return n
  })

  const publicarUna = async (c: ClasePendiente) => {
    const motivos: string[] = []
    const falta = (k: 'w' | 't') => ['pendiente', 'error'].includes(estRef.current[c.id]?.[k] as string)
    if (falta('w')) {
      poner(c.id, { w: 'publicando' })
      const r = await publicarWellhub(c)
      poner(c.id, { w: r.ok ? 'ok' : 'error' }); if (!r.ok) motivos.push(`Wellhub: ${r.motivo}`)
    }
    if (falta('t')) {
      poner(c.id, { t: 'publicando' })
      const r = await publicarTotalpass(c)
      poner(c.id, { t: r.ok ? 'ok' : 'error' }); if (!r.ok) motivos.push(`TotalPass: ${r.motivo}`)
    }
    poner(c.id, { motivo: motivos.join(' · ') || undefined })
    if (!motivos.length) setElegidas(p => { const n = new Set(p); n.delete(c.id); return n })
  }

  const publicarSeleccion = async () => {
    const cola = aPublicar.map(c => c.id)
    const porId = new Map(clases.map(c => [c.id, c]))
    setConfirmar(false); setCorriendo(true); setProgreso({ hechas: 0, total: cola.length })
    const trabajador = async () => {
      while (cola.length) {
        const c = porId.get(cola.shift()!)
        if (!c) continue
        try { await publicarUna(c) } catch (e: any) { poner(c.id, { motivo: e?.message || 'Error inesperado' }) }
        huboCambios.current = true
        setProgreso(p => ({ ...p, hechas: p.hechas + 1 }))
      }
    }
    await Promise.all(Array.from({ length: CONCURRENCIA }, trabajador))
    setCorriendo(false)
    onCambio()
  }

  const cerrar = () => { if (!corriendo) onClose() }

  // Agrupadas por día
  const dias = useMemo(() => {
    const g = new Map<string, ClasePendiente[]>()
    for (const c of visibles) { const k = fechaCDMX(c.horario); g.set(k, [...(g.get(k) || []), c]) }
    return [...g.entries()]
  }, [visibles])

  const fallidas = clases.filter(c => estados[c.id]?.motivo).length
  const publicadas = clases.filter(c => !faltaAlgo(c.id) && (estados[c.id]?.w === 'ok' || estados[c.id]?.t === 'ok')).length

  const Chip = ({ nombre, letra, color, est }: { nombre: string; letra: string; color: string; est?: Est }) => (
    <span title={`${nombre}: ${est === 'hecha' ? 'ya publicada' : est === 'ok' ? 'publicada ahora' : est === 'error' ? 'no se pudo publicar' : est === 'publicando' ? 'publicando…' : 'sin publicar'}`}
      className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-black"
      style={est === 'hecha' || est === 'ok' ? { background: color, color: '#fff' } : est === 'error' ? { background: '#FEE2E2', color: '#B91C1C' } : { background: '#F3F4F6', color: '#9CA3AF' }}>
      {est === 'publicando' ? <Loader2 size={10} className="animate-spin" /> : est === 'hecha' || est === 'ok' ? <CheckCircle2 size={10} /> : est === 'error' ? <XCircle size={10} /> : null}
      {letra}
    </span>
  )

  return (
    <>
      <div onClick={cerrar} className="fixed inset-0 z-40 bg-black/30 backdrop-blur-sm" />
      <div className="fixed right-0 top-0 z-50 flex h-full w-full max-w-xl flex-col bg-white shadow-2xl">
        <div className="flex items-center gap-3 border-b border-gray-100 px-6 py-4">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: NEGRO }}><Rocket size={16} /></span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-black text-gray-900">Clases por publicar</p>
            <p className="truncate text-xs text-gray-400">Sin publicar en <b style={{ color: CANALES.wellhub.color }}>Wellhub</b> o <b style={{ color: CANALES.totalpass.color }}>TotalPass</b> · solo clases que aún no empiezan</p>
          </div>
          <button onClick={cargar} disabled={cargando || corriendo} title="Actualizar" className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 disabled:opacity-40"><RefreshCw size={15} className={cargando ? 'animate-spin' : ''} /></button>
          <button onClick={cerrar} disabled={corriendo} className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100 disabled:opacity-40"><X size={16} /></button>
        </div>

        <div className="space-y-2 border-b border-gray-100 px-6 py-3">
          <div className="relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={buscar} onChange={e => setBuscar(e.target.value)} placeholder="Buscar por clase o coach…"
              className="w-full rounded-xl border border-gray-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-gray-400" />
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span className="font-bold">Del</span>
            <input type="date" value={desde} onChange={e => setDesde(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-xs outline-none focus:border-gray-400" />
            <span className="font-bold">al</span>
            <input type="date" value={hasta} onChange={e => setHasta(e.target.value)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-xs outline-none focus:border-gray-400" />
            {(desde || hasta) && <button onClick={() => { setDesde(''); setHasta('') }} className="font-bold text-gray-400 hover:text-gray-700">Quitar fechas</button>}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {cargando ? (
            <div className="flex h-40 items-center justify-center gap-2 text-sm text-gray-400"><Loader2 size={16} className="animate-spin" /> Buscando clases sin publicar…</div>
          ) : errorCarga ? (
            <p className="m-6 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">{errorCarga}</p>
          ) : visibles.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <CheckCircle2 size={28} className="mx-auto mb-2 text-emerald-500" />
              <p className="font-black text-gray-900">{clases.length === 0 ? 'Todo está publicado' : 'Nada con esos filtros'}</p>
              <p className="mt-1 text-sm text-gray-500">{clases.length === 0 ? 'No hay clases próximas pendientes de publicar en Wellhub ni TotalPass.' : 'Cambia la búsqueda o las fechas.'}</p>
            </div>
          ) : (
            <>
              <label className="sticky top-0 z-10 flex cursor-pointer items-center gap-3 border-b border-gray-100 bg-white px-6 py-2.5 text-xs font-bold text-gray-600">
                <input type="checkbox" checked={todasElegidas} onChange={alternarTodas} disabled={corriendo || porPublicar.length === 0} className="h-4 w-4 accent-gray-900" />
                Seleccionar todas ({porPublicar.length})
              </label>
              {dias.map(([k, lista]) => (
                <div key={k}>
                  <p className="bg-gray-50 px-6 py-1.5 text-[11px] font-black uppercase tracking-wide text-gray-500 first-letter:uppercase">{dia(lista[0].horario)}</p>
                  {lista.map(c => {
                    const e = estados[c.id] || { w: 'hecha', t: 'hecha' }
                    const coach = Array.isArray(c.staff) ? c.staff[0] : c.staff
                    const suc = Array.isArray(c.sucursales) ? c.sucursales[0] : c.sucursales
                    const pendiente = faltaAlgo(c.id)
                    return (
                      <label key={c.id} className={`flex items-start gap-3 border-b border-gray-50 px-6 py-2.5 ${pendiente && !corriendo ? 'cursor-pointer hover:bg-gray-50' : ''}`}>
                        <input type="checkbox" checked={pendiente && elegidas.has(c.id)} disabled={!pendiente || corriendo} onChange={() => alternar(c.id)} className="mt-1 h-4 w-4 accent-gray-900" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-black text-gray-900">{(c.nombre_clase || '').trim()}</p>
                          <p className="truncate text-xs text-gray-500">{hora(c.horario)}{coach ? ` · ${coach.nombre} ${coach.primer_apellido || ''}` : ''}{!sucursalId && suc?.nombre ? ` · ${suc.nombre}` : ''}</p>
                          {e.motivo && <p className="mt-0.5 break-words text-[11px] font-medium text-rose-600">{e.motivo}</p>}
                        </div>
                        <div className="flex shrink-0 items-center gap-1 pt-0.5">
                          <Chip nombre="Wellhub" letra="W" color={CANALES.wellhub.color} est={e.w} />
                          <Chip nombre="TotalPass" letra="T" color={CANALES.totalpass.color} est={e.t} />
                        </div>
                      </label>
                    )
                  })}
                </div>
              ))}
            </>
          )}
        </div>

        <div className="space-y-2 border-t border-gray-100 px-6 py-4">
          {corriendo && (
            <div>
              <div className="h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full transition-all" style={{ width: `${progreso.total ? (progreso.hechas / progreso.total) * 100 : 0}%`, background: NEGRO }} /></div>
              <p className="mt-1 text-xs text-gray-500">Publicando {progreso.hechas} de {progreso.total}… no cierres esta ventana.</p>
            </div>
          )}
          {!corriendo && (publicadas > 0 || fallidas > 0) && (
            <p className="text-xs font-bold text-gray-600">
              {publicadas > 0 && <span className="text-emerald-600">{publicadas} {publicadas === 1 ? 'clase publicada' : 'clases publicadas'}</span>}
              {publicadas > 0 && fallidas > 0 && ' · '}
              {fallidas > 0 && <span className="text-rose-600">{fallidas} con error (puedes reintentarlas)</span>}
            </p>
          )}
          {confirmar ? (
            <div className="flex gap-2">
              <button onClick={() => setConfirmar(false)} className="flex-1 rounded-xl border border-gray-200 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50">Volver</button>
              <button onClick={publicarSeleccion} className="flex flex-[1.6] items-center justify-center gap-2 rounded-xl py-3 text-sm font-black text-white hover:brightness-125" style={{ background: NEGRO }}>
                <Rocket size={15} /> Sí, publicar {aPublicar.length} {aPublicar.length === 1 ? 'clase' : 'clases'}
              </button>
            </div>
          ) : (
            <button onClick={() => setConfirmar(true)} disabled={corriendo || aPublicar.length === 0}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-black text-white transition hover:brightness-125 disabled:opacity-40" style={{ background: NEGRO }}>
              {corriendo ? <><Loader2 size={15} className="animate-spin" /> Publicando…</> : <><Rocket size={15} /> Publicar {aPublicar.length} {aPublicar.length === 1 ? 'clase seleccionada' : 'clases seleccionadas'}</>}
            </button>
          )}
          <p className="text-[11px] text-gray-400">Se publican en Wellhub y TotalPass solo donde falten. Los lugares apartados (Fitpass y reserva directa) ya salen ocupados.</p>
        </div>
      </div>
    </>
  )
}
