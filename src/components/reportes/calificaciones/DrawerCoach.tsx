'use client'
// src/components/reportes/calificaciones/DrawerCoach.tsx — detalle de un coach en el reporte de Calificaciones:
// promedio, lugar en el ranking, cómo lo califican, por tipo de clase (contra Navy), tendencia semanal, comentarios y bajas por atender.
import { useCallback, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X } from 'lucide-react'
import {
  NEGRO, Avatar, Calif, DetalleCoach, Distribucion, Estrellas, FiltroPanel, TarjetaBaja, TarjetaComentario, anchoCalif, calif, pedirCoach,
} from './comun'

type Tab = 'comentarios' | 'bajas' | 'clases' | 'tendencia'

export default function DrawerCoach({ staffId, filtro, tipo, onClose, onCliente, onCambio }: {
  staffId: string | null; filtro: FiltroPanel; tipo?: string | null   // tipo: si se abrió desde "Por tipo de clase", se resalta
  onClose: () => void; onCliente: (id: string) => void; onCambio: () => void
}) {
  const [datos, setDatos] = useState<DetalleCoach | null>(null)
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<Tab>('comentarios')

  const cargar = useCallback(async (fresco = false) => {
    if (!staffId) return
    setCargando(true); setError('')
    try { setDatos(await pedirCoach(staffId, filtro, fresco)) }
    catch (e: any) { setError(e.message || 'No se pudo cargar el coach.') }
    finally { setCargando(false) }
  }, [staffId, filtro])

  useEffect(() => { setDatos(null); setTab(tipo ? 'clases' : 'comentarios'); cargar() }, [cargar]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!staffId) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [staffId, onClose])

  const cambiarResena = (c: Calif) => {
    setDatos(d => d && {
      ...d,
      resenas: d.resenas.map(x => x.id === c.id ? c : x),
      resumen: { ...d.resumen, bajas_sin_atender: d.resenas.map(x => x.id === c.id ? c : x).filter(x => x.rating <= 2 && !x.atendida_at).length },
    })
    onCambio()
  }

  const R = datos?.resumen
  const coach = datos?.coach
  const diff = R?.promedio != null && R?.navy != null ? Math.round((Number(R.promedio) - Number(R.navy)) * 100) / 100 : null
  const total = R?.total || 0
  const pct5 = total ? Math.round((Number(R!.dist[4]) / total) * 100) : 0
  const [soloTipo, setSoloTipo] = useState<string | null>(null)
  useEffect(() => { setSoloTipo(tipo || null) }, [staffId, tipo])
  const deTipo = (r: Calif) => !soloTipo || (r.tipo || r.clase || '') === soloTipo
  const comentarios = (datos?.resenas || []).filter(r => r.comentario && deTipo(r))
  const bajas = (datos?.resenas || []).filter(r => r.rating <= 2)

  const TABS: [Tab, string][] = [
    ['comentarios', `Comentarios${R ? ` · ${R.comentarios}` : ''}`],
    ['bajas', `Bajas${R ? ` · ${R.bajas}` : ''}`],
    ['clases', 'Por tipo de clase'],
    ['tendencia', 'Tendencia'],
  ]

  return (
    <AnimatePresence>
      {staffId && (
        <div className="fixed inset-0 z-50">
          <motion.div className="absolute inset-0 bg-gray-900/35 backdrop-blur-[2px]" onClick={onClose}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
          <motion.aside role="dialog" aria-label="Detalle del coach"
            className="absolute bottom-3 right-3 top-3 flex w-[min(580px,calc(100vw-24px))] flex-col overflow-hidden rounded-[28px] bg-gray-50 shadow-[0_30px_80px_-20px_rgba(0,0,0,.45)]"
            initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}>

            {/* Encabezado */}
            <div className="shrink-0 px-6 pb-5 pt-5 text-white" style={{ background: NEGRO }}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-extrabold uppercase tracking-[1.4px] text-white/50">
                  Coach{R?.pos ? ` · #${R.pos} de ${R.de}` : R && total < 10 ? ' · menos de 10 calificaciones, fuera del ranking' : ''}
                </span>
                <button onClick={onClose} aria-label="Cerrar" className="grid h-8 w-8 place-items-center rounded-xl bg-white/10 transition hover:bg-white/20"><X size={16} /></button>
              </div>
              {!datos && cargando && <div className="mt-4 h-24 animate-pulse rounded-2xl bg-white/10" />}
              {coach && R && (
                <>
                  <div className="mt-3.5 flex items-center gap-3">
                    <Avatar nombre={coach.nombre} foto={coach.foto} size={56} claro />
                    <div className="min-w-0">
                      <h2 className="truncate text-[22px] font-black">{coach.nombre}</h2>
                      <p className="truncate text-[13px] text-white/60">{[coach.sucursal, coach.clases].filter(Boolean).join(' · ')}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex flex-wrap items-baseline gap-3">
                    <span className="text-[44px] font-black leading-none tracking-[-1.5px] tabular-nums">{calif(R.promedio)}</span>
                    <Estrellas v={R.promedio} size={20} />
                    <span className="text-[13px] text-white/60">{total.toLocaleString('es-MX')} {total === 1 ? 'calificación' : 'calificaciones'}</span>
                  </div>
                </>
              )}
            </div>

            <div className="flex-1 overflow-y-auto">
              {error && <p className="m-4 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error} <button onClick={() => cargar(true)} className="font-bold underline">Reintentar</button></p>}

              {R && (
                <>
                  {/* 4 datos */}
                  <div className="grid grid-cols-4 gap-2 px-4 pt-4">
                    {([
                      ['5 estrellas', `${pct5}%`, ''],
                      ['Bajas (1-2★)', String(R.bajas), R.bajas ? 'text-red-700' : ''],
                      ['Comentarios', String(R.comentarios), ''],
                      ['vs Navy', diff == null ? '—' : `${diff > 0 ? '+' : diff < 0 ? '−' : ''}${Math.abs(diff).toFixed(2)}`, diff == null ? '' : diff < 0 ? 'text-amber-700' : 'text-green-700'],
                    ] as [string, string, string][]).map(([t, v, c]) => (
                      <div key={t} className="rounded-2xl border border-gray-200 bg-white px-3 py-2.5">
                        <p className="truncate text-[11px] text-gray-500">{t}</p>
                        <p className={`mt-0.5 text-lg font-black tabular-nums ${c || 'text-gray-900'}`}>{v}</p>
                      </div>
                    ))}
                  </div>

                  {/* Pestañas */}
                  <div className="flex gap-1 overflow-x-auto px-4 pt-4">
                    {TABS.map(([k, l]) => (
                      <button key={k} onClick={() => setTab(k)}
                        className={`relative shrink-0 rounded-xl px-3 py-2 text-[13px] font-bold transition-colors ${tab === k ? 'text-white' : 'text-gray-500 hover:text-gray-900'}`}>
                        {tab === k && <motion.span layoutId="tab-coach-calif" className="absolute inset-0 rounded-xl" style={{ background: NEGRO }}
                          transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                        <span className="relative">{l}</span>
                      </button>
                    ))}
                  </div>

                  <div className={`space-y-2.5 p-4 transition-opacity ${cargando ? 'opacity-60' : ''}`}>
                    {tab === 'comentarios' && (
                      <>
                        <div className="rounded-2xl border border-gray-200 bg-white p-4">
                          <p className="mb-1.5 text-[13px] font-extrabold text-gray-900">Cómo lo califican</p>
                          <Distribucion dist={R.dist} />
                        </div>
                        {soloTipo && (
                          <button onClick={() => setSoloTipo(null)} className="flex items-center gap-1 rounded-full bg-gray-900 px-2.5 py-1 text-[11px] font-bold text-white">
                            Solo {soloTipo} <X size={12} />
                          </button>
                        )}
                        <div className="rounded-2xl border border-gray-200 bg-white px-4 py-1">
                          {comentarios.length
                            ? comentarios.map(c => <TarjetaComentario key={c.id} c={c} mostrarCoach={false} />)
                            : <p className="py-8 text-center text-sm text-gray-400">{soloTipo ? `Sin comentarios en ${soloTipo} en este periodo.` : 'Nadie le ha dejado comentario en este periodo.'}</p>}
                        </div>
                      </>
                    )}

                    {tab === 'bajas' && (
                      bajas.length
                        ? bajas.map(c => <TarjetaBaja key={c.id} c={c} mostrarCoach={false} onCliente={onCliente} onCambio={cambiarResena} />)
                        : <div className="rounded-2xl border border-gray-200 bg-white py-10 text-center">
                            <p className="text-sm font-bold text-gray-900">Sin calificaciones bajas</p>
                            <p className="mt-1 text-xs text-gray-500">Nadie le puso 1 o 2 estrellas en este periodo.</p>
                          </div>
                    )}

                    {tab === 'clases' && (
                      <div className="rounded-2xl border border-gray-200 bg-white px-4 pb-3 pt-1">
                        <p className="py-2.5 text-[13px] font-extrabold text-gray-900">Cómo le va en cada tipo de clase</p>
                        {datos!.por_clase.map(x => {
                          const d = x.navy != null ? Math.round((Number(x.promedio) - Number(x.navy)) * 100) / 100 : null
                          const marcado = !!tipo && x.clase === tipo
                          return (
                            <button key={x.clase} type="button" onClick={() => { setSoloTipo(x.clase); setTab('comentarios') }}
                              title={`Ver los comentarios de ${x.clase}`}
                              className={`block w-full border-t border-gray-100 py-2.5 text-left transition hover:bg-gray-50 ${marcado ? '-mx-2.5 w-[calc(100%+20px)] rounded-xl border-transparent bg-amber-50 px-2.5' : ''}`}>
                              <span className="flex items-center justify-between gap-3 text-[13px]">
                                <span className="min-w-0 truncate font-bold text-gray-900">
                                  {x.clase}
                                  {x.bajas > 0 && <span className="ml-2 rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-extrabold text-red-800">{x.bajas} baja{x.bajas > 1 ? 's' : ''}</span>}
                                </span>
                                <span className="shrink-0"><b className="tabular-nums">{calif(x.promedio)}</b> <span className="text-xs text-gray-400">{x.total} calif.</span></span>
                              </span>
                              <span className="relative mt-2 block h-2.5 rounded-full bg-gray-100">
                                <motion.span className="block h-2.5 rounded-full" style={{ background: d != null && d < 0 ? '#F59E0B' : NEGRO }}
                                  initial={{ width: 0 }} animate={{ width: `${anchoCalif(x.promedio)}%` }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
                                {x.navy != null && <span className="absolute -bottom-1 -top-1 border-l-2 border-dashed border-amber-500" style={{ left: `${anchoCalif(x.navy)}%` }} />}
                              </span>
                              {d != null && (
                                <span className={`mt-1.5 block text-xs font-bold ${d < 0 ? 'text-amber-700' : 'text-green-700'}`}>
                                  {d >= 0 ? '+' : '−'}{Math.abs(d).toFixed(2)} vs Navy en {x.clase} ({calif(x.navy)})
                                </span>
                              )}
                            </button>
                          )
                        })}
                        <p className="mt-2 text-[11px] text-gray-400">La línea punteada es el promedio de Navy en ese tipo de clase; en amarillo, donde va abajo. Clic en un tipo para ver sus comentarios.</p>
                      </div>
                    )}

                    {tab === 'tendencia' && <Tendencia puntos={datos!.tendencia} navy={R.navy} />}
                  </div>
                </>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  )
}

/** Promedio semana por semana (columnas), con la línea del promedio Navy */
function Tendencia({ puntos, navy }: { puntos: DetalleCoach['tendencia']; navy: number | null }) {
  if (!puntos.length) return <p className="rounded-2xl border border-gray-200 bg-white py-10 text-center text-sm text-gray-400">Sin calificaciones en este periodo.</p>
  // Casi todo está entre 4 y 5: la escala arranca un poco abajo del mínimo para que se noten las diferencias
  const min = Math.max(0, Math.min(...puntos.map(p => Number(p.promedio)), Number(navy ?? 5)) - 0.3)
  const alto = (v: number) => ((v - min) / (5 - min)) * 100
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-4">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-extrabold text-gray-900">Promedio por semana</p>
        {navy != null && <span className="flex items-center gap-1.5 text-[11px] text-gray-500"><i className="inline-block h-0 w-4 border-t-2 border-dashed border-amber-400" /> Navy {calif(navy)}</span>}
      </div>
      <div className="relative mt-4 flex h-44 items-end gap-2">
        {navy != null && <div className="pointer-events-none absolute inset-x-0 border-t-2 border-dashed border-amber-400/80" style={{ bottom: `${alto(Number(navy))}%` }} />}
        {puntos.map((p, i) => (
          <div key={p.semana} className="group relative flex h-full flex-1 flex-col items-center justify-end">
            <span className="mb-1 text-[11px] font-bold tabular-nums text-gray-700">{calif(p.promedio)}</span>
            <motion.div className="w-full max-w-[44px] rounded-t-lg" style={{ background: Number(p.promedio) < Number(navy ?? 0) ? '#9CA3AF' : NEGRO }}
              initial={{ height: 0 }} animate={{ height: `${Math.max(4, alto(Number(p.promedio)))}%` }}
              transition={{ duration: 0.6, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }} />
            <span className="pointer-events-none absolute -top-7 hidden whitespace-nowrap rounded-lg bg-gray-900 px-2 py-1 text-[11px] text-white group-hover:block">
              {p.total} {p.total === 1 ? 'calificación' : 'calificaciones'}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-2">
        {puntos.map(p => (
          <span key={p.semana} className="flex-1 text-center text-[10px] text-gray-400">
            {new Date(`${p.semana}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-gray-400">Cada columna es una semana (empieza en lunes). En gris, las semanas abajo del promedio Navy.</p>
    </div>
  )
}