'use client'
import { useState } from 'react'
import { X, PlayCircle } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { hoyCDMX } from '@/components/clientes/editar/utils'

interface Props {
  isOpen: boolean
  membresia: any
  clienteId: string
  onClose: () => void
  onSuccess: () => void
}

type TipoReanudacion = 'original' | 'proporcional'

const sumarDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const diasEntre = (a: string, b: string) =>
  Math.round((new Date(`${b}T12:00:00Z`).getTime() - new Date(`${a}T12:00:00Z`).getTime()) / 86400000)

export default function ModalReanudarMembresia({ isOpen, membresia, onClose, onSuccess }: Props) {
  const [tipo, setTipo] = useState<TipoReanudacion>('original')
  const [loading, setLoading] = useState(false)

  if (!isOpen || !membresia) return null

  // Todo en hora de CDMX (igual que el backend), para que la pausa no "se corra" un día
  const hoy = hoyCDMX()
  const sinFecha = !membresia.fecha_fin       // pausa de una membresía que aún espera su primera reserva
  const inicioPausa: string = membresia.fecha_inicio_pausa ? membresia.fecha_inicio_pausa.slice(0, 10) : hoy
  const programados: number = Number(membresia.dias_pausa_programados || 0)

  // Días realmente pausados (nunca más de los que se pausaron)
  let diasTranscurridosPausa = Math.max(0, diasEntre(inicioPausa, hoy))
  if (programados) diasTranscurridosPausa = Math.min(diasTranscurridosPausa, programados)

  const finOriginal: string | null = membresia.fecha_fin_original
    ? membresia.fecha_fin_original.slice(0, 10)
    : (membresia.fecha_fin ? membresia.fecha_fin.slice(0, 10) : null)

  const fechaOriginalCalculadaStr = finOriginal
  const fechaProporcionalCalculadaStr = finOriginal ? sumarDias(finOriginal, diasTranscurridosPausa) : null

  const handleReanudar = async () => {
    setLoading(true)
    try {
      // Todo se hace en el backend (fechas, permisos, Stripe, registro y aviso si algo falla)
      const { data: { session } } = await supabase.auth.getSession()
      const res = await fetch(`${process.env.NEXT_PUBLIC_BACKEND_URL}/membresias/reanudar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
        body: JSON.stringify({ membresia_id: membresia.id, tipo: sinFecha ? 'proporcional' : tipo }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.detail || 'No se pudo reanudar la membresía')
      setLoading(false)
      onSuccess()
      onClose()
    } catch (error: any) {
      alert('No se pudo reanudar la membresía: ' + error.message)
      setLoading(false)
    }
  }

  return (
    <>
      <div onClick={onClose} className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" />
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-5 pb-4 border-b border-gray-100">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-emerald-50 text-emerald-600 rounded-xl">
                <PlayCircle size={18} />
              </div>
              <h2 className="text-base font-black text-gray-900">Reanudar Membresía</h2>
            </div>
            <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400 transition">
              <X size={16} />
            </button>
          </div>

          {/* Form / Opción Selección */}
          <div className="p-6 space-y-4">
            {sinFecha ? (
              <p className="text-xs text-gray-600 font-medium">
                Esta membresía todavía no empieza su vigencia: al reanudarla vuelve a quedar en espera de su primera reserva, sin fecha de vencimiento.
              </p>
            ) : (
              <>
                <p className="text-xs text-gray-500 font-medium">
                  Selecciona cómo deseas ajustar el vencimiento al reactivar al cliente:
                </p>

                <div className="space-y-3">
                  {/* OPCIÓN 1: Restaurar vigencia original */}
                  <label
                    onClick={() => setTipo('original')}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                      tipo === 'original'
                        ? 'border-gray-900 bg-gray-50/80 shadow-sm'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="tipo_reanudacion"
                      checked={tipo === 'original'}
                      onChange={() => setTipo('original')}
                      className="mt-1 text-gray-900 focus:ring-gray-900 cursor-pointer"
                    />
                    <div>
                      <p className="text-xs font-bold text-gray-900">Restaurar vigencia original</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Deshace la pausa (útil si fue por error): vuelve al vencimiento que tenía antes (<span className="font-semibold text-gray-700">{fechaOriginalCalculadaStr}</span>).
                      </p>
                    </div>
                  </label>

                  {/* OPCIÓN 2: Ajuste proporcional por pausa */}
                  <label
                    onClick={() => setTipo('proporcional')}
                    className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition ${
                      tipo === 'proporcional'
                        ? 'border-gray-900 bg-gray-50/80 shadow-sm'
                        : 'border-gray-200 hover:border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="tipo_reanudacion"
                      checked={tipo === 'proporcional'}
                      onChange={() => setTipo('proporcional')}
                      className="mt-1 text-gray-900 focus:ring-gray-900 cursor-pointer"
                    />
                    <div>
                      <p className="text-xs font-bold text-gray-900">Ajuste proporcional por pausa</p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Suma únicamente los <span className="font-bold text-indigo-600">{diasTranscurridosPausa} días</span> que estuvo pausada. Nueva fecha: <span className="font-bold text-indigo-600">{fechaProporcionalCalculadaStr}</span>.
                      </p>
                    </div>
                  </label>
                </div>
                {membresia.stripe_subscription_id && (
                  <p className="text-[11px] text-gray-500">El siguiente cobro de Stripe se recorre a la nueva fecha (se aplica en unos minutos).</p>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          <div className="px-6 py-4 border-t border-gray-100 flex gap-3">
            <button
              onClick={onClose}
              className="flex-1 py-2.5 border border-gray-200 rounded-xl text-xs font-bold text-gray-700 hover:bg-gray-50 transition"
            >
              Cancelar
            </button>
            <button
              onClick={handleReanudar}
              disabled={loading}
              className="flex-1 py-2.5 bg-gray-900 rounded-xl text-xs font-bold text-white hover:bg-gray-800 disabled:opacity-40 transition"
            >
              {loading ? 'Reanudando...' : 'Reanudar Plan'}
            </button>
          </div>
        </div>
      </div>
    </>
  )
}
