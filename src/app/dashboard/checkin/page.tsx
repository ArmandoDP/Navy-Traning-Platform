'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase }            from '@/lib/supabase'
import { useSucursal }         from '@/context/SucursalContext'
import CheckinLayout           from '@/components/checkin/CheckinLayout'

export default function CheckinPage() {
  const { sucursalId, sucursalActiva, cargando: cargandoSuc } = useSucursal()
  const [checkins, setCheckins]        = useState<any[]>([])
  const [loading,  setLoading]         = useState(true)
  const ultimo = useRef(0)

  const fetchCheckins = useCallback(async () => {
    if (cargandoSuc) return
    const id = ++ultimo.current
    let q = supabase
      .from('asistencias')
      .select(`
        *, es_clase_muestra,
        clientes(nombre_completo, es_invitado),
        clases(nombre_clase, horario, duracion_minutos, tipo_clase),
        sucursales(nombre, color)
      `)
      .order('fecha_checkin', { ascending: false })
      .limit(50)

    if (sucursalId) q = q.eq('sucursal_id', sucursalId)

    const { data } = await q
    if (id !== ultimo.current) return                 // llegó una respuesta más nueva
    if (data) setCheckins(data)
    setLoading(false)
  }, [sucursalId, cargandoSuc])

  useEffect(() => {
    if (cargandoSuc) return
    fetchCheckins()

    // En vivo, solo los check-ins de ESTA sucursal (antes cualquier check-in de cualquier sucursal
    // recargaba la lista). Varios seguidos = una sola recarga.
    let t: ReturnType<typeof setTimeout> | null = null
    const recargar = () => { if (t) clearTimeout(t); t = setTimeout(fetchCheckins, 500) }
    const channel = supabase.channel(`checkins-${sucursalId ?? 'todas'}`)
      .on('postgres_changes', {
        event:  'INSERT',
        schema: 'public',
        table:  'asistencias',
        ...(sucursalId ? { filter: `sucursal_id=eq.${sucursalId}` } : {}),
      }, recargar)
      .subscribe()

    return () => { if (t) clearTimeout(t); supabase.removeChannel(channel) }
  }, [sucursalId, cargandoSuc, fetchCheckins])

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Check-in</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            Escanea el QR del cliente para registrar su asistencia
            {sucursalActiva && ` · ${sucursalActiva.nombre}`}
          </p>
        </div>
      </div>

      <CheckinLayout
        sucursalId={sucursalId}
        sucursalNombre={sucursalActiva?.nombre || 'Global'}
        checkins={checkins}
        loading={loading}
        onCheckin={fetchCheckins}
      />
    </div>
  )
}
