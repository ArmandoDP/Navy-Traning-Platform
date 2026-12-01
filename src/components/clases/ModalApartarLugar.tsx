'use client'
// src/components/clases/ModalApartarLugar.tsx — apartar UN lugar más para Fitpass, eligiéndolo en el mapa del salón.
// (Antes el "+" apartaba un lugar cualquiera; ahora el staff elige cuál.)
import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Loader2 } from 'lucide-react'
import { backend } from '@/lib/backend'
import MapaLugares, { LugarRoom } from './MapaLugares'
import { NEGRO, CANALES } from './marca'

export default function ModalApartarLugar({ abierto, clase, onClose, onListo }:
  { abierto: boolean; clase: any; onClose: () => void; onListo: (msg: string) => void }) {
  const [sel, setSel] = useState<string[]>([])
  const [lugares, setLugares] = useState<LugarRoom[]>([])
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => { if (abierto) { setSel([]); setError(null) } }, [abierto])

  const numero = lugares.find(l => l.id === sel[0])?.numero

  const guardar = async () => {
    if (!sel[0]) return
    setGuardando(true); setError(null)
    try {
      await backend('/fitpass/agregar', { body: { clase_id: clase.id, spot_id: sel[0] } })
      onListo(`Lugar ${numero ?? ''} apartado para Fitpass.`.replace('  ', ' '))
    } catch (e: any) { setError(e.message) }
    setGuardando(false)
  }

  return (
    <AnimatePresence>
      {abierto && (
        <motion.div className="fixed inset-0 z-[80] grid place-items-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <div className="absolute inset-0 bg-gray-900/45 backdrop-blur-[2px]" onClick={() => !guardando && onClose()} />
          <motion.div className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl"
            initial={{ y: 20, scale: 0.97 }} animate={{ y: 0, scale: 1 }} exit={{ y: 10, opacity: 0 }} transition={{ type: 'spring', stiffness: 340, damping: 30 }}>
            <header className="flex items-start justify-between gap-3 px-6 py-5 text-white" style={{ background: NEGRO }}>
              <div>
                <h3 className="flex items-center gap-2 text-lg font-black tracking-tight">
                  <span className="grid h-7 w-7 place-items-center rounded-lg text-xs font-black" style={{ background: CANALES.fitpass.color }}>F</span>
                  Apartar un lugar para Fitpass
                </h3>
                <p className="mt-0.5 text-xs text-white/55">{(clase?.nombre_clase || '').trim()}</p>
              </div>
              <button onClick={onClose} disabled={guardando} className="grid h-8 w-8 place-items-center rounded-xl text-white/60 hover:bg-white/10 hover:text-white"><X size={16} /></button>
            </header>

            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-6">
              <p className="text-sm text-gray-600">Elige en el mapa el lugar que quieres apartar. Se verá ocupado en la app, Wellhub y TotalPass.</p>
              <MapaLugares roomId={clase?.room_id} claseId={clase?.id} modo="uno" seleccion={sel} onCambio={setSel} onCargado={setLugares} />
              <p className="text-xs font-bold text-gray-700">{numero ? `Lugar elegido: ${numero}` : 'Toca un lugar libre'}</p>
              {error && <p className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</p>}
            </div>

            <footer className="flex gap-2 border-t border-gray-100 px-6 py-4">
              <button onClick={onClose} disabled={guardando} className="flex-1 rounded-xl border border-gray-200 py-3 text-sm font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40">Cancelar</button>
              <button onClick={guardar} disabled={guardando || !sel[0]}
                className="flex flex-[1.4] items-center justify-center gap-2 rounded-xl py-3 text-sm font-black text-white hover:brightness-110 disabled:opacity-40" style={{ background: CANALES.fitpass.color }}>
                {guardando && <Loader2 size={15} className="animate-spin" />} Apartar lugar
              </button>
            </footer>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
