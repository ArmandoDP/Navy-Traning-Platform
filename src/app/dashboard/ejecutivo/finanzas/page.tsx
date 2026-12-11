'use client'
// src/app/dashboard/ejecutivo/finanzas/page.tsx — Finanzas: ¿cuánto entra, cuánto se va y qué queda?
// Números del backend (/metricas/finanzas → metricas.sql). Todo número con lista detrás se puede tocar.
// Resultado = ingresos − nómina − comisiones − costo de lo vendido en The Galley (sin renta ni servicios:
// esos no están en el sistema).
import { useState } from 'react'
import { motion } from 'framer-motion'
import { Info } from 'lucide-react'
import { Caja, Kpi, Delta, Punto, LeyendaSemaforo, BarraFila, Mini, Tocable, NEGRO } from '@/components/metricas/ui'
import { Pestanas, Encabezado, useTablero, AntesDeDatos, AvisoError } from '@/components/metricas/Tablero'
import GraficaIngresosNomina from '@/components/metricas/GraficaIngresosNomina'
import PanelDetalle from '@/components/metricas/PanelDetalle'
import { useAuth } from '@/context/AuthContext'
import { Finanzas, PedidoDetalle, pedirFinanzas, dinero, dineroExacto, numero, pct, fechaCorta } from '@/lib/metricas'

const GRIS = '#B8BEC9'
const resta = (n: number) => Math.round(n) ? `−${dineroExacto(Math.round(n))}` : <span className="text-gray-300">—</span>
const COLOR_ORIGEN: Record<string, string> = {
  'Membresías': NEGRO, 'Paquetes': '#4B5563', 'The Galley': '#F97316', 'Otros': '#9CA3AF',
}

export default function FinanzasPage() {
  const t = useTablero<Finanzas>(pedirFinanzas)
  const { datos, cargando, periodo, sucursalId, sucursales, setSucursalActiva, sucursalNombre } = t
  const [pedido, setPedido] = useState<PedidoDetalle | null>(null)
  const { staff } = useAuth()
  const abrir = (p: PedidoDetalle) => setPedido(p)

  if (!datos) return <AntesDeDatos t={t} />

  const { kpis: K, periodo: P, galley: G, fallidos: F } = datos
  const maxOrigen = Math.max(1, ...datos.origen.map(o => o.monto))
  const maxMetodo = Math.max(1, ...datos.metodos.map(m => m.monto))
  const maxProx = Math.max(1, ...datos.proximos.map(p => p.automatico + p.vencen))
  const maxTop = Math.max(1, ...G.top.map(x => x.monto))

  return (
    <div className={`mx-auto max-w-[1500px] px-6 py-7 transition-opacity ${cargando ? 'opacity-60' : ''}`}>
      <Pestanas />
      <Encabezado titulo="Finanzas" fechas={P} generado={datos.generado} cargando={cargando} periodo={periodo}
        elegirPeriodo={t.elegirPeriodo} sucursalNombre={sucursalNombre} onRefrescar={() => t.cargar(true)}
        onDescargar={async () => {
          const { descargarTablero } = await import('@/lib/excelTableros')
          await descargarTablero('finanzas', datos, { sucursal: sucursalNombre, sucursalId, periodo,
            generadoPor: staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined })
        }} />
      <AvisoError error={t.error} />

      {/* ── Los 5 números ── */}
      <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-5">
        <Kpi oscuro orden={0} titulo="Ingresos" valor={dinero(K.ingresos)} onClick={() => abrir({ lista: 'ingresos' })}
          detalle={<><Delta v={K.var_ingresos} oscuro /> membresías {dinero(K.membresias)} · Galley {dinero(K.galley)}</>} />
        <Kpi orden={1} titulo="Nómina" valor={dinero(K.nomina)}
          detalle={<><Punto s={K.semaforo_nomina} /><b className="text-gray-900">{pct(K.nomina_pct)}</b> de lo que entró{K.nomina_incompleta && <span className="font-bold text-amber-600"> · incompleta</span>}</>} />
        <Kpi orden={2} titulo="Comisiones y costos" valor={dinero(K.comisiones + K.costo_galley)}
          detalle={<>cobro con tarjeta {dinero(K.comisiones)} · insumos Galley {dinero(K.costo_galley)}</>} />
        <Kpi orden={3} titulo="Resultado" valor={dinero(K.resultado)}
          detalle={<><Punto s={K.semaforo_margen} /><Delta v={K.var_resultado} /> · margen <b className="text-gray-900">{pct(K.margen)}</b></>} />
        <Kpi orden={4} titulo="Entran próx. 30 días" valor={dinero(K.proximos_30)} onClick={K.proximos_30 ? () => abrir({ lista: 'proximos_cobros' }) : undefined}
          detalle={<>{K.proximos_30 ? `${Math.round((K.proximos_auto / K.proximos_30) * 100)}%` : '—'} con cobro automático · el resto si renuevan</>} />
      </div>

      <p className="-mt-1 mb-4 flex items-center gap-1.5 text-[11.5px] text-gray-400">
        <Info size={13} /> Resultado = ingresos − nómina − comisiones − insumos de The Galley. No incluye renta, servicios ni lo que pagan Wellhub y TotalPass: no están en el sistema.
      </p>

      {/* ── Entra vs. sale · ¿De dónde viene el dinero? ── */}
      <div className="mb-4 grid gap-3.5 lg:grid-cols-[2fr_1fr]">
        <Caja titulo="Lo que entra contra la nómina">
          <div className="mb-2 flex gap-4 text-[11px] font-semibold text-gray-500">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: NEGRO }} />Ingresos</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: GRIS }} />Nómina</span>
          </div>
          <GraficaIngresosNomina serie={datos.serie} agrupado={P.agrupado} />
        </Caja>

        <Caja titulo="¿De dónde viene el dinero?">
          {datos.origen.map(o => (
            <BarraFila key={o.nombre} nombre={o.nombre} valor={dinero(o.monto)} pct={(o.monto / maxOrigen) * 100} color={COLOR_ORIGEN[o.nombre] || NEGRO} />
          ))}
          <div className="mt-4 border-t border-gray-100 pt-4">
            <p className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-gray-400">Cómo pagan</p>
            {datos.metodos.map(m => (
              <BarraFila key={m.metodo} nombre={m.metodo} valor={dinero(m.monto)} pct={(m.monto / maxMetodo) * 100} color={GRIS}
                onClick={() => abrir({ lista: 'pagos_metodo', extra: m.metodo, titulo: `Pagos con ${m.metodo.toLowerCase()}` })} />
            ))}
            <p className="mt-2 text-[11.5px] text-gray-400">Comisiones de cobro: <b className="text-gray-700">{dineroExacto(Math.round(K.comisiones))}</b> · ticket promedio <b className="text-gray-700">{K.ticket == null ? '—' : dinero(K.ticket)}</b></p>
          </div>
        </Caja>
      </div>

      {/* ── Por sucursal ── */}
      {!sucursalId && datos.sucursales.length > 1 && (
        <Caja titulo="Resultado por sucursal" accion="cada sucursal como un negocio · clic para entrar" className="mb-4">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-[13px]">
              <thead>
                <tr className="text-left text-[10px] font-extrabold uppercase tracking-wide text-gray-400">
                  {['Sucursal', 'Ingresos', 'Nómina', 'Comisiones', 'Insumos Galley', 'Resultado', 'Margen'].map(h => <th key={h} className="px-2 py-2">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {datos.sucursales.map((s, i) => {
                  const suc = sucursales.find(x => x.id === s.id)
                  return (
                    <motion.tr key={s.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.04 * i }}
                      onClick={suc ? () => setSucursalActiva(suc) : undefined}
                      className={`border-t border-gray-100 transition ${suc ? 'cursor-pointer hover:bg-gray-50' : ''}`}>
                      <td className="px-2 py-3 font-semibold text-gray-900">
                        <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full align-middle" style={{ background: s.color || '#9CA3AF' }} />{s.nombre}
                      </td>
                      <td className="px-2 py-3 tabular-nums">{dineroExacto(Math.round(s.ingresos))}</td>
                      <td className="px-2 py-3 tabular-nums text-gray-600">{resta(s.nomina)}</td>
                      <td className="px-2 py-3 tabular-nums text-gray-600">{resta(s.comisiones)}</td>
                      <td className="px-2 py-3 tabular-nums text-gray-600">{resta(s.costo_galley)}</td>
                      <td className={`px-2 py-3 font-black tabular-nums ${s.resultado < 0 ? 'text-rose-600' : 'text-gray-900'}`}>{dineroExacto(Math.round(s.resultado))}</td>
                      <td className="px-2 py-3 tabular-nums"><Punto s={s.semaforo} />{pct(s.margen)}{s.incompleta && <span className="ml-1.5 text-[11px] font-bold text-amber-600">nómina incompleta</span>}</td>
                    </motion.tr>
                  )
                })}
              </tbody>
            </table>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <LeyendaSemaforo />
              <span className="text-[11px] text-gray-400">Margen en meta: 40% o más · vigilar: 25 a 40%</span>
            </div>
          </div>
        </Caja>
      )}

      {/* ── Próximos cobros · The Galley · Pagos fallidos ── */}
      <div className="grid gap-3.5 lg:grid-cols-3">
        <Caja titulo="Cobros de las próximas 4 semanas" accion={K.proximos_30 ? 'ver quiénes' : undefined}
          onAccion={K.proximos_30 ? () => abrir({ lista: 'proximos_cobros' }) : undefined}>
          <div className="flex h-[170px] items-end gap-3">
            {datos.proximos.map((p, i) => (
              <div key={p.inicio} className="flex flex-1 flex-col items-center gap-1.5" title={`Automático ${dineroExacto(p.automatico)} · si renuevan ${dineroExacto(p.vencen)}`}>
                <span className="text-[11px] font-extrabold tabular-nums text-gray-900">{dinero(p.automatico + p.vencen)}</span>
                <div className="flex w-full flex-col justify-end gap-[2px]" style={{ height: 120 }}>
                  <motion.div className="w-full rounded-t-md" style={{ background: GRIS }}
                    initial={{ height: 0 }} animate={{ height: (p.vencen / maxProx) * 120 }} transition={{ duration: 0.5, delay: i * 0.05 }} />
                  <motion.div className="w-full rounded-b-sm" style={{ background: NEGRO }}
                    initial={{ height: 0 }} animate={{ height: (p.automatico / maxProx) * 120 }} transition={{ duration: 0.5, delay: i * 0.05 }} />
                </div>
                <span className="text-[11px] text-gray-400">{fechaCorta(p.inicio)}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-4 text-[11px] font-semibold text-gray-500">
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: NEGRO }} />Cobro automático</span>
            <span className="flex items-center gap-1.5"><i className="h-2 w-2 rounded-sm" style={{ background: GRIS }} />Vencen (si renuevan)</span>
          </div>
        </Caja>

        <Caja titulo="The Galley">
          <div className="grid grid-cols-3 gap-2">
            <Mini titulo="Vendido" valor={dinero(G.ventas)} />
            <Mini titulo="Insumos" valor={dinero(G.costo)} />
            <Mini titulo="Margen" valor={pct(G.margen)} />
          </div>
          <p className="mb-1 mt-4 text-[11px] font-extrabold uppercase tracking-wide text-gray-400">Lo que más se vende</p>
          {G.top.map(x => (
            <BarraFila key={x.producto} nombre={x.producto} valor={dinero(x.monto)} pct={(x.monto / maxTop) * 100} color="#F97316" />
          ))}
          <p className="mt-2 text-[11.5px] text-gray-400">{numero(G.tickets)} tickets · {dinero(G.tickets ? G.ventas / G.tickets : 0)} en promedio</p>
          {G.pendientes > 0 && (
            <Tocable onClick={() => abrir({ lista: 'galley_pendientes' })}
              className="mt-3 block w-full rounded-xl bg-amber-50 px-3 py-2.5 text-[12px] font-bold text-amber-800">
              {G.pendientes} {G.pendientes === 1 ? 'cobro a tarjeta' : 'cobros a tarjeta'} sin confirmar ({dinero(G.pendientes_monto)}): revisar
            </Tocable>
          )}
        </Caja>

        <Caja titulo="Pagos fallidos" accion={F.fallaron ? 'ver todos' : undefined}
          onAccion={F.fallaron ? () => abrir({ lista: 'pagos_fallidos' }) : undefined}>
          <div className="grid grid-cols-2 gap-2">
            <Mini titulo="Fallaron" valor={numero(F.fallaron)} color={F.fallaron ? '#dc2626' : undefined}
              onClick={F.fallaron ? () => abrir({ lista: 'pagos_fallidos' }) : undefined} />
            <Mini titulo="Dinero en riesgo" valor={dinero(F.monto)} />
            <Mini titulo="Se recuperaron" valor={numero(F.recuperados)} color={F.recuperados ? '#16a34a' : undefined} />
            <Mini titulo="Recuperado" valor={dinero(F.recuperado_monto)} />
          </div>
          <p className="mt-3 text-[11.5px] text-gray-400">"Se recuperaron" = el cliente pagó después del cobro fallido, en el mismo periodo.</p>
        </Caja>
      </div>

      <PanelDetalle pedido={pedido} periodo={periodo} sucursalId={sucursalId} sucursalNombre={sucursalNombre} onClose={() => setPedido(null)} />
    </div>
  )
}