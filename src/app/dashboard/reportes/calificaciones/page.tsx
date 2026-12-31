'use client'
// src/app/dashboard/reportes/calificaciones/page.tsx — Calificaciones de clases y coaches (pantalla propia).
// Resumen con promedio exacto, cómo califican (clic para filtrar), coaches en tarjetas (clic → detalle), por tipo de clase,
// calificaciones bajas por atender, comentarios recientes y la tabla completa con descarga en Excel / CSV.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { AlertTriangle, ArrowRight, CheckCircle2, X } from 'lucide-react'
import { useSucursal } from '@/context/SucursalContext'
import { useAuth } from '@/context/AuthContext'
import DrawerCliente from '@/components/clientes/drawer/DrawerCliente'
import { REPORTES_CFG, Reporte, FiltrosReporte, descargarReporte, pedirReporte, reporteRapido, fechaHoraCorta, rangoTexto } from '@/lib/reportes'
import { Aviso, BarraFiltros, Encabezado, Entrada, Fila, Filtro, Paginacion, usePeriodo, useUltimo, RESORTE } from '@/components/reportes/ReporteUI'
import {
  NEGRO, Avatar, Calif, CoachFila, Distribucion, Estrellas, FiltroPanel, MiniDist, Panel, TarjetaBaja, TarjetaComentario, calif, pedirPanel,
} from '@/components/reportes/calificaciones/comun'
import DrawerCoach from '@/components/reportes/calificaciones/DrawerCoach'
import PorTipo from '@/components/reportes/calificaciones/PorTipo'

const ID = 'calificaciones'
type Orden = 'mejor' | 'mas' | 'bajas'

export default function CalificacionesPage() {
  const cfg = REPORTES_CFG[ID]
  const { sucursalId, sucursalActiva } = useSucursal()
  const { staff } = useAuth()
  const sucursalNombre = sucursalActiva?.nombre || 'Todas las sucursales'
  const quien = staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined
  const P = usePeriodo()

  // Panel
  const [panel, setPanel] = useState<Panel | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [estrellas, setEstrellas] = useState<number | null>(null)
  const [orden, setOrden] = useState<Orden>('mejor')
  const [todos, setTodos] = useState(false)
  const [vistaBajas, setVistaBajas] = useState<'pendientes' | 'todas'>('pendientes')
  const [masBajas, setMasBajas] = useState(false)
  const [feed, setFeed] = useState<'todos' | '5' | 'menos'>('todos')
  const [masComentarios, setMasComentarios] = useState(false)
  const [coach, setCoach] = useState<string | null>(null)
  const [coachTipo, setCoachTipo] = useState<string | null>(null)   // si se abrió desde "Por tipo de clase"
  const abrirCoach = (id: string, tipo?: string) => { setCoachTipo(tipo || null); setCoach(id) }
  const [cliente, setCliente] = useState<string | null>(null)
  const ultPanel = useUltimo()
  const refBajas = useRef<HTMLDivElement>(null)
  const refTabla = useRef<HTMLDivElement>(null)

  // Tabla
  const [tabla, setTabla] = useState<Reporte | null>(null)
  const [cargandoTabla, setCargandoTabla] = useState(true)
  const [offset, setOffset] = useState(0)
  const [descargando, setDescargando] = useState<'' | 'xlsx' | 'csv'>('')
  const ultTabla = useUltimo()

  const fp: FiltroPanel = useMemo(() => ({ desde: P.desde, hasta: P.hasta, sucursalId }), [P.desde, P.hasta, sucursalId])
  const ft: FiltrosReporte = useMemo(() => ({
    desde: P.desde, hasta: P.hasta, sucursalId, q: P.q, filtro: (estrellas ? { estrellas: `${estrellas} ★` } : {}) as Record<string, string>,
  }), [P.desde, P.hasta, sucursalId, P.q, estrellas])
  useEffect(() => { setOffset(0) }, [ft])

  const cargarPanel = useCallback(async (fresco = false, silencioso = false) => {
    if (P.fechasMal) return
    const n = ultPanel.nuevo()
    if (!silencioso) setCargando(true)
    setError('')
    try {
      const r = await pedirPanel(fp, fresco)
      if (ultPanel.vigente(n)) setPanel(r)
    } catch (e: any) {
      if (ultPanel.vigente(n)) setError(e.message || 'No se pudo cargar el reporte.')
    } finally {
      if (ultPanel.vigente(n)) setCargando(false)
    }
  }, [fp, P.fechasMal]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargarPanel() }, [cargarPanel])

  const cargarTabla = useCallback(async (fresco = false) => {
    if (P.fechasMal) return
    const n = ultTabla.nuevo()
    setCargandoTabla(true)
    try {
      const r = await reporteRapido(ID, ft, offset, fresco)
      if (ultTabla.vigente(n)) setTabla(r)
    } catch (e: any) {
      if (ultTabla.vigente(n)) setError(e.message || 'No se pudo cargar la tabla.')
    } finally {
      if (ultTabla.vigente(n)) setCargandoTabla(false)
    }
  }, [ft, offset, P.fechasMal]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargarTabla() }, [cargarTabla])

  const descargar = async (formato: 'xlsx' | 'csv') => {
    if (descargando || P.fechasMal) return
    setDescargando(formato)
    try { await descargarReporte(cfg, await pedirReporte(ID, ft, 0, true), ft, sucursalNombre, formato, quien) }
    catch (e: any) { setError(e.message || 'No se pudo descargar.') }
    finally { setDescargando('') }
  }

  // Una baja atendida (o deshecha) desde la lista: se actualiza al momento, sin recargar todo
  const cambiarBaja = (c: Calif) => setPanel(p => {
    if (!p) return p
    const bajas = p.bajas.map(x => x.id === c.id ? c : x)
    return { ...p, bajas, resumen: { ...p.resumen, bajas_sin_atender: bajas.filter(x => !x.atendida_at).length } }
  })
  const elegirEstrellas = (e: number | null) => {
    setEstrellas(e)
    if (e != null) setTimeout(() => refTabla.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 150)
  }

  const R = panel?.resumen
  const delta = R?.promedio != null && R?.ant_promedio != null && R.ant_total >= 10
    ? Math.round((Number(R.promedio) - Number(R.ant_promedio)) * 100) / 100 : null

  // Coaches: orden y búsqueda
  const coaches = useMemo(() => {
    const q = P.q.trim().toLowerCase()
    let xs = [...(panel?.coaches || [])].filter(c => !q || c.nombre.toLowerCase().includes(q))
    if (orden === 'mejor') xs.sort((a, b) => (a.pos ?? 9999) - (b.pos ?? 9999) || Number(b.promedio) - Number(a.promedio) || b.total - a.total)
    if (orden === 'mas') xs.sort((a, b) => b.total - a.total)
    if (orden === 'bajas') xs = xs.filter(c => c.bajas > 0).sort((a, b) => b.bajas - a.bajas || Number(a.promedio) - Number(b.promedio))
    return xs
  }, [panel, orden, P.q])
  const coachesVisibles = todos ? coaches : coaches.slice(0, 8)

  const bajas = (panel?.bajas || []).filter(b => vistaBajas === 'todas' || !b.atendida_at)
  const comentarios = (panel?.comentarios || []).filter(c =>
    (estrellas == null || c.rating === estrellas) && (feed === 'todos' || (feed === '5' ? c.rating === 5 : c.rating < 5)))

  return (
    <div className="mx-auto max-w-[1180px] space-y-[18px]">
      <Encabezado titulo="Calificaciones" descripcion="Lo que califican los clientes en la app después de su clase" sucursal={sucursalNombre}
        cargando={cargando || cargandoTabla} onActualizar={() => { cargarPanel(true); cargarTabla(true) }}
        onDescargar={descargar} descargando={descargando} puedeDescargar={!!tabla?.total} />

      <BarraFiltros id={ID} atajo={P.atajo} desde={P.desde} hasta={P.hasta} onAtajo={P.elegirAtajo} onDesde={P.setDesde} onHasta={P.setHasta}
        texto={P.texto} onTexto={P.setTexto} buscar={cfg.buscar}>
        <Filtro etiqueta="Estrellas" valor={estrellas ? String(estrellas) : ''} onChange={v => setEstrellas(v ? Number(v) : null)}
          opciones={[5, 4, 3, 2, 1].map(e => ({ v: String(e), l: `${e} ★` }))} />
      </BarraFiltros>

      <Aviso texto={P.fechasMal || error} onReintentar={error ? () => { cargarPanel(true); cargarTabla(true) } : undefined} />

      {/* ── Resumen ── */}
      <div className={`grid gap-3.5 lg:grid-cols-[1fr_1.3fr_.9fr] transition-opacity ${cargando && panel ? 'opacity-60' : ''}`}>
        {!R ? [0, 1, 2].map(i => <div key={i} className="h-[214px] animate-pulse rounded-[20px] bg-gray-100" />) : (
          <>
            <Entrada i={2}>
              <div className="h-full rounded-[20px] p-[22px] text-white" style={{ background: NEGRO }}>
                <p className="text-[10px] font-extrabold uppercase tracking-[1.4px] text-white/50">Promedio Navy</p>
                <div className="mt-2.5 flex flex-wrap items-baseline gap-3">
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.span key={String(R.promedio)} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }}
                      className="text-[52px] font-black leading-none tracking-[-2px] tabular-nums">{calif(R.promedio)}</motion.span>
                  </AnimatePresence>
                  <Estrellas v={R.promedio} size={22} />
                </div>
                <p className="mt-2 text-[13px] text-white/60">
                  {R.total.toLocaleString('es-MX')} {R.total === 1 ? 'calificación' : 'calificaciones'} de {R.coaches} {R.coaches === 1 ? 'coach' : 'coaches'}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {delta != null && (
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${delta >= 0 ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-300'}`}
                      title={`Periodo anterior: ${rangoTexto(panel!.periodo.ant_desde, panel!.periodo.ant_hasta)} · ${calif(R.ant_promedio)}`}>
                      {delta >= 0 ? '↑' : '↓'} {Math.abs(delta).toFixed(2)} vs periodo anterior
                    </span>
                  )}
                  <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-slate-300">{R.comentarios.toLocaleString('es-MX')} con comentario</span>
                </div>
              </div>
            </Entrada>

            <Entrada i={3}>
              <div className="h-full rounded-[20px] p-[22px] text-white" style={{ background: NEGRO }}>
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-extrabold uppercase tracking-[1.4px] text-white/50">Cómo califican</p>
                  <span className="text-[11px] text-white/45">{estrellas ? <button onClick={() => setEstrellas(null)} className="font-bold text-white/80 hover:text-white">Quitar filtro ✕</button> : 'Clic en una barra para filtrar'}</span>
                </div>
                <div className="mt-2.5"><Distribucion dist={R.dist} oscuro activo={estrellas} onElegir={elegirEstrellas} /></div>
              </div>
            </Entrada>

            <Entrada i={4}>
              {R.bajas > 0 ? (
                <div className="flex h-full flex-col rounded-[20px] border border-red-200 bg-red-50 p-5">
                  <p className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[1.4px] text-red-700"><AlertTriangle size={12} /> Requieren atención</p>
                  <p className="mt-1.5 text-[44px] font-black leading-none tracking-tight text-red-800 tabular-nums">{R.bajas}</p>
                  <p className="mt-1 text-[13px] text-red-800">
                    {R.bajas === 1 ? 'calificación' : 'calificaciones'} de 1 o 2 ★ · {R.bajas_sin_atender ? `${R.bajas_sin_atender} sin atender` : 'todas atendidas'}
                  </p>
                  <button onClick={() => { setVistaBajas(R.bajas_sin_atender ? 'pendientes' : 'todas'); refBajas.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
                    className="mt-auto flex w-fit items-center gap-1.5 rounded-xl border border-red-300 bg-white px-3.5 py-2 text-[13px] font-bold text-red-800 transition hover:border-red-500">
                    Ver y atender <ArrowRight size={14} />
                  </button>
                </div>
              ) : (
                <div className="flex h-full flex-col justify-center rounded-[20px] border border-green-200 bg-green-50 p-5">
                  <CheckCircle2 size={28} className="text-green-700" />
                  <p className="mt-2 text-[15px] font-extrabold text-green-900">Sin calificaciones bajas</p>
                  <p className="mt-0.5 text-[13px] text-green-800">Nadie puso 1 o 2 estrellas en este periodo.</p>
                </div>
              )}
            </Entrada>
          </>
        )}
      </div>

      {/* ── Coaches ── */}
      <Entrada i={5}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-baseline gap-3">
            <h2 className="text-lg font-black text-gray-900">Coaches</h2>
            <span className="text-xs text-gray-500">Clic en un coach para ver sus comentarios y calificaciones</span>
          </div>
          <div className="flex gap-0.5">
            {([['mejor', 'Mejor calificados'], ['mas', 'Más calificaciones'], ['bajas', 'Con bajas']] as [Orden, string][]).map(([k, l]) => (
              <button key={k} onClick={() => setOrden(k)}
                className={`relative rounded-xl px-3 py-2 text-[13px] font-bold transition-colors ${orden === k ? 'text-white' : 'text-gray-500 hover:text-gray-900'}`}>
                {orden === k && <motion.span layoutId="orden-coaches" className="absolute inset-0 rounded-xl" style={{ background: NEGRO }} transition={RESORTE} />}
                <span className="relative">{l}</span>
              </button>
            ))}
          </div>
        </div>

        <motion.div layout className={`mt-3 grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4 transition-opacity ${cargando && panel ? 'opacity-60' : ''}`}>
          {!panel && [0, 1, 2, 3, 4, 5, 6, 7].map(i => <div key={i} className="h-[178px] animate-pulse rounded-[18px] bg-gray-100" />)}
          <AnimatePresence mode="popLayout">
            {coachesVisibles.map((c, i) => <TarjetaCoach key={c.id} c={c} i={i} onClick={() => abrirCoach(c.id)} />)}
          </AnimatePresence>
        </motion.div>
        {panel && !coaches.length && (
          <p className="mt-3 rounded-[18px] border border-gray-200 bg-white py-10 text-center text-sm text-gray-400">
            {orden === 'bajas' ? 'Ningún coach tiene calificaciones bajas en este periodo.' : P.q ? 'Ningún coach coincide con la búsqueda.' : cfg.vacio}
          </p>
        )}
        {panel && coaches.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
            <span>El ranking solo cuenta coaches con 10 calificaciones o más.</span>
            {coaches.length > 8 && (
              <button onClick={() => setTodos(t => !t)} className="font-bold text-gray-900 hover:underline">
                {todos ? 'Ver menos' : `Ver todos (${coaches.length}) →`}
              </button>
            )}
          </div>
        )}
      </Entrada>

      {/* ── Por tipo de clase ── */}
      {panel && panel.tipos?.length > 0 && (
        <Entrada i={6} className={`transition-opacity ${cargando ? 'opacity-60' : ''}`}>
          <PorTipo panel={panel} onCoach={abrirCoach} />
        </Entrada>
      )}

      {/* ── Bajas y comentarios ── */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <Entrada i={6}>
          <div ref={refBajas} className="h-full scroll-mt-4 rounded-[18px] border border-gray-200 bg-white p-[18px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-black text-gray-900">Calificaciones bajas</h3>
              <div className="flex gap-1">
                {([['pendientes', `Sin atender${R ? ` · ${R.bajas_sin_atender}` : ''}`], ['todas', `Todas${R ? ` · ${R.bajas}` : ''}`]] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setVistaBajas(k)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${vistaBajas === k ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{l}</button>
                ))}
              </div>
            </div>
            <div className="mt-3 space-y-2.5">
              {!panel && <div className="h-32 animate-pulse rounded-2xl bg-gray-100" />}
              <AnimatePresence initial={false}>
                {(masBajas ? bajas : bajas.slice(0, 5)).map(b => (
                  <motion.div key={b.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                    <TarjetaBaja c={b} onCliente={setCliente} onCambio={cambiarBaja} />
                  </motion.div>
                ))}
              </AnimatePresence>
              {panel && !bajas.length && (
                <div className="py-10 text-center">
                  <CheckCircle2 size={26} className="mx-auto text-green-600" />
                  <p className="mt-2 text-sm font-bold text-gray-900">{vistaBajas === 'pendientes' && R?.bajas ? 'Todas están atendidas' : 'Sin calificaciones bajas'}</p>
                  <p className="mt-0.5 text-xs text-gray-500">{vistaBajas === 'pendientes' && R?.bajas ? 'Cambia a "Todas" para ver el seguimiento que se les dio.' : 'Nadie puso 1 o 2 estrellas en este periodo.'}</p>
                </div>
              )}
              {bajas.length > 5 && (
                <button onClick={() => setMasBajas(m => !m)} className="w-full rounded-xl py-2 text-xs font-bold text-gray-600 hover:bg-gray-50 hover:text-gray-900">
                  {masBajas ? 'Ver menos' : `Ver las ${bajas.length}`}
                </button>
              )}
            </div>
          </div>
        </Entrada>

        <Entrada i={7}>
          <div className="h-full rounded-[18px] border border-gray-200 bg-white p-[18px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[15px] font-black text-gray-900">
                Comentarios recientes{estrellas && <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">solo {estrellas}★</span>}
              </h3>
              <div className="flex gap-1">
                {([['todos', 'Todos'], ['5', '5★'], ['menos', '4★ o menos']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setFeed(k)}
                    className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${feed === k ? 'bg-gray-900 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>{l}</button>
                ))}
              </div>
            </div>
            <div className="mt-1">
              {!panel && <div className="mt-2 h-32 animate-pulse rounded-2xl bg-gray-100" />}
              {(masComentarios ? comentarios : comentarios.slice(0, 7)).map(c => <TarjetaComentario key={c.id} c={c} onCoach={id => abrirCoach(id)} />)}
              {panel && !comentarios.length && <p className="py-10 text-center text-sm text-gray-400">No hay comentarios con ese filtro en este periodo.</p>}
              {comentarios.length > 7 && (
                <button onClick={() => setMasComentarios(m => !m)} className="mt-1 w-full rounded-xl py-2 text-xs font-bold text-gray-600 hover:bg-gray-50 hover:text-gray-900">
                  {masComentarios ? 'Ver menos' : `Ver los ${comentarios.length} más recientes`}
                </button>
              )}
            </div>
          </div>
        </Entrada>
      </div>

      {/* ── Todas las calificaciones ── */}
      <div ref={refTabla} className="scroll-mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg font-black text-gray-900">Todas las calificaciones</h2>
          {estrellas && (
            <button onClick={() => setEstrellas(null)} className="flex items-center gap-1 rounded-full bg-gray-900 px-2.5 py-1 text-[11px] font-bold text-white">
              Solo {estrellas} ★ <X size={12} />
            </button>
          )}
          <span className="text-xs text-gray-500">El Excel lleva todas las del periodo con los mismos filtros.</span>
        </div>
        <Entrada i={8} className={`overflow-hidden rounded-[18px] border border-gray-200 bg-white transition-opacity ${cargandoTabla && tabla ? 'opacity-60' : ''}`}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-[13px]">
              <thead>
                <tr className="bg-gray-50 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
                  <th scope="col" className="w-[12%] px-3.5 py-2.5">Calificó</th>
                  <th scope="col" className="w-[19%] px-3.5 py-2.5">Cliente</th>
                  <th scope="col" className="w-[21%] px-3.5 py-2.5">Clase</th>
                  <th scope="col" className="w-[11%] px-3.5 py-2.5">Estrellas</th>
                  <th scope="col" className="px-3.5 py-2.5">Comentario</th>
                </tr>
              </thead>
              <tbody key={`${offset}-${tabla?.total ?? 0}`}>
                {!tabla && cargandoTabla && Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-t border-gray-100"><td colSpan={5} className="px-3.5 py-3"><div className="h-4 animate-pulse rounded bg-gray-100" /></td></tr>
                ))}
                {tabla && !tabla.filas.length && (
                  <tr><td colSpan={5} className="px-4 py-14 text-center text-sm text-gray-400">{P.q || estrellas ? 'Nada coincide con esos filtros.' : cfg.vacio}</td></tr>
                )}
                {tabla?.filas.map((f, i) => (
                  <Fila key={i} i={i}>
                    <td className="px-3.5 py-2.5"><span className="whitespace-nowrap text-gray-600">{f.fecha ? fechaHoraCorta(String(f.fecha)) : '—'}</span></td>
                    <td className="px-3.5 py-2.5">
                      {f.cliente_id
                        ? <button onClick={() => setCliente(f.cliente_id)} className="block max-w-full truncate text-left font-bold text-gray-900 hover:underline">{f.cliente || 'Sin nombre'}</button>
                        : <span className="block truncate font-bold text-gray-700">{f.cliente || 'Sin cliente'}</span>}
                      {f.sucursal && <span className="block truncate text-xs text-gray-500">{f.sucursal}</span>}
                    </td>
                    <td className="px-3.5 py-2.5 font-bold">
                      <span className="block truncate">{f.clase ?? '—'}</span>
                      {f.coach && <span className="block truncate text-xs font-normal text-gray-500">{f.coach}</span>}
                    </td>
                    <td className="px-3.5 py-2.5">
                      {f.estrellas ? <span className={`inline-flex items-center gap-1 ${Number(f.estrellas) <= 2 ? 'rounded-full bg-red-50 px-1.5 py-0.5' : ''}`}>
                        <Estrellas v={Number(f.estrellas)} size={13} /><b className="text-xs tabular-nums text-gray-700">{f.estrellas}</b></span> : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-gray-700"><span className="line-clamp-2">{f.comentario || <span className="text-gray-300">—</span>}</span></td>
                  </Fila>
                ))}
              </tbody>
            </table>
          </div>
        </Entrada>
        {tabla && <Paginacion offset={offset} porPagina={tabla.por_pagina || 50} total={tabla.total} onCambio={setOffset}
          nota={rangoTexto(tabla.periodo.desde, tabla.periodo.hasta)} />}
      </div>

      <DrawerCoach staffId={coach} filtro={fp} tipo={coachTipo} onClose={() => setCoach(null)}
        onCliente={id => { setCoach(null); setCliente(id) }} onCambio={() => cargarPanel(true, true)} />
      {cliente && <DrawerCliente clienteId={cliente} isOpen={!!cliente} onClose={() => setCliente(null)} onEditar={() => {}} />}
    </div>
  )
}

function TarjetaCoach({ c, i, onClick }: { c: CoachFila; i: number; onClick: () => void }) {
  return (
    <motion.button layout type="button" onClick={onClick}
      initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1], delay: Math.min(i, 8) * 0.03 }}
      whileHover={{ y: -3 }} whileTap={{ scale: 0.98 }}
      className="group flex flex-col rounded-[18px] border border-gray-200 bg-white p-4 text-left transition-colors hover:border-gray-900 hover:shadow-[0_18px_40px_-24px_rgba(17,24,39,.45)]">
      <div className="flex w-full items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar nombre={c.nombre} foto={c.foto} />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold text-gray-900">{c.nombre}</p>
            <p className="truncate text-xs text-gray-500">{c.sucursal || '—'}</p>
          </div>
        </div>
        <span className="shrink-0 text-xs font-extrabold text-gray-400" title={c.pos ? 'Lugar en el ranking' : 'Menos de 10 calificaciones: fuera del ranking'}>
          {c.pos ? `#${c.pos}` : '—'}
        </span>
      </div>
      <div className="mt-3.5 flex items-baseline gap-2">
        <span className="text-[26px] font-black leading-none tracking-tight tabular-nums text-gray-900">{calif(c.promedio)}</span>
        <Estrellas v={c.promedio} size={15} />
      </div>
      <div className="mt-2.5 w-full"><MiniDist dist={c.dist} /></div>
      <div className="mt-2.5 flex w-full items-center justify-between gap-2 text-xs">
        <span className="truncate text-gray-500">{c.total} calif. · {c.comentarios} {c.comentarios === 1 ? 'comentario' : 'comentarios'}</span>
        {c.bajas
          ? <span className="shrink-0 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-bold text-red-800">{c.bajas} baja{c.bajas > 1 ? 's' : ''}</span>
          : <span className="shrink-0 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-bold text-green-800">Sin bajas</span>}
      </div>
    </motion.button>
  )
}