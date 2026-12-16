'use client'
// src/components/clientes/drawer/tabs/TabReservas.tsx
import { useState } from 'react'
import { estadoReserva } from '@/lib/estadoReserva'

interface Props { reservas: any[]; asistencias?: any[] }

// El criterio de cada estado vive en lib/estadoReserva.ts (el mismo para el encabezado y la actividad)
const ESTADO: Record<string, { t: string; c: string }> = {
  proxima:    { t: 'Reservada',          c: 'bg-indigo-50 text-indigo-700' },
  espera:     { t: 'En lista de espera', c: 'bg-sky-50 text-sky-700' },
  asistio:    { t: 'Llegó',              c: 'bg-emerald-50 text-emerald-700' },
  no_show:    { t: 'Faltó sin avisar',   c: 'bg-rose-50 text-rose-700' },
  cancelada:  { t: 'Canceló',            c: 'bg-gray-100 text-gray-500' },
  no_asistio: { t: 'No llegó',           c: 'bg-gray-100 text-gray-500' },
}
const SIN_CHECKIN = { t: 'Sin check-in', c: 'bg-amber-50 text-amber-700' }

const fechaHora = (d: Date) => {
  const hoy = new Date(); const man = new Date(); man.setDate(hoy.getDate() + 1)
  const mismo = (a: Date, b: Date) => a.toDateString() === b.toDateString()
  const hora = d.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false })
  if (mismo(d, hoy)) return `Hoy ${hora}`
  if (mismo(d, man)) return `Mañana ${hora}`
  return `${d.toLocaleDateString('es-MX', { day: 'numeric', month: 'short' }).replace('.', '')} ${hora}`
}

export default function TabReservas({ reservas, asistencias = [] }: Props) {
  const conEstado = reservas.map(r => ({ r, e: estadoReserva(r, asistencias) as string }))
  const proximas = conEstado.filter(x => x.e === 'proxima' || x.e === 'espera')
    .sort((a, b) => new Date(a.r.clases?.horario || a.r.created_at).getTime() - new Date(b.r.clases?.horario || b.r.created_at).getTime())
  const pasadas = conEstado.filter(x => x.e !== 'proxima' && x.e !== 'espera')
    .sort((a, b) => new Date(b.r.clases?.horario || b.r.created_at).getTime() - new Date(a.r.clases?.horario || a.r.created_at).getTime())

  const [vista, setVista] = useState<'proximas' | 'pasadas'>(proximas.length ? 'proximas' : 'pasadas')
  const lista = vista === 'proximas' ? proximas : pasadas

  const llego  = pasadas.filter(x => x.e === 'asistio').length
  const falto  = pasadas.filter(x => x.e === 'no_show').length
  const cancelo = pasadas.filter(x => x.e === 'cancelada').length

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        {[['Clases a las que llegó', llego], ['Faltó sin avisar', falto], ['Canceló', cancelo]].map(([t, v]) => (
          <div key={t as string} className="rounded-xl bg-gray-50 px-3 py-2">
            <p className="text-[11px] text-gray-500">{t}</p>
            <b className="text-base font-black text-gray-900">{v}</b>
          </div>
        ))}
      </div>

      <div className="flex gap-1.5">
        {([['proximas', `Próximas · ${proximas.length}`], ['pasadas', `Pasadas · ${pasadas.length}`]] as const).map(([k, t]) => (
          <button key={k} onClick={() => setVista(k)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${vista === k ? 'bg-[#171B24] text-white' : 'bg-gray-100 text-gray-500 hover:text-gray-800'}`}>
            {t}
          </button>
        ))}
      </div>

      {lista.length === 0 ? (
        <p className="rounded-[18px] bg-gray-50 px-4 py-8 text-center text-sm text-gray-400">
          {vista === 'proximas' ? 'No tiene clases reservadas por venir.' : 'Todavía no tiene clases pasadas.'}
        </p>
      ) : (
        <div>
          {lista.map(({ r, e }) => {
            const horario = r.clases?.horario ? new Date(r.clases.horario) : null
            const est = ESTADO[e] || SIN_CHECKIN
            const coach = r.clases?.staff ? `Coach ${r.clases.staff.nombre || ''} ${r.clases.staff.primer_apellido || ''}`.trim() : ''
            return (
              <div key={r.id} className="grid grid-cols-[100px_minmax(0,1fr)_auto] items-center gap-3 border-b border-gray-100 py-2.5 text-sm last:border-0">
                <b className="text-[13px] text-gray-900">{horario ? fechaHora(horario) : '—'}</b>
                <div className="min-w-0">
                  <b className="block truncate text-gray-900">{r.clases?.nombre_clase || 'Clase'}</b>
                  <p className="truncate text-xs text-gray-500">{[coach, r.clases?.sucursales?.nombre].filter(Boolean).join(' · ')}</p>
                </div>
                <span className={`whitespace-nowrap rounded-lg px-2 py-0.5 text-[11px] font-bold ${est.c}`}>{est.t}</span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}