'use client'
// src/app/dashboard/ejecutivo/page.tsx — Dashboard: la foto del negocio para dirección.
// Todos los números salen del backend (/metricas/dashboard → metricas.sql), responden a la sucursal de arriba
// y al periodo elegido, y se comparan contra el periodo correcto (este mes vs. mismos días del mes anterior, etc.).
// Todo número que tenga una lista detrás se puede tocar: abre el panel con quiénes son (PanelDetalle).
import { motion } from 'framer-motion'
import { PhoneCall, Hourglass, CalendarClock, TrendingDown, CreditCard } from 'lucide-react'
import { Caja, Kpi, Delta, Punto, LeyendaSemaforo, BarraFila, Mini, Tocable, NEGRO } from '@/components/metricas/ui'
import { Pestanas, Encabezado, useTablero, AntesDeDatos, AvisoError } from '@/components/metricas/Tablero'
import GraficaIngresosNomina from '@/components/metricas/GraficaIngresosNomina'
import PanelDetalle from '@/components/metricas/PanelDetalle'
import { useAuth } from '@/context/AuthContext'
import { useState } from 'react'
import {
  PedidoDetalle, pedirDashboard, dinero, numero, pct, COLOR_CANAL, NOMBRE_CANAL,
} from '@/lib/metricas'

const ORDEN_CANALES = ['Navy', 'Wellhub', 'TotalPass', 'Fitpass', 'Clase muestra']
const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
const haceDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }) }

export default function DashboardEjecutivo() {
  const t = useTablero(pedirDashboard)
  const { datos, cargando, periodo, sucursalId, sucursales, setSucursalActiva, sucursalNombre } = t
  const [pedido, setPedido] = useState<PedidoDetalle | null>(null)
  const { staff } = useAuth()
  const abrir = (p: PedidoDetalle) => setPedido(p)

  if (!datos) return <AntesDeDatos t={t} />

  const { resumen: R, periodo: P, por_atender: A, clientes: C } = datos
  const totalVisitas = datos.canales.reduce((s, c) => s + Number(c.visitas), 0)
  const canales = [...datos.canales].sort((a, b) => ORDEN_CANALES.indexOf(a.canal) - ORDEN_CANALES.indexOf(b.canal))
  const plataformas = datos.canales.filter(c => ['Wellhub', 'TotalPass', 'Fitpass'].includes(c.canal)).reduce((s, c) => s + Number(c.visitas), 0)
  const maxCanal = Math.max(1, ...datos.canales.map(c => Number(c.visitas)))
  const sucursalesOrden = [...datos.sucursales].sort((a, b) => Number(b.ingresos) - Number(a.ingresos))
  const nomina = Number(R.nomina || 0)

  return (
    <div className={`mx-auto max-w-[1500px] px-6 py-7 transition-opacity ${cargando ? 'opacity-60' : ''}`}>
      <Pestanas />
      <Encabezado titulo="Dashboard" fechas={P} generado={datos.generado} cargando={cargando} periodo={periodo}
        elegirPeriodo={t.elegirPeriodo} sucursalNombre={sucursalNombre} onRefrescar={() => t.cargar(true)}
        onDescargar={async () => {
          const { descargarTablero } = await import('@/lib/excelTableros')
          await descargarTablero('dashboard', datos, { sucursal: sucursalNombre, sucursalId, periodo,
            generadoPor: staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined })
        }} />
      <AvisoError error={t.error} />

      {/* ── Los 5 números ── */}
      <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <Kpi oscuro orden={0} titulo="Ingresos" valor={dinero(R.ingresos)} onClick={() => abrir({ lista: 'ingresos' })}
          detalle={<><Delta v={R.variacion.ingresos} oscuro /> vs periodo anterior</>} />
        <Kpi orden={1} titulo="Miembros activos" valor={numero(R.miembros)} onClick={() => abrir({ lista: 'miembros' })}
          detalle={<><Delta v={R.variacion.miembros} /> · con membresía vigente</>} />
        <Kpi orden={2} titulo="Se fueron" valor={numero(R.bajas)} onClick={() => abrir({ lista: 'bajas' })}
          detalle={<><Punto s={R.semaforo.churn} /><b className="text-gray-900">{pct(R.churn)}</b> churn mensual · meta &lt; 6%</>} />
        <Kpi orden={3} titulo="Ocupación" valor={pct(R.ocupacion)}
          detalle={<><Punto s={R.semaforo.ocupacion} /><Delta v={R.variacion.ocupacion} /> · llegaron ÷ lugares</>} />
        <Kpi orden={4} titulo="Nómina" valor={R.nomina_pct == null ? '—' : pct(R.nomina_pct)}
          detalle={<><Punto s={R.semaforo.nomina_pct} />de los ingresos · {dinero(nomina)}
            {R.nomina_incompleta && <span className="ml-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10.5px] font-extrabold text-amber-700">incompleta</span>}</>} />
      </div>

      {/* ── Ingresos vs. nómina · ¿Quién vino? ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-[2fr_1fr]">
        <Caja titulo="Ingresos vs. Nómina" accion={`por ${P.agrupado === 'day' ? 'día' : P.agrupado === 'week' ? 'semana' : 'mes'}`}>
          <div className="-mt-2 mb-3 flex gap-4 text-xs text-gray-500">
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px]" style={{ background: NEGRO }} />Ingresos</span>
            <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-[3px] bg-[#B8BEC9]" />Nómina</span>
          </div>
          <GraficaIngresosNomina serie={datos.serie} agrupado={P.agrupado} />
        </Caja>

        <Caja titulo="¿Quién vino?" accion={`${numero(totalVisitas)} visitas`} onAccion={totalVisitas ? () => abrir({ lista: 'visitas' }) : undefined}>
          {canales.length ? canales.map(c => (
            <BarraFila key={c.canal} nombre={NOMBRE_CANAL[c.canal] || c.canal} valor={numero(c.visitas)}
              pct={(Number(c.visitas) / maxCanal) * 100} color={COLOR_CANAL[c.canal] || '#9CA3AF'}
              onClick={() => abrir({ lista: 'visitas', extra: c.canal })} />
          )) : <p className="py-8 text-center text-sm text-gray-400">Nadie ha llegado en este periodo.</p>}
          {totalVisitas > 0 && (
            <p className="mt-3 text-[11.5px] text-gray-400">
              <b className="text-gray-700">{Math.round((plataformas / totalVisitas) * 100)}%</b> de las visitas fueron de plataformas (Wellhub, TotalPass y Fitpass).
            </p>
          )}
        </Caja>
      </div>

      {/* ── Clientes · Por atender · Clases muestra ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-3">
        <Caja titulo="Clientes">
          <div className="grid grid-cols-2 gap-2.5">
            <Mini titulo="Nuevos" valor={`+${numero(R.nuevos)}`} color="#16a34a" onClick={() => abrir({ lista: 'nuevos' })} />
            <Mini titulo="Regresaron" valor={`+${numero(R.regresaron)}`} onClick={() => abrir({ lista: 'regresaron' })} />
            <Mini titulo="En pausa" valor={numero(C.en_pausa)} onClick={C.en_pausa ? () => abrir({ lista: 'miembros', filtro: 'En pausa' }) : undefined} />
            <Mini titulo="Se fueron" valor={numero(R.bajas)} color="#dc2626" onClick={() => abrir({ lista: 'bajas' })} />
          </div>
          <p className="mt-3 text-[11.5px] text-gray-400">
            Retención a 90 días: <Punto s={C.semaforo_retencion} /><b className="text-gray-700">{pct(C.retencion_90)}</b>
            {' · '}cobro automático: <Tocable onClick={() => abrir({ lista: 'miembros', filtro: 'Cobro automático' })}><b className="text-gray-700">{pct(C.automatica_pct)}</b></Tocable>
          </p>
        </Caja>

        <Caja titulo="Por atender" accion="hoy">
          {[
            { icono: PhoneCall, fondo: '#FEE2E2', color: '#b91c1c', titulo: 'Clientes en riesgo', sub: 'Vienen menos y su plan vence pronto', n: A.riesgo, p: { lista: 'riesgo' } as PedidoDetalle },
            { icono: Hourglass, fondo: '#FEF3C7', color: '#b45309', titulo: 'Vencen en 7 días', sub: 'De hoy a 7 días · sin cobro automático', n: A.vencen,
              p: { lista: 'vencen', titulo: 'Vencen en los próximos 7 días' } as PedidoDetalle },
            { icono: CalendarClock, fondo: '#FFEDD5', color: '#c2410c', titulo: 'Vencen en 8 a 30 días', sub: 'Después de esta semana y antes de un mes', n: (A as any).vencen_30 ?? 0,
              p: { lista: 'vencen', extra: '30', titulo: 'Vencen entre 8 y 30 días' } as PedidoDetalle },
            { icono: TrendingDown, fondo: '#E0E7FF', color: '#4338ca', titulo: 'Clases de hoy y mañana vacías', sub: 'Menos del 30% reservado', n: A.clases_vacias, p: { lista: 'clases_vacias' } as PedidoDetalle },
            { icono: CreditCard, fondo: '#FCE7F3', color: '#be185d', titulo: 'Pagos fallidos', sub: 'Últimos 7 días', n: A.pagos_fallidos, p: { lista: 'pagos_fallidos', desde: haceDias(7), hasta: hoyISO() } as PedidoDetalle },
          ].map((x, i) => (
            <motion.button key={x.titulo} onClick={() => abrir(x.p)} disabled={!x.n}
              initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.1 + i * 0.05 }}
              className="group mb-2 flex w-full items-center gap-3 rounded-2xl border border-gray-200 px-3 py-2.5 text-left transition enabled:hover:border-gray-900 disabled:opacity-60">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: x.fondo, color: x.color }}><x.icono size={16} /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-extrabold text-gray-900 decoration-2 underline-offset-4 group-enabled:group-hover:underline">{x.titulo}</span>
                <span className="block truncate text-[11px] text-gray-500">{x.sub}</span>
              </span>
              <b className="text-xl font-black tabular-nums">{numero(x.n)}</b>
            </motion.button>
          ))}
        </Caja>

        <Caja titulo="Clases muestra">
          {R.muestras ? (
            <>
              <BarraFila nombre="Agendadas" valor={numero(R.muestras)} pct={100} onClick={() => abrir({ lista: 'muestras' })} />
              <BarraFila nombre="Llegaron" valor={numero(R.muestras_llegaron)} pct={(R.muestras_llegaron / R.muestras) * 100} onClick={() => abrir({ lista: 'muestras', filtro: 'Llegaron' })} />
              <BarraFila nombre="Compraron" valor={numero(R.muestras_compraron)} pct={(R.muestras_compraron / R.muestras) * 100} onClick={() => abrir({ lista: 'muestras', filtro: 'Compraron' })} />
              <BarraFila nombre="Siguen activos" valor={numero(datos.muestras_siguen)} pct={(datos.muestras_siguen / R.muestras) * 100} onClick={() => abrir({ lista: 'muestras', filtro: 'Siguen activos' })} />
              <p className="mt-3 text-[11.5px] text-gray-400">
                Conversión: <Punto s={R.semaforo.conversion} /><b className="text-gray-700">{pct(R.conversion)}</b> de los que llegaron
                {datos.muestras_dias != null && <> · compran en <b className="text-gray-700">{Math.round(Number(datos.muestras_dias))} {Math.round(Number(datos.muestras_dias)) === 1 ? 'día' : 'días'}</b> (mediana)</>}
              </p>
            </>
          ) : <p className="py-8 text-center text-sm text-gray-400">No hubo clases muestra en este periodo.</p>}
        </Caja>
      </div>

      {/* ── Por sucursal (solo en "Todas las sucursales") ── */}
      {sucursalesOrden.length > 0 && (
        <section className="rounded-[20px] border border-gray-200 bg-white p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-[15px] font-black text-gray-900">Por sucursal</h3>
            <span className="flex items-center gap-3"><LeyendaSemaforo /><span className="text-[11px] font-semibold text-gray-400">· clic en una sucursal para entrar</span></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-[13px]">
              <thead>
                <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                  {['Sucursal', 'Ingresos', 'vs anterior', 'Miembros', 'Nuevos / se fueron', 'Churn', 'Ocupación', 'Conv. muestra', 'Nómina / ingreso'].map(h => <th key={h} className="px-2.5 py-2 font-extrabold">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {sucursalesOrden.map((s, i) => {
                  const suc = sucursales.find(x => x.id === s.id)
                  return (
                    <motion.tr key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.03 }}
                      onClick={() => suc && setSucursalActiva(suc)}
                      className={`border-t border-gray-100 transition ${suc ? 'cursor-pointer hover:bg-gray-50' : ''}`}>
                      <td className="px-2.5 py-3 font-semibold text-gray-900"><span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: s.color || '#9CA3AF' }} />{s.nombre}</td>
                      <td className="px-2.5 py-3 font-black tabular-nums">{dinero(s.ingresos)}</td>
                      <td className="px-2.5 py-3"><Delta v={s.variacion.ingresos} /></td>
                      <td className="px-2.5 py-3 tabular-nums">{numero(s.miembros)}</td>
                      <td className="px-2.5 py-3 tabular-nums"><span className="text-emerald-600">+{s.nuevos}</span> / <span className="text-rose-600">−{s.bajas}</span></td>
                      <td className="px-2.5 py-3 tabular-nums"><Punto s={s.semaforo.churn} />{pct(s.churn)}</td>
                      <td className="px-2.5 py-3">
                        <span className="mr-2 inline-block h-1.5 w-16 overflow-hidden rounded-full bg-gray-100 align-middle">
                          <span className="block h-full rounded-full" style={{ width: `${Math.min(100, Number(s.ocupacion || 0))}%`, background: NEGRO }} />
                        </span>
                        <span className="tabular-nums"><Punto s={s.semaforo.ocupacion} />{pct(s.ocupacion)}</span>
                      </td>
                      <td className="px-2.5 py-3 tabular-nums">{s.muestras_llegaron ? <><Punto s={s.semaforo.conversion} />{pct(s.conversion)}</> : <span className="text-gray-300">—</span>}</td>
                      <td className="px-2.5 py-3 tabular-nums">{s.nomina_pct == null ? <span className="text-gray-300">—</span> : <><Punto s={s.semaforo.nomina_pct} />{pct(s.nomina_pct)}</>}</td>
                    </motion.tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-gray-400">"Nuevo" = la sucursal no tenía ingresos en el periodo con el que se compara.</p>
        </section>
      )}

      <PanelDetalle pedido={pedido} periodo={periodo} sucursalId={sucursalId} sucursalNombre={sucursalNombre} onClose={() => setPedido(null)} />
    </div>
  )
}