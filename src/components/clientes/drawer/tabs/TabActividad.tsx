'use client'
// src/components/clientes/drawer/tabs/TabActividad.tsx — todo lo que ha pasado con el cliente (va abajo de las notas)
import { useState } from 'react'
import { Calendar, Check, Mail, CreditCard, X, Clock } from 'lucide-react'
import { estadoReserva } from '@/lib/estadoReserva'

interface Props {
  reservas:       any[]
  pagos:          any[]
  comunicaciones: any[]
  asistencias?:   any[]
}

type TipoEv = 'reserva' | 'asistencia' | 'falta' | 'comunicacion' | 'pago'
interface Evento { fecha: Date; tipo: TipoEv; titulo: string; subtitulo: string }

const ICONO: Record<TipoEv, { i: any; c: string }> = {
  reserva:      { i: Calendar,   c: 'bg-gray-100 text-gray-600' },
  asistencia:   { i: Check,      c: 'bg-emerald-50 text-emerald-600' },
  falta:        { i: X,          c: 'bg-rose-50 text-rose-600' },
  comunicacion: { i: Mail,       c: 'bg-sky-50 text-sky-600' },
  pago:         { i: CreditCard, c: 'bg-indigo-50 text-indigo-600' },
}

export default function TabActividad({ reservas, pagos, comunicaciones, asistencias = [] }: Props) {
  const [verTodo, setVerTodo] = useState(false)
  const ahora = Date.now()

  const eventos: Evento[] = [
    ...reservas.map(r => {
      const e = estadoReserva(r, asistencias)
      const clase = r.clases?.nombre_clase || 'clase'
      const coach = r.clases?.staff ? `Coach ${r.clases.staff.nombre || ''} ${r.clases.staff.primer_apellido || ''}`.trim() : null
      return {
        fecha: new Date(r.clases?.horario || r.created_at),
        tipo: (e === 'asistio' ? 'asistencia' : e === 'no_show' ? 'falta' : 'reserva') as TipoEv,
        titulo: e === 'asistio' ? `Llegó a ${clase}`
          : e === 'cancelada' ? `Canceló ${clase}`
          : e === 'no_show'   ? `Faltó sin avisar a ${clase}`
          : e === 'proxima'   ? `Reservó ${clase}`
          : e === 'espera'    ? `En lista de espera de ${clase}`
          : `Reserva de ${clase}`,
        subtitulo: [coach, r.clases?.sucursales?.nombre].filter(Boolean).join(' · '),
      }
    }),
    ...pagos.map(p => ({
      fecha: new Date(p.fecha_pago),
      tipo: 'pago' as TipoEv,
      titulo: `${p.estatus === 'Fallido' ? 'Pago que no pasó' : 'Pagó'}: ${p.concepto || 'membresía'}`,
      subtitulo: [`$${Number(p.monto || 0).toLocaleString('es-MX')}`, p.metodo_pago, p.sucursales?.nombre].filter(Boolean).join(' · '),
    })),
    ...comunicaciones.map(c => ({
      fecha: new Date(c.created_at),
      tipo: 'comunicacion' as TipoEv,
      titulo: `Se le envió: ${c.asunto || 'mensaje'}`,
      subtitulo: [c.tipo ? String(c.tipo).toUpperCase() : null, c.origen, c.estado].filter(Boolean).join(' · '),
    })),
  ].filter(e => !isNaN(e.fecha.getTime()))
   .sort((a, b) => b.fecha.getTime() - a.fecha.getTime())

  const lista = verTodo ? eventos : eventos.slice(0, 25)

  return (
    <div>
      <p className="text-sm font-black text-gray-900">Todo lo que ha pasado</p>
      <p className="mb-2 text-xs text-gray-500">Reservas, entradas, pagos y correos, del más reciente al más antiguo.</p>
      {eventos.length === 0 ? (
        <p className="rounded-[18px] bg-gray-50 px-4 py-5 text-center text-sm text-gray-400">Sin actividad registrada.</p>
      ) : (
        <>
          {lista.map((e, i) => {
            const I = ICONO[e.tipo]
            const futuro = e.fecha.getTime() > ahora
            return (
              <div key={i} className="flex items-center gap-3 border-b border-gray-100 py-2.5 last:border-0">
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl ${I.c}`}><I.i size={15} /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-bold text-gray-900">{e.titulo}</p>
                  {e.subtitulo && <p className="truncate text-xs text-gray-500">{e.subtitulo}</p>}
                </div>
                <div className="shrink-0 text-right text-[11px] text-gray-400">
                  <p className="flex items-center justify-end gap-1">{futuro && <Clock size={10} />}
                    {e.fecha.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                  <p>{e.fecha.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</p>
                </div>
              </div>
            )
          })}
          {eventos.length > 25 && (
            <button onClick={() => setVerTodo(v => !v)} className="mt-2 w-full rounded-xl bg-gray-50 py-2 text-xs font-bold text-gray-600 hover:bg-gray-100">
              {verTodo ? 'Ver menos' : `Ver todo (${eventos.length})`}
            </button>
          )}
        </>
      )}
    </div>
  )
}