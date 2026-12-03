'use client'
// src/components/clases/MapaLugares.tsx — mapa del salón para ELEGIR lugares (el mismo plano que ve el cliente en la app).
// Los lugares ocupados por otra persona no se pueden elegir; los bloqueados tampoco.
// `liberables` son lugares cuya reserva se puede acomodar (por ejemplo los apartados de Fitpass sin persona): cuentan como libres.
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { CANALES } from './marca'

export interface LugarRoom { id: string; numero: string | number; fila: number; columna: number; tipo?: string; bloqueado?: boolean }

interface Props {
  roomId?:    string | null
  claseId?:   string | null          // si la clase ya existe, se marcan los lugares ocupados por sus reservas
  seleccion:  string[]               // ids de room_spots elegidos
  onCambio:   (ids: string[]) => void
  modo?:      'uno' | 'varios'
  liberables?: string[]
  max?:       number                 // máximo de lugares a elegir (modo varios)
  color?:     string
  onCargado?: (lugares: LugarRoom[]) => void
}

const CELDA = 44
const GAP   = 6

export default function MapaLugares({ roomId, claseId, seleccion, onCambio, modo = 'varios', liberables = [], max, color = CANALES.fitpass.color, onCargado }: Props) {
  const [layout, setLayout]     = useState<any[]>([])
  const [lugares, setLugares]   = useState<LugarRoom[]>([])
  const [ocupados, setOcupados] = useState<Record<string, string>>({})   // spot_id → quién lo tiene
  const [cargando, setCargando] = useState(false)
  const [aviso, setAviso]       = useState('')

  useEffect(() => {
    if (!roomId) { setLayout([]); setLugares([]); setOcupados({}); return }
    let vivo = true
    setCargando(true)
    Promise.all([
      supabase.from('rooms').select('layout, room_spots(id, numero, tipo, fila, columna, bloqueado)').eq('id', roomId).single(),
      claseId
        ? supabase.from('reservas').select('spot_id, estatus, origen, nombre_externo, clientes(nombre_completo)').eq('clase_id', claseId).not('spot_id', 'is', null)
        : Promise.resolve({ data: [] as any[] }),
    ]).then(([{ data: room }, { data: res }]: any) => {
      if (!vivo) return
      const spots: LugarRoom[] = room?.room_spots || []
      setLugares(spots)
      setLayout(Array.isArray(room?.layout) && room.layout.length ? room.layout : spots.map(s => ({ fila: s.fila, columna: s.columna, tipo: 'Spot' })))
      const mapa: Record<string, string> = {}
      for (const r of (res as any[]) || []) {
        if (['Cancelada', 'Cancelado'].includes(r.estatus)) continue
        mapa[r.spot_id] = r.clientes?.nombre_completo
          || (r.origen === 'Fitpass' ? 'Lugar apartado para Fitpass' : r.origen === 'Directa' ? `Reserva directa · ${r.nombre_externo || 'sin nota'}` : 'Reservado')
      }
      setOcupados(mapa)
      setCargando(false)
      onCargado?.(spots)
    })
    return () => { vivo = false }
  }, [roomId, claseId])

  if (!roomId) return <p className="rounded-xl bg-gray-50 p-4 text-center text-xs text-gray-400">Elige primero el salón para ver su mapa de lugares.</p>
  if (cargando) return <p className="py-8 text-center text-xs text-gray-400">Cargando el mapa del salón…</p>
  if (!lugares.length) return <p className="rounded-xl bg-gray-50 p-4 text-center text-xs text-gray-400">Este salón no tiene mapa de lugares.</p>

  const maxCol = layout.length ? Math.max(...layout.map(s => s.columna)) : 0
  const maxFil = layout.length ? Math.max(...layout.map(s => s.fila)) : 0

  const alternar = (id: string) => {
    setAviso('')
    if (modo === 'uno') { onCambio(seleccion[0] === id ? [] : [id]); return }
    if (seleccion.includes(id)) { onCambio(seleccion.filter(x => x !== id)); return }
    if (max !== undefined && seleccion.length >= max) { setAviso(`Solo puedes elegir ${max} ${max === 1 ? 'lugar' : 'lugares'}.`); return }
    onCambio([...seleccion, id])
  }

  return (
    <div>
      <div className="max-h-[46vh] overflow-auto rounded-2xl bg-gray-50 p-3">
        <div style={{ position: 'relative', width: (maxCol + 1) * (CELDA + GAP), height: (maxFil + 1) * (CELDA + GAP), margin: '0 auto' }}>
          {layout.map((celda: any, i: number) => {
            const left = celda.columna * (CELDA + GAP), top = celda.fila * (CELDA + GAP)
            const caja = { position: 'absolute' as const, left, top, width: CELDA, height: CELDA }
            if (celda.tipo === 'Coach')   return <div key={i} style={caja} className="grid place-items-center rounded-xl bg-gray-800 text-base">🎤</div>
            if (celda.tipo === 'Entrada') return <div key={i} style={caja} className="grid place-items-center rounded-xl bg-gray-100 text-base">🚪</div>
            const lugar = lugares.find(s => s.fila === celda.fila && s.columna === celda.columna)
            if (!lugar) return null
            const quien = ocupados[lugar.id]
            const ocupado = !!quien && !liberables.includes(lugar.id)
            const bloqueado = !!lugar.bloqueado
            const elegido = seleccion.includes(lugar.id)
            const apagado = ocupado || bloqueado
            return (
              <button key={i} type="button" style={{ ...caja, ...(elegido ? { background: color, borderColor: color } : {}) }}
                disabled={apagado} onClick={() => alternar(lugar.id)}
                title={ocupado ? `Ocupado: ${quien}` : bloqueado ? 'Bloqueado' : `Lugar ${lugar.numero}`}
                className={`rounded-xl border-2 text-xs font-black transition ${
                  elegido ? 'text-white'
                  : ocupado ? 'cursor-not-allowed border-rose-200 bg-rose-100 text-rose-400'
                  : bloqueado ? 'cursor-not-allowed border-gray-200 bg-gray-200 text-gray-400'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'}`}>
                {lugar.numero}
              </button>
            )
          })}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-gray-500">
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded border border-gray-300 bg-white" /> Libre</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded" style={{ background: color }} /> Elegido</span>
        <span className="flex items-center gap-1.5"><span className="h-3 w-3 rounded bg-rose-100" /> Ocupado o apartado</span>
      </div>
      {aviso && <p className="mt-1.5 text-[11px] font-bold text-rose-600">{aviso}</p>}
    </div>
  )
}
