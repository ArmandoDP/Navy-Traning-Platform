'use client'
// src/components/reportes/calificaciones/PorTipo.tsx — "Por tipo de clase" en el reporte de Calificaciones:
// ranking de coaches en el tipo elegido (contra el promedio Navy de ese tipo) y tabla de todos (mapa de calor).
import { useEffect, useMemo, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { NEGRO, Avatar, Panel, anchoCalif, calif } from './comun'

const MIN_RANKING = 5          // calificaciones mínimas de un coach en un tipo para entrar al ranking
const colorCelda = (v: number): [string, string] =>
  v >= 4.97 ? [NEGRO, '#fff'] : v >= 4.93 ? ['#4B5563', '#fff'] : v >= 4.85 ? ['#E5E7EB', '#111827'] : ['#FECACA', '#991B1B']

export default function PorTipo({ panel, onCoach }: { panel: Panel; onCoach: (staffId: string, tipo?: string) => void }) {
  const [vista, setVista] = useState<'ranking' | 'tabla'>('ranking')
  const tipos = panel.tipos || []
  const [tipo, setTipo] = useState<string | null>(tipos[0]?.tipo ?? null)
  const [orden, setOrden] = useState<string>('general')
  useEffect(() => { if (!tipos.some(t => t.tipo === tipo)) setTipo(tipos[0]?.tipo ?? null) }, [panel]) // eslint-disable-line react-hooks/exhaustive-deps

  const coachDe = useMemo(() => new Map(panel.coaches.map(c => [c.id, c])), [panel])
  const navyDe = useMemo(() => new Map(tipos.map(t => [t.tipo, t])), [tipos])
  const celda = useMemo(() => {
    const m = new Map<string, Panel['coach_tipo'][number]>()
    for (const x of panel.coach_tipo || []) m.set(`${x.staff_id}|${x.tipo}`, x)
    return m
  }, [panel])

  if (!tipos.length) return null

  // Ranking del tipo elegido
  const navy = tipo ? navyDe.get(tipo) : undefined
  const ranking = (panel.coach_tipo || [])
    .filter(x => x.tipo === tipo && x.total >= MIN_RANKING && coachDe.has(x.staff_id))
    .sort((a, b) => Number(b.promedio) - Number(a.promedio) || b.total - a.total)
  const pocos = (panel.coach_tipo || []).filter(x => x.tipo === tipo && x.total < MIN_RANKING).length
  const abajo = navy ? ranking.filter(x => Number(x.promedio) < Number(navy.promedio)) : []
  const mejor = ranking[0], peor = ranking[ranking.length - 1]

  // Tabla: coaches × tipos
  const filas = [...panel.coaches].sort((a, b) =>
    orden === 'general' ? Number(b.promedio) - Number(a.promedio) || b.total - a.total
      : orden === 'nombre' ? a.nombre.localeCompare(b.nombre)
      : (Number(celda.get(`${b.id}|${orden}`)?.promedio ?? -1) - Number(celda.get(`${a.id}|${orden}`)?.promedio ?? -1)))

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-gray-900">Por tipo de clase</h2>
          <p className="mt-0.5 text-xs text-gray-500">Elige un tipo de clase para ver qué coach va mejor ahí. Clic en un coach para ver cómo le va en cada tipo.</p>
        </div>
        <div className="flex gap-0.5 rounded-xl border border-gray-200 bg-white p-[3px]">
          {([['ranking', 'Ranking'], ['tabla', 'Tabla de todos']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setVista(k)}
              className={`relative rounded-[9px] px-3 py-1.5 text-[13px] font-bold transition-colors ${vista === k ? 'text-white' : 'text-gray-500 hover:text-gray-900'}`}>
              {vista === k && <motion.span layoutId="vista-tipo" className="absolute inset-0 rounded-[9px]" style={{ background: NEGRO }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <span className="relative">{l}</span>
            </button>
          ))}
        </div>
      </div>

      {vista === 'ranking' ? (
        <>
          {/* Tipos */}
          <div className="mt-3.5 flex gap-2 overflow-x-auto pb-1">
            {tipos.map(t => (
              <button key={t.tipo} onClick={() => setTipo(t.tipo)}
                className={`min-w-[128px] shrink-0 rounded-[14px] border-[1.5px] px-3.5 py-2.5 text-left transition ${tipo === t.tipo ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 bg-white hover:border-gray-400'}`}>
                <b className="block truncate text-sm">{t.tipo}</b>
                <span className={`text-xs ${tipo === t.tipo ? 'text-white/70' : 'text-gray-500'}`}>Navy {calif(t.promedio)} · {t.total} calif.</span>
              </button>
            ))}
          </div>

          <div className="mt-3.5 grid gap-3.5 lg:grid-cols-[1.6fr_1fr]">
            {/* Ranking */}
            <div className="rounded-[18px] border border-gray-200 bg-white p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[13px] font-extrabold text-gray-900">Ranking en {tipo} · {ranking.length} {ranking.length === 1 ? 'coach' : 'coaches'}</p>
                <span className="flex items-center gap-1.5 text-[11px] text-gray-500"><i className="inline-block w-3.5 border-t-2 border-dashed border-amber-500" /> promedio Navy en este tipo</span>
              </div>
              <AnimatePresence mode="popLayout" initial={false}>
                {ranking.map((x, i) => {
                  const c = coachDe.get(x.staff_id)!
                  const bajo = navy && Number(x.promedio) < Number(navy.promedio)
                  return (
                    <motion.button key={`${tipo}-${x.staff_id}`} layout type="button" onClick={() => onCoach(x.staff_id, tipo || undefined)}
                      initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.25, delay: Math.min(i, 12) * 0.025 }}
                      className="grid w-full grid-cols-[minmax(0,190px)_1fr_86px] items-center gap-3 rounded-xl px-2 py-1.5 text-left transition hover:bg-gray-50">
                      <span className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-gray-900">
                        <span className="w-6 shrink-0 text-xs text-gray-400">#{i + 1}</span>
                        <Avatar nombre={c.nombre} foto={c.foto} size={28} />
                        <span className="truncate">{c.nombre}</span>
                      </span>
                      <span className="relative h-3 rounded-full bg-gray-100">
                        <motion.span className="block h-3 rounded-full" style={{ background: bajo ? '#F59E0B' : NEGRO }}
                          initial={{ width: 0 }} animate={{ width: `${anchoCalif(x.promedio)}%` }} transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }} />
                        {navy && <span className="absolute -bottom-1.5 -top-1.5 border-l-2 border-dashed border-amber-500" style={{ left: `${anchoCalif(navy.promedio)}%` }} />}
                      </span>
                      <span className="text-right text-[13px] font-extrabold tabular-nums">{calif(x.promedio)}<span className="ml-1 text-[11px] font-normal text-gray-400">{x.total}</span></span>
                    </motion.button>
                  )
                })}
              </AnimatePresence>
              {!ranking.length && <p className="py-8 text-center text-sm text-gray-400">Ningún coach tiene {MIN_RANKING} calificaciones o más en {tipo}.</p>}
              <p className="mt-2 text-[11px] text-gray-400">
                Solo coaches con {MIN_RANKING} calificaciones o más en este tipo de clase{pocos ? ` (${pocos} con menos quedan fuera; se ven en "Tabla de todos")` : ''}. Las barras empiezan en 4.5 para que se noten las diferencias.
              </p>
            </div>

            {/* Resumen del tipo */}
            {navy && (
              <div className="rounded-[18px] border border-gray-200 bg-white p-4">
                <p className="text-[10px] font-extrabold uppercase tracking-[1.3px] text-gray-500">{tipo} en Navy</p>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-[40px] font-black leading-none tracking-[-1.5px] tabular-nums">{calif(navy.promedio)}</span>
                  <span className="text-[13px] text-gray-500">{navy.total} calificaciones</span>
                </div>
                {mejor && (
                  <button onClick={() => onCoach(mejor.staff_id, tipo || undefined)} className="mt-3 block w-full rounded-[14px] bg-gray-50 p-3.5 text-left transition hover:bg-gray-100">
                    <p className="text-xs text-gray-500">Mejor calificado en {tipo}</p>
                    <p className="truncate text-xl font-black">{coachDe.get(mejor.staff_id)?.nombre}</p>
                    <p className="text-[13px] text-gray-500">{calif(mejor.promedio)} · {mejor.total} calificaciones</p>
                  </button>
                )}
                <div className={`mt-2.5 rounded-[14px] p-3.5 ${abajo.length ? 'bg-amber-50' : 'bg-green-50'}`}>
                  <p className={`text-xs ${abajo.length ? 'text-amber-800' : 'text-green-800'}`}>Abajo del promedio de Navy en {tipo}</p>
                  <p className={`text-xl font-black ${abajo.length ? 'text-amber-800' : 'text-green-800'}`}>{abajo.length ? `${abajo.length} ${abajo.length === 1 ? 'coach' : 'coaches'}` : 'Ninguno'}</p>
                  {abajo.length > 0 && (
                    <p className="mt-0.5 text-[13px] text-amber-800">
                      {abajo.map((x, i) => (
                        <span key={x.staff_id}>{i > 0 && ' · '}
                          <button onClick={() => onCoach(x.staff_id, tipo || undefined)} className="hover:underline">{coachDe.get(x.staff_id)?.nombre} ({calif(x.promedio)})</button>
                        </span>
                      ))}
                    </p>
                  )}
                </div>
                {peor && ranking.length > 1 && (
                  <div className="mt-2.5 rounded-[14px] bg-gray-50 p-3.5">
                    <p className="text-xs text-gray-500">Más bajo en {tipo}</p>
                    <p className="truncate text-xl font-black">{coachDe.get(peor.staff_id)?.nombre}</p>
                    <p className="text-[13px] text-gray-500">
                      {calif(peor.promedio)} · {Math.abs(Number(navy.promedio) - Number(peor.promedio)).toFixed(2)} {Number(peor.promedio) < Number(navy.promedio) ? 'abajo' : 'arriba'} de Navy
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="mt-3.5 overflow-x-auto rounded-[18px] border border-gray-200 bg-white px-2.5 py-2">
            <table className="w-full min-w-[720px] border-separate border-spacing-0 text-[13px]">
              <thead>
                <tr className="text-[11px] font-extrabold uppercase tracking-wide text-gray-500">
                  {[['nombre', 'Coach'], ...tipos.map(t => [t.tipo, t.tipo]), ['general', 'General']].map(([k, l]) => (
                    <th key={k} scope="col" onClick={() => setOrden(k)}
                      className={`cursor-pointer select-none px-2 py-2.5 hover:text-gray-900 ${k === 'nombre' ? 'text-left' : 'text-center'} ${orden === k ? 'text-gray-900' : ''}`}>
                      {l}{orden === k ? ' ▾' : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filas.map(c => (
                  <tr key={c.id}>
                    <td className="border-t border-gray-100 px-2 py-2">
                      <button onClick={() => onCoach(c.id)} className="flex items-center gap-2 font-bold text-gray-900 hover:underline">
                        <Avatar nombre={c.nombre} foto={c.foto} size={28} /><span className="whitespace-nowrap">{c.nombre}</span>
                      </button>
                    </td>
                    {tipos.map(t => {
                      const x = celda.get(`${c.id}|${t.tipo}`)
                      if (!x) return <td key={t.tipo} className="border-t border-gray-100 px-2 py-2 text-center text-gray-300">—</td>
                      const [bg, fg] = colorCelda(Number(x.promedio))
                      const pocas = x.total < MIN_RANKING
                      return (
                        <td key={t.tipo} className="border-t border-gray-100 px-2 py-1.5 text-center">
                          <button onClick={() => onCoach(c.id, t.tipo)} title={`${c.nombre} en ${t.tipo}: ${calif(x.promedio)} · ${x.total} calificaciones${pocas ? ' (pocas)' : ''}`}
                            className={`inline-flex min-w-[76px] items-baseline justify-center gap-1.5 rounded-[10px] px-2 py-1.5 transition hover:scale-105 ${pocas ? 'opacity-50' : ''}`}
                            style={{ background: bg, color: fg }}>
                            <b className="tabular-nums">{calif(x.promedio)}</b><span className="text-[11px] opacity-70">{x.total}</span>
                          </button>
                        </td>
                      )
                    })}
                    <td className="border-t border-gray-100 bg-gray-50 px-2 py-2 text-center font-extrabold tabular-nums">{calif(c.promedio)}</td>
                  </tr>
                ))}
                <tr className="bg-gray-50">
                  <td className="border-t-2 border-gray-200 px-2 py-2.5 font-extrabold">Promedio Navy</td>
                  {tipos.map(t => (
                    <td key={t.tipo} className="border-t-2 border-gray-200 px-2 py-2.5 text-center">
                      <b className="tabular-nums">{calif(t.promedio)}</b> <span className="text-[11px] text-gray-400">· {t.total}</span>
                    </td>
                  ))}
                  <td className="border-t-2 border-gray-200 px-2 py-2.5 text-center font-extrabold tabular-nums">{calif(panel.resumen.promedio)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
            {([[NEGRO, '4.97 o más'], ['#4B5563', '4.93 – 4.96'], ['#E5E7EB', '4.85 – 4.92'], ['#FECACA', 'Abajo de 4.85']] as const).map(([c, l]) => (
              <span key={l} className="flex items-center gap-1.5"><i className="inline-block h-3 w-3 rounded" style={{ background: c }} />{l}</span>
            ))}
            <span className="opacity-80">Clarito = menos de {MIN_RANKING} calificaciones</span>
            <span className="ml-auto">Clic en un encabezado para ordenar · clic en una celda para ver al coach</span>
          </div>
        </>
      )}
    </div>
  )
}