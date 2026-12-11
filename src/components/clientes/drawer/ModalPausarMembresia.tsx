'use client'
import { useState } from 'react'
import { X, Snowflake, Calendar, Hourglass } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { hoyCDMX } from '@/components/clientes/editar/utils'

interface Props {
  isOpen: boolean
  membresia: any
  clienteId: string
  onClose: () => void
  onSuccess: () => void
}

const MOTIVOS = ['Solicitud del cliente', 'Lesión / Incapacidad médica', 'Viaje', 'Otro']

// Suma días a una fecha 'YYYY-MM-DD' sin que la zona horaria la mueva de día
const sumarDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

export default function ModalPausarMembresia({ isOpen, membresia, clienteId, onClose, onSuccess }: Props) {
  const [dias, setDias] = useState<number>(10)
  const [motivo, setMotivo] = useState<string>(MOTIVOS[0])
  const [notas, setNotas] = useState<string>('')
  // Solo para membresías que aún no empiezan su vigencia (sin fecha de fin: los días cuentan desde la primera reserva)
  const [modo, setModo] = useState<'congelar_espera' | 'empezar_hoy'>('congelar_espera')
  const [loading, setLoading] = useState(false)

  if (!isOpen || !membresia) return null

  const hoy = hoyCDMX()
  // La elección solo existe para membresías que aún no hacen su primera reserva
  const sinFecha = !!membresia.activacion_pendiente
  const vigencia: number = membresia.paquetes?.vigencia_dias || 30
  const finActual: string | null = membresia.fecha_fin ? membresia.fecha_fin.slice(0, 10) : null

  const nuevaFin = sinFecha
    ? (modo === 'empezar_hoy' ? sumarDias(hoy, vigencia + dias) : (finActual ? sumarDias(finActual, dias) : null))
    : (finActual ? sumarDias(finActual, dias) : null)
  const regresa = sumarDias(hoy, dias)

  const handlePausar = async () => {
    if (dias <= 0) { alert('Ingresa un número de días válido.'); return }
    setLoading(true)
    try {
      // Todo se hace en el backend (fechas en hora de CDMX, permisos, registro y aviso si algo falla)
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/membresias/pausar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ membresia_id: membresia.id, dias, motivo, notas, ...(sinFecha ? { modo } : {}) }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'No se pudo pausar la membresía')
      setLoading(false)
      onSuccess()
      onClose()
    } catch (error: any) {
      alert('No se pudo pausar la membresía: ' + error.message)
      setLoading(false)
    }
  }

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden max-h-[92vh] overflow-y-auto">
          <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-blue-50 text-blue-600 rounded-xl">
                <Snowflake size={18} />
              </div>
              <h2 className="text-base font-black text-gray-900">Pausar Membresía</h2>
            </div>
            <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 transition">
              <X size={16} />
            </button>
          </div>

          <div className="p-6 space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Número de días a pausar *</label>
              <input
                type="number"
                min="1"
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-gray-50 font-bold"
                value={dias}
                onChange={e => setDias(Math.max(1, parseInt(e.target.value) || 0))}
              />
            </div>

            {sinFecha && (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-gray-700">
                  <Hourglass size={13} className="text-amber-500" /> Esta membresía aún no empieza (espera su primera reserva)
                </div>
                <p className="text-[11px] text-gray-500">Sus días de vigencia cuentan desde la primera reserva. Elige qué pasa con la pausa:</p>
                {([
                  ['congelar_espera', 'Congelar la espera', 'No se le pone fecha de vencimiento. Queda pausada y, al reanudarla, sigue esperando su primera reserva como antes.'],
                  ['empezar_hoy', 'Empezar a contar desde hoy', `Su vigencia empieza hoy (${vigencia} días) y la pausa se suma al final.`],
                ] as const).map(([v, t, d]) => (
                  <label key={v} onClick={() => setModo(v)}
                    className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer transition ${modo === v ? 'border-gray-900 bg-gray-50/80' : 'border-gray-200 hover:border-gray-300'}`}>
                    <input type="radio" checked={modo === v} onChange={() => setModo(v)} className="mt-1 cursor-pointer" />
                    <div>
                      <p className="text-xs font-bold text-gray-900">{t}</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">{d}</p>
                    </div>
                  </label>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Motivo de la pausa</label>
              <select
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-gray-50 cursor-pointer"
                value={motivo}
                onChange={e => setMotivo(e.target.value)}
              >
                {MOTIVOS.map(m => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-gray-700">Notas / Detalles opcionales</label>
              <textarea
                rows={2}
                placeholder="Añade notas o aclaraciones de la pausa..."
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-gray-50 resize-none"
                value={notas}
                onChange={e => setNotas(e.target.value)}
              />
            </div>

            <div className="bg-blue-50/60 border border-blue-100 rounded-xl p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs text-blue-900 font-bold">
                <Calendar size={13} /> Previsualización del cambio
              </div>
              <p className="text-xs text-gray-600">
                Pausa de hoy ({hoy}) a {regresa}; se reanuda sola ese día.
              </p>
              {sinFecha ? (
                modo === 'empezar_hoy'
                  ? <p className="text-xs text-blue-700 font-bold">Vencimiento: <span className="underline">{nuevaFin}</span> ({vigencia} días + {dias} de pausa)</p>
                  : <p className="text-xs text-blue-700 font-bold">{nuevaFin
                      ? <>Su plazo de espera se recorre a <span className="underline">{nuevaFin}</span> (+{dias} días).</>
                      : 'Sin fecha de vencimiento: sigue esperando su primera reserva.'}</p>
              ) : (
                <>
                  <p className="text-xs text-gray-600">Vencimiento actual: <span className="font-semibold text-gray-800">{finActual}</span></p>
                  <p className="text-xs text-blue-700 font-bold">Nuevo vencimiento: <span className="underline">{nuevaFin}</span> (+{dias} días)</p>
                </>
              )}
              {membresia.stripe_subscription_id && nuevaFin && (
                <p className="text-[11px] text-gray-500">El siguiente cobro de Stripe se recorre a esa fecha (se aplica en unos minutos).</p>
              )}
            </div>
          </div>

          <div className="px-6 py-4 border-t border-gray-100 flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50 transition"
            >
              Cancelar
            </button>
            <button
              onClick={handlePausar}
              disabled={loading || dias <= 0}
              className="flex-1 py-2.5 bg-gray-900 rounded-xl text-sm font-bold text-white hover:bg-gray-800 disabled:opacity-40 transition"
            >
              {loading ? 'Guardando...' : 'Confirmar Pausa'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
