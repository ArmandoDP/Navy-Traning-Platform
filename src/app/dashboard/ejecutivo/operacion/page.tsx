'use client'
// src/app/dashboard/ejecutivo/operacion/page.tsx — Operación: ¿se llenan las clases y rinde el equipo?
// Números del backend (/metricas/operacion → metricas.sql). Todo número con lista detrás se puede tocar.
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Star } from 'lucide-react'
import { Caja, Kpi, Delta, Punto, LeyendaSemaforo, NEGRO } from '@/components/metricas/ui'
import { Pestanas, Encabezado, useTablero, AntesDeDatos, AvisoError } from '@/components/metricas/Tablero'
import PanelDetalle from '@/components/metricas/PanelDetalle'
import { useAuth } from '@/context/AuthContext'
import {
  Operacion, PedidoDetalle, pedirOperacion, dinero, numero, pct, COLOR_CANAL, NOMBRE_CANAL, DIAS_SEMANA,
} from '@/lib/metricas'

const CANALES = ['Navy', 'Wellhub', 'TotalPass', 'Fitpass', 'Clase muestra']
const COACHES_VISIBLES = 8
const h12 = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`

// Calificación de la app (1 a 5 estrellas) y cuántas la calificaron
function Calif({ v, n }: { v: number | null | undefined; n?: number }) {
  if (v == null) return <span className="text-gray-300">—</span>
  return (
    <span className="flex items-center gap-1" title={`${Number(v).toFixed(1)} de 5${n ? ` · ${n} ${n === 1 ? 'calificación' : 'calificaciones'}` : ''}`}>
      <Star size={12} className="fill-amber-400 text-amber-400" />{Number(v).toFixed(1)}
      {!!n && <span className="text-[11px] text-gray-400">({n})</span>}
    </span>
  )
}

export default function OperacionPage() {
  const t = useTablero<Operacion>(pedirOperacion)
  const { datos, cargando, periodo, sucursalId, sucursalNombre } = t
  const [pedido, setPedido] = useState<PedidoDetalle | null>(null)
  const { staff } = useAuth()
  const [todosCoaches, setTodosCoaches] = useState(false)
  const abrir = (p: PedidoDetalle) => setPedido(p)

  if (!datos) return <AntesDeDatos t={t} />

  const { kpis: K, periodo: P } = datos
  const horas = [...new Set(datos.mapa.map(m => m.hora))].sort((a, b) => a - b)
  const celda = (d: number, h: number) => datos.mapa.find(m => m.dia === d && m.hora === h)
  const maxClases = Math.max(1, ...datos.clases_nombre.map(c => c.clases))
  const coaches = todosCoaches ? datos.coaches : datos.coaches.slice(0, COACHES_VISIBLES)
  const canalesUsados = CANALES.filter(c => datos.rooms.some(r => r.canales[c]))

  return (
    <div className={`mx-auto max-w-[1500px] px-6 py-7 transition-opacity ${cargando ? 'opacity-60' : ''}`}>
      <Pestanas />
      <Encabezado titulo="Operación" fechas={P} generado={datos.generado} cargando={cargando} periodo={periodo}
        elegirPeriodo={t.elegirPeriodo} sucursalNombre={sucursalNombre} onRefrescar={() => t.cargar(true)}
        onDescargar={async () => {
          const { descargarTablero } = await import('@/lib/excelTableros')
          await descargarTablero('operacion', datos, { sucursal: sucursalNombre, sucursalId, periodo,
            generadoPor: staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined })
        }} />
      <AvisoError error={t.error} />

      {/* ── Los 5 números ── */}
      <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <Kpi oscuro orden={0} titulo="Ocupación" valor={pct(K.ocupacion)} onClick={() => abrir({ lista: 'clases' })}
          detalle={<><Delta v={K.var_ocupacion} oscuro /> llegaron ÷ lugares · {numero(K.clases)} clases dadas</>} />
        <Kpi orden={1} titulo="No-show" valor={pct(K.no_show)} onClick={() => abrir({ lista: 'no_show' })}
          detalle={<><Punto s={K.semaforo_no_show} /><Delta v={K.var_no_show} bueno="bajar" /> · reservaron y no llegaron · meta &lt; 6%</>} />
        <Kpi orden={2} titulo="Clases llenas" valor={numero(K.llenas)} onClick={K.llenas || K.vacias ? () => abrir({ lista: 'clases', filtro: K.llenas ? 'Llenas' : 'Casi vacías' }) : undefined}
          detalle={<>90% o más · <b className="text-gray-900">{numero(K.vacias)} casi vacías</b> (&lt; 30%)</>} />
        <Kpi orden={3} titulo="Costo por clase" valor={K.costo_clase == null ? '—' : dinero(K.costo_clase)}
          detalle={<>coach + bono · {K.costo_asistente == null ? '—' : dinero(K.costo_asistente)} por asistente</>} />
        <Kpi orden={4} titulo="Coaches checaron" valor={pct(K.checaron)} onClick={K.sin_checar ? () => abrir({ lista: 'sin_checar' }) : undefined}
          detalle={<><Punto s={K.semaforo_checaron} />{K.sin_checar
            ? <><b className="text-gray-900">{numero(K.sin_checar)}</b> de {numero(K.clases_coach)} clases sin checar</>
            : <>todas las {numero(K.clases_coach)} clases checadas</>}</>} />
      </div>

      {/* ── Mapa de ocupación · ¿Quién ocupa cada room? ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-[1.7fr_1fr]">
        <Caja titulo="¿Cuándo se llena?" accion="% de ocupación por día y hora · más oscuro = más lleno">
          {datos.mapa.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] border-separate border-spacing-1 text-[12px]">
                <thead>
                  <tr>
                    <th />
                    {horas.map(h => <th key={h} className="pb-1 text-center text-[10px] font-extrabold uppercase text-gray-400">{h12(h)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {DIAS_SEMANA.map((d, i) => (
                    <tr key={d}>
                      <td className="pr-2 text-[12px] font-extrabold text-gray-700">{d}</td>
                      {horas.map(h => {
                        const c = celda(i + 1, h)
                        if (!c) return <td key={h} className="h-9 rounded-lg bg-gray-50" />
                        const o = Math.min(100, c.ocupacion)
                        return (
                          <td key={h} title={`${d} ${h12(h)} · ${c.clases} ${c.clases === 1 ? 'clase' : 'clases'} · ${o}% de ocupación`}
                            className="h-9 rounded-lg text-center font-extrabold tabular-nums"
                            style={{ background: `rgba(23,27,36,${(0.08 + 0.92 * (o / 100)).toFixed(3)})`, color: o >= 35 ? '#fff' : '#374151' }}>
                            <motion.span initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.02 * i }}>{o}</motion.span>
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-[11.5px] text-gray-400">Promedio de las clases de ese día y hora en el periodo. Pasa el mouse para ver cuántas clases son.</p>
            </div>
          ) : <p className="py-12 text-center text-sm text-gray-400">No hubo clases en este periodo.</p>}
        </Caja>

        <Caja titulo="¿Quién ocupa cada room?">
          <div className="mb-3 flex flex-wrap gap-x-3 gap-y-1">
            {canalesUsados.map(c => (
              <span key={c} className="flex items-center gap-1.5 text-[11px] font-semibold text-gray-500">
                <i className="h-2 w-2 rounded-sm" style={{ background: COLOR_CANAL[c] }} />{NOMBRE_CANAL[c] || c}
              </span>
            ))}
          </div>
          <div className="space-y-3.5">
            {datos.rooms.map(r => {
              const lugares = Math.max(1, r.cupo * r.clases)
              return (
                <div key={`${r.sucursal}-${r.room}`}>
                  <p className="flex items-baseline justify-between text-[13px]">
                    <span className="truncate text-gray-700"><b className="text-gray-900">{r.sucursal}</b> · {r.room} <span className="text-gray-400">· {r.cupo} lugares</span></span>
                    <b className="tabular-nums text-gray-900">{pct(r.ocupacion)}</b>
                  </p>
                  <div className="mt-1.5 flex h-2.5 gap-[2px] overflow-hidden rounded-full bg-gray-100">
                    {CANALES.filter(c => r.canales[c]).map(c => (
                      <motion.i key={c} title={`${NOMBRE_CANAL[c] || c}: ${r.canales[c]} visitas`} className="block h-full"
                        style={{ background: COLOR_CANAL[c] }}
                        initial={{ width: 0 }} animate={{ width: `${(r.canales[c] / lugares) * 100}%` }} transition={{ duration: 0.6 }} />
                    ))}
                  </div>
                </div>
              )
            })}
            {!datos.rooms.length && <p className="py-8 text-center text-sm text-gray-400">Sin clases en este periodo.</p>}
          </div>
          <p className="mt-4 text-[11.5px] text-gray-400">La barra completa = todos los lugares del room en el periodo. Lo gris son lugares vacíos.</p>
        </Caja>
      </div>

      {/* ── Clases · Horarios flojos ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-2">
        <Caja titulo="Clases" accion="cuáles jalan más gente">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-[13px]">
              <thead>
                <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                  {['Clase', 'Veces', 'Asistentes por clase', 'Ocupación', 'No-show', 'Calificación'].map(h => <th key={h} className="px-2 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {datos.clases_nombre.map(c => (
                  <tr key={c.nombre} onClick={() => abrir({ lista: 'clases', extra: c.nombre, titulo: c.nombre })}
                    className="group cursor-pointer border-t border-gray-100 transition hover:bg-gray-50">
                    <td className="max-w-[200px] truncate px-2 py-2.5 font-semibold text-gray-900 decoration-2 underline-offset-4 group-hover:underline">{c.nombre}</td>
                    <td className="px-2 py-2.5">
                      <span className="flex items-center gap-2 tabular-nums">
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-gray-100">
                          <span className="block h-full rounded-full" style={{ width: `${(c.clases / maxClases) * 100}%`, background: NEGRO }} />
                        </span>{numero(c.clases)}
                      </span>
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">{Number(c.promedio).toLocaleString('es-MX', { maximumFractionDigits: 1 })}</td>
                    <td className="px-2 py-2.5 font-bold tabular-nums text-gray-900">{pct(c.ocupacion)}</td>
                    <td className="px-2 py-2.5 tabular-nums text-gray-600">{pct(c.no_show)}</td>
                    <td className="px-2 py-2.5 tabular-nums"><Calif v={(c as any).rating} n={(c as any).resenas} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!datos.clases_nombre.length && <p className="py-8 text-center text-sm text-gray-400">Sin clases en este periodo.</p>}
          </div>
        </Caja>

        <Caja titulo="Horarios flojos" accion="se repiten y casi no llegan">
          {datos.flojos.length ? (
            <div className="space-y-2">
              {datos.flojos.map(f => (
                <div key={`${f.dia}-${f.hora}-${f.nombre}-${f.sucursal}`} className="flex items-center gap-3 rounded-2xl bg-gray-50 px-3.5 py-2.5">
                  <div className="w-[72px] shrink-0 text-center">
                    <p className="text-[11px] font-bold text-gray-500">{DIAS_SEMANA[f.dia - 1]}</p>
                    <p className="whitespace-nowrap text-[14px] font-black tabular-nums text-gray-900">{f.hora}</p>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-extrabold text-gray-900">{f.nombre}</p>
                    <p className="truncate text-[11.5px] text-gray-500">{f.sucursal} · {f.veces} veces en el periodo</p>
                  </div>
                  <span className="shrink-0 rounded-lg bg-rose-50 px-2 py-1 text-[12px] font-black tabular-nums text-rose-600">{f.ocupacion}%</span>
                </div>
              ))}
              <p className="pt-1 text-[11.5px] text-gray-400">Mismo día, hora y clase con menos del 30% de ocupación en promedio: candidatos a mover de horario o juntar.</p>
            </div>
          ) : <p className="py-10 text-center text-sm text-gray-400">Ningún horario se quedó flojo en este periodo. 🎉</p>}
        </Caja>
      </div>

      {/* ── Coaches ── */}
      <Caja titulo="Coaches" accion="lo que cuesta cada coach contra la gente que mueve">
        {coaches.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-[13px]">
              <thead>
                <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                  {['Coach', 'Nivel', 'Clases', 'Asistentes por clase', 'Ocupación', 'Costo por asistente', 'Calificación', 'Checó'].map(h => <th key={h} className="px-2 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {coaches.map(c => (
                  <tr key={c.coach_id} onClick={() => abrir({ lista: 'coach', extra: c.coach_id, titulo: c.nombre })}
                    className="group cursor-pointer border-t border-gray-100 transition hover:bg-gray-50">
                    <td className="px-2 py-2.5 font-extrabold text-gray-900 decoration-2 underline-offset-4 group-hover:underline">{c.nombre}</td>
                    <td className="px-2 py-2.5 text-gray-600">{c.nivel || '—'}</td>
                    <td className="px-2 py-2.5 tabular-nums">{numero(c.clases)}</td>
                    <td className="px-2 py-2.5 tabular-nums">{Number(c.promedio).toLocaleString('es-MX', { maximumFractionDigits: 1 })}</td>
                    <td className="px-2 py-2.5">
                      <span className="flex items-center gap-2">
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-gray-100">
                          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, c.ocupacion || 0)}%`, background: NEGRO }} />
                        </span>
                        <b className="tabular-nums text-gray-900">{pct(c.ocupacion)}</b>
                      </span>
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">{c.costo_asistente == null ? '—' : dinero(c.costo_asistente)}</td>
                    <td className="px-2 py-2.5 tabular-nums"><Calif v={c.rating} n={(c as any).resenas} /></td>
                    <td className="px-2 py-2.5 tabular-nums">{c.checo == null ? '—'
                      : <><Punto s={c.checo >= 95 ? 'verde' : c.checo >= 80 ? 'amarillo' : 'rojo'} />{pct(c.checo)}</>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <LeyendaSemaforo />
              {datos.coaches.length > COACHES_VISIBLES && (
                <button onClick={() => setTodosCoaches(v => !v)} className="text-[11px] font-bold text-gray-500 hover:text-gray-900">
                  {todosCoaches ? 'Ver menos' : `Ver los ${datos.coaches.length}`}
                </button>
              )}
            </div>
          </div>
        ) : <p className="py-8 text-center text-sm text-gray-400">Ningún coach dio clases en este periodo.</p>}
      </Caja>

      <PanelDetalle pedido={pedido} periodo={periodo} sucursalId={sucursalId} sucursalNombre={sucursalNombre} onClose={() => setPedido(null)} />
    </div>
  )
}