'use client'
// src/app/dashboard/ejecutivo/crecimiento/page.tsx — Crecimiento: ¿entra más gente de la que se va, y se quedan?
// Números del backend (/metricas/crecimiento → metricas.sql). Todo número con lista detrás se puede tocar.
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'
import { Caja, Kpi, Delta, Punto, LeyendaSemaforo, BarraFila, Tocable, NEGRO } from '@/components/metricas/ui'
import { Pestanas, Encabezado, useTablero, AntesDeDatos, AvisoError } from '@/components/metricas/Tablero'
import PanelDetalle from '@/components/metricas/PanelDetalle'
import { useAuth } from '@/context/AuthContext'
import DrawerCliente from '@/components/clientes/drawer/DrawerCliente'
import {
  Crecimiento, PedidoDetalle, pedirCrecimiento, pedirDetalle, dinero, numero, pct, mesCorto, mesLargo,
} from '@/lib/metricas'

const PAQUETES_VISIBLES = 6

export default function CrecimientoPage() {
  const router = useRouter()
  const t = useTablero<Crecimiento>(pedirCrecimiento)
  const { datos, cargando, periodo, sucursalId, sucursales, setSucursalActiva, sucursalNombre } = t
  const [pedido, setPedido] = useState<PedidoDetalle | null>(null)
  const { staff } = useAuth()
  const [riesgo, setRiesgo] = useState<{ total: number; filas: any[] } | null>(null)
  const [cliente, setCliente] = useState<string | null>(null)
  const [todosPaquetes, setTodosPaquetes] = useState(false)
  const abrir = (p: PedidoDetalle) => setPedido(p)

  // Clientes en riesgo: es "hoy", no depende del periodo; se vuelve a pedir al cambiar de sucursal o al recargar
  useEffect(() => {
    if (!datos) return
    let vivo = true
    pedirDetalle({ lista: 'riesgo' }, periodo, sucursalId)
      .then(r => { if (vivo) setRiesgo({ total: r.total, filas: r.filas || [] }) })
      .catch(() => { if (vivo) setRiesgo({ total: 0, filas: [] }) })
    return () => { vivo = false }
  }, [datos, periodo, sucursalId])

  if (!datos) return <AntesDeDatos t={t} filas="crecimiento" />

  const { resumen: R, periodo: P, retencion: RET, renovacion: REN } = datos
  const maxAnt = Math.max(1, ...datos.antiguedad_bajas.map(a => a.bajas))
  const paquetes = todosPaquetes ? datos.paquetes : datos.paquetes.slice(0, PAQUETES_VISIBLES)
  const maxIngreso = Math.max(1, ...datos.paquetes.map(p => Number(p.ingreso)))
  const muestrasOrden = [...datos.muestras_sucursales].sort((a, b) => (b.conversion ?? -1) - (a.conversion ?? -1))
  const mesRet = RET.mes ? RET.mes.slice(0, 7) : ''

  return (
    <div className={`mx-auto max-w-[1500px] px-6 py-7 transition-opacity ${cargando ? 'opacity-60' : ''}`}>
      <Pestanas />
      <Encabezado titulo="Crecimiento" fechas={P} generado={datos.generado} cargando={cargando} periodo={periodo}
        elegirPeriodo={t.elegirPeriodo} sucursalNombre={sucursalNombre} onRefrescar={() => t.cargar(true)}
        onDescargar={async () => {
          const { descargarTablero } = await import('@/lib/excelTableros')
          await descargarTablero('crecimiento', datos, { sucursal: sucursalNombre, sucursalId, periodo,
            generadoPor: staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined })
        }} />
      <AvisoError error={t.error} />

      {/* ── Los 5 números ── */}
      <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <Kpi oscuro orden={0} titulo="Nuevos miembros" valor={numero(R.nuevos)} onClick={() => abrir({ lista: 'nuevos' })}
          detalle={<><Delta v={datos.variaciones.nuevos} oscuro /> primera compra · +{numero(R.regresaron)} regresaron</>} />
        <Kpi orden={1} titulo="Se fueron" valor={numero(R.bajas)} onClick={() => abrir({ lista: 'bajas' })}
          detalle={<><Punto s={datos.semaforos.churn} /><b className="text-gray-900">{pct(R.churn)}</b> churn mensual · meta &lt; 6%</>} />
        <Kpi orden={2} titulo="Retención 90 días" valor={pct(RET.pct)}
          onClick={RET.entraron ? () => abrir({ lista: 'cohorte', extra: mesRet, titulo: `Entraron en ${mesLargo(RET.mes)}` }) : undefined}
          detalle={<><Punto s={RET.semaforo} />{RET.entraron
            ? <>{numero(RET.siguen)} de {numero(RET.entraron)} que entraron en {mesLargo(RET.mes)} siguen</>
            : <>nadie entró en {mesLargo(RET.mes)}</>}</>} />
        <Kpi orden={3} titulo="Conversión muestra" valor={pct(R.conversion)}
          onClick={R.muestras_llegaron ? () => abrir({ lista: 'muestras', filtro: 'Llegaron' }) : undefined}
          detalle={<><Punto s={datos.semaforos.conversion} /><Delta v={datos.variaciones.conversion} /> · {numero(R.muestras_compraron)} de {numero(R.muestras_llegaron)} compraron</>} />
        <Kpi orden={4} titulo="Renovación" valor={pct(REN.pct)}
          onClick={REN.vencieron ? () => abrir({ lista: 'renovaciones' }) : undefined}
          detalle={<><Delta v={REN.variacion} /> · {numero(REN.renovaron)} de {numero(REN.vencieron)} planes que terminaron</>} />
      </div>

      {/* ── Retención por mes de alta · ¿Cuándo se van? ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-[2fr_1fr]">
        <Caja titulo="¿Se quedan los que entran?" accion="% que sigue con plan N meses después">
          {datos.cohortes.some(c => c.entraron) ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-[13px]">
                <thead>
                  <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                    <th className="px-2 py-2">Entraron</th>
                    {[1, 2, 3, 4, 5, 6].map(n => <th key={n} className="px-1 py-2 text-center">{n === 1 ? '1 mes' : n}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {datos.cohortes.map((c, i) => (
                    <motion.tr key={c.mes} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + i * 0.04 }}
                      className="border-t border-gray-100">
                      <td className="whitespace-nowrap px-2 py-2.5 font-extrabold text-gray-900">
                        <Tocable onClick={c.entraron ? () => abrir({ lista: 'cohorte', extra: c.mes.slice(0, 7), titulo: `Entraron en ${mesLargo(c.mes)}` }) : undefined}>
                          {mesCorto(c.mes)} · {numero(c.entraron)}
                        </Tocable>
                      </td>
                      {[1, 2, 3, 4, 5, 6].map(n => {
                        const celda = c.celdas.find(x => x.n === n)
                        if (!celda || celda.pct == null || !c.entraron) return <td key={n} className="px-1 py-2.5" />
                        return (
                          <td key={n} className="px-1 py-2.5">
                            <button title={`${celda.siguen} de ${c.entraron} seguían con plan ${n} ${n === 1 ? 'mes' : 'meses'} después`}
                              onClick={() => abrir({ lista: 'cohorte', extra: c.mes.slice(0, 7), titulo: `Entraron en ${mesLargo(c.mes)}` })}
                              className="w-full rounded-lg py-1.5 text-center text-[12.5px] font-extrabold tabular-nums text-white transition hover:ring-2 hover:ring-gray-900 hover:ring-offset-1"
                              style={{ background: NEGRO, opacity: 0.35 + 0.65 * Math.min(1, celda.pct / 100) }}>
                              {celda.pct}%
                            </button>
                          </td>
                        )
                      })}
                    </motion.tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-3 text-[11.5px] text-gray-400">Cada renglón es la gente que compró su primer plan ese mes. Clic para ver quiénes siguen y quiénes ya no.</p>
            </div>
          ) : <p className="py-12 text-center text-sm text-gray-400">Todavía no hay altas suficientes para medir retención.</p>}
        </Caja>

        <Caja titulo="¿Cuándo se van?" accion={R.bajas ? `Ver los ${numero(R.bajas)}` : undefined}
          onAccion={R.bajas ? () => abrir({ lista: 'bajas' }) : undefined}>
          {R.bajas ? (
            <>
              {[...datos.antiguedad_bajas].sort((a, b) => a.orden - b.orden).map(a => (
                <BarraFila key={a.grupo} nombre={a.grupo} valor={`${Math.round((a.bajas / R.bajas) * 100)}%`}
                  pct={(a.bajas / maxAnt) * 100} />
              ))}
              <p className="mt-3 text-[11.5px] text-gray-400">Cuánto tiempo llevaban como clientes los {numero(R.bajas)} que se fueron en el periodo.</p>
            </>
          ) : <p className="py-8 text-center text-sm text-gray-400">Nadie se fue en este periodo.</p>}
          <p className="mt-4 rounded-xl bg-gray-50 px-3 py-2.5 text-[11.5px] text-gray-500">
            <b className="text-gray-700">¿Por qué se van?</b> Aparecerá aquí cuando se pregunte el motivo al cancelar o al no renovar.
          </p>
        </Caja>
      </div>

      {/* ── Clase muestra por sucursal · Paquetes ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-2">
        <Caja titulo="Clase muestra → cliente" accion={R.muestras ? 'ver todas' : undefined}
          onAccion={R.muestras ? () => abrir({ lista: 'muestras' }) : undefined}>
          {muestrasOrden.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-[13px]">
                <thead>
                  <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                    {['Sucursal', 'Muestras', 'Llegaron', 'Compraron', 'Conversión', 'Días a compra'].map(h => <th key={h} className="px-2 py-2">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {muestrasOrden.map(m => {
                    const suc = sucursales.find(x => x.id === m.sucursal_id)
                    const entrar = !sucursalId && suc ? () => setSucursalActiva(suc) : undefined
                    return (
                      <tr key={m.sucursal_id || 'sin'} onClick={entrar}
                        className={`border-t border-gray-100 transition ${entrar ? 'cursor-pointer hover:bg-gray-50' : ''}`}>
                        <td className="px-2 py-2.5 font-semibold text-gray-900">
                          <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: m.color || '#9CA3AF' }} />{m.sucursal || 'Sin sucursal'}
                        </td>
                        <td className="px-2 py-2.5 tabular-nums">{numero(m.muestras)}</td>
                        <td className="px-2 py-2.5 tabular-nums">{m.muestras ? `${Math.round((m.llegaron / m.muestras) * 100)}%` : '—'}</td>
                        <td className="px-2 py-2.5 tabular-nums">{numero(m.compraron)}</td>
                        <td className="px-2 py-2.5 tabular-nums">{m.llegaron ? <><Punto s={m.semaforo} />{pct(m.conversion)}</> : <span className="text-gray-300">—</span>}</td>
                        <td className="px-2 py-2.5 tabular-nums">{m.dias != null ? Math.round(Number(m.dias)) : <span className="text-gray-300">—</span>}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <LeyendaSemaforo />
                <span className="text-[11px] text-gray-400">Compró = cualquier plan pagado en los 30 días siguientes</span>
              </div>
            </div>
          ) : <p className="py-10 text-center text-sm text-gray-400">No hubo clases muestra en este periodo.</p>}
        </Caja>

        <Caja titulo="Paquetes" accion="lo que más se vende no siempre es lo que más deja">
          {paquetes.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-[13px]">
                <thead>
                  <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                    {['Paquete', 'Vendidos', 'Renovaron', 'Ingreso'].map(h => <th key={h} className="px-2 py-2">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {paquetes.map(p => (
                    <tr key={p.paquete_id || p.paquete} onClick={() => abrir({ lista: 'paquete', extra: p.paquete_id || '', titulo: p.paquete })}
                      className="group cursor-pointer border-t border-gray-100 transition hover:bg-gray-50">
                      <td className="max-w-[220px] truncate px-2 py-2.5 font-semibold text-gray-900 decoration-2 underline-offset-4 group-hover:underline">{p.paquete}</td>
                      <td className="px-2 py-2.5 tabular-nums">{numero(p.vendidos)}</td>
                      <td className="px-2 py-2.5 tabular-nums" title={p.vencieron ? `${p.vencieron} terminaron en el periodo` : 'Ninguno terminó en el periodo'}>
                        {p.renovaron != null ? `${p.renovaron}%` : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-2 py-2.5">
                        <span className="flex items-center gap-2">
                          <span className="h-1.5 w-20 overflow-hidden rounded-full bg-gray-100">
                            <span className="block h-full rounded-full" style={{ width: `${(Number(p.ingreso) / maxIngreso) * 100}%`, background: NEGRO }} />
                          </span>
                          <b className="tabular-nums text-gray-900">{dinero(p.ingreso)}</b>
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-gray-400">
                <span>Sin cortesías ni migraciones · renovaron = de los que terminaron en el periodo</span>
                {datos.paquetes.length > PAQUETES_VISIBLES && (
                  <button onClick={() => setTodosPaquetes(v => !v)} className="font-bold text-gray-500 hover:text-gray-900">
                    {todosPaquetes ? 'Ver menos' : `Ver los ${datos.paquetes.length}`}
                  </button>
                )}
              </div>
            </div>
          ) : <p className="py-10 text-center text-sm text-gray-400">No se vendió ningún paquete en este periodo.</p>}
        </Caja>
      </div>

      {/* ── Clientes en riesgo · llamar hoy ── */}
      <Caja titulo="Clientes en riesgo · llamar hoy" accion={riesgo?.total ? `Ver los ${numero(riesgo.total)}` : undefined}
        onAccion={riesgo?.total ? () => abrir({ lista: 'riesgo' }) : undefined}>
        {!riesgo ? (
          <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="h-9 animate-pulse rounded-lg bg-gray-100" />)}</div>
        ) : riesgo.filas.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                  {['Cliente', 'Sucursal', 'Plan', 'Venía', 'Últimos 14 días', 'Sin venir', 'Vence', ''].map(h => <th key={h} className="px-2 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {riesgo.filas.slice(0, 5).map(f => (
                  <tr key={f.cliente_id} onClick={() => setCliente(f.cliente_id)} className="group cursor-pointer border-t border-gray-100 transition hover:bg-gray-50">
                    <td className="px-2 py-2.5 font-extrabold text-gray-900 decoration-2 underline-offset-4 group-hover:underline">{f.nombre}</td>
                    <td className="px-2 py-2.5 text-gray-600">{f.sucursal}</td>
                    <td className="max-w-[180px] truncate px-2 py-2.5 text-gray-600">{f.plan}</td>
                    <td className="px-2 py-2.5 tabular-nums">{Number(f.antes).toLocaleString('es-MX', { maximumFractionDigits: 1 })} por semana</td>
                    <td className="px-2 py-2.5 tabular-nums">{Math.round(Number(f.ahora) * 2)} {Math.round(Number(f.ahora) * 2) === 1 ? 'visita' : 'visitas'}</td>
                    <td className="px-2 py-2.5 tabular-nums">{f.dias_sin_venir == null ? '—' : `${f.dias_sin_venir} días`}</td>
                    <td className="px-2 py-2.5 tabular-nums">{f.vence_en == null ? 'sin fecha' : f.vence_en === 0 ? 'hoy' : `en ${f.vence_en} días`}</td>
                    <td className="px-2 py-2.5"><span className="flex items-center gap-1.5 text-[12px] font-extrabold" style={{ color: f.nivel === 'Alto' ? '#dc2626' : '#d97706' }}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: f.nivel === 'Alto' ? '#dc2626' : '#d97706' }} />{f.nivel}
                      <ChevronRight size={13} className="ml-auto text-gray-300 group-hover:text-gray-900" /></span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="py-8 text-center text-sm text-gray-400">Nadie en riesgo hoy. 🎉</p>}
      </Caja>

      <PanelDetalle pedido={pedido} periodo={periodo} sucursalId={sucursalId} sucursalNombre={sucursalNombre} onClose={() => setPedido(null)} />
      {cliente && (
        <DrawerCliente clienteId={cliente} isOpen={!!cliente} onClose={() => setCliente(null)}
          onEditar={() => router.push('/dashboard/clientes')} />
      )}
    </div>
  )
}