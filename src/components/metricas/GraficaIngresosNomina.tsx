'use client'
// src/components/metricas/GraficaIngresosNomina.tsx — barras de ingresos y nómina por día / semana / mes.
// Un solo eje (los dos son pesos). Al pasar el mouse: los dos montos y qué % de lo que entró se fue en nómina.
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import { dinero, dineroExacto } from '@/lib/metricas'

const NEGRO = '#171B24'
const GRIS = '#B8BEC9'
const TZ = 'America/Mexico_City'

function etiqueta(inicio: string, agrupado: 'day' | 'week' | 'month') {
  const d = new Date(`${inicio}T12:00:00`)
  const mes = d.toLocaleDateString('es-MX', { month: 'short', timeZone: TZ }).replace('.', '')
  if (agrupado === 'month') return mes.charAt(0).toUpperCase() + mes.slice(1)
  if (agrupado === 'week') return `${d.getDate()} ${mes}`
  return `${d.getDate()} ${mes}`
}

function Ayuda({ active, payload, agrupado }: any) {
  if (!active || !payload?.length) return null
  const p = payload[0].payload
  const pct = p.ingresos > 0 ? Math.round((p.nomina / p.ingresos) * 100) : null
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-xs shadow-lg">
      <p className="mb-1.5 font-extrabold text-gray-900">{agrupado === 'week' ? `Semana del ${p.etiqueta}` : p.etiqueta}</p>
      <p className="flex items-center justify-between gap-6 text-gray-600"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: NEGRO }} />Ingresos</span><b className="tabular-nums text-gray-900">{dineroExacto(p.ingresos)}</b></p>
      <p className="mt-0.5 flex items-center justify-between gap-6 text-gray-600"><span><i className="mr-1.5 inline-block h-2 w-2 rounded-sm" style={{ background: GRIS }} />Nómina</span><b className="tabular-nums text-gray-900">{dineroExacto(p.nomina)}</b></p>
      {pct != null && <p className="mt-1.5 border-t border-gray-100 pt-1.5 text-gray-500">La nómina fue <b className="text-gray-900">{pct}%</b> de lo que entró</p>}
    </div>
  )
}

export default function GraficaIngresosNomina({ serie, agrupado }: {
  serie: { inicio: string; ingresos: number; nomina: number }[]; agrupado: 'day' | 'week' | 'month'
}) {
  const datos = serie.map(s => ({ ...s, ingresos: Number(s.ingresos || 0), nomina: Number(s.nomina || 0), etiqueta: etiqueta(s.inicio, agrupado) }))
  if (!datos.length) return <p className="py-16 text-center text-sm text-gray-400">Sin datos en este periodo.</p>
  return (
    <div className="h-[230px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={datos} barGap={2} barCategoryGap="22%" margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#EEF0F3" />
          <XAxis dataKey="etiqueta" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: '#9CA3AF' }} interval="preserveStartEnd" minTickGap={8} />
          <YAxis tickLine={false} axisLine={false} width={52} tick={{ fontSize: 11, fill: '#9CA3AF' }} tickFormatter={v => dinero(v)} />
          <Tooltip cursor={{ fill: 'rgba(23,27,36,0.04)' }} content={<Ayuda agrupado={agrupado} />} />
          <Bar dataKey="ingresos" fill={NEGRO} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive animationDuration={600} />
          <Bar dataKey="nomina" fill={GRIS} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive animationDuration={600} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
