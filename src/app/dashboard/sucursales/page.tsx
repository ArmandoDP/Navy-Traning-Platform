'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/context/SucursalContext'
import SucursalCardTop from '@/components/sucursales/SucursalCardTop'
import SucursalCardDetalle from '@/components/sucursales/SucursalCardDetalle'
import DrawerSucursal from '@/components/sucursales/DrawerSucursal'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface Sucursal {
  id: string
  nombre: string
  ciudad: string
  direccion: string
  gerente: string
  telefono: string
  email: string
  capacidad: number
  estatus: string
  created_at: string
  color: string
}

interface SucursalStats extends Sucursal {
  ingresos: number
  crecimiento: number
  retencion: number
  totalClientes: number
  activos: number
  lost: number
  failed: number
  expired: number
}

// ─── Componente ───────────────────────────────────────────────────────────────
export default function SucursalesPage() {
  const [todas, setSucursales]        = useState<SucursalStats[]>([])
  // Dirección ve todas; los demás, solo las suyas
  const { sucursales: mias, puedeGlobal, cargando: cargandoPermisos } = useSucursal()
  const sucursales = puedeGlobal ? todas : todas.filter(s => mias.some(m => m.id === s.id))
  const [loading, setLoading]         = useState(true)
  const [modalOpen, setModalOpen]     = useState(false)
  const [sucursalEdit, setSucursalEdit] = useState<any>(null)

  // ── Fetch ──────────────────────────────────────────────────────────────────
  // Dos consultas al mismo tiempo: las sucursales y sus números ya calculados en la base
  // (antes se bajaban todos los clientes y pagos de cada sucursal al navegador, una tras otra).
  const fetchSucursales = async () => {
    const [{ data: suc, error }, { data: res }] = await Promise.all([
      supabase.from('sucursales').select('*').order('created_at', { ascending: true }),
      supabase.rpc('sucursales_resumen'),
    ])
    if (error || !suc) { setLoading(false); return }
    const r: Record<string, any> = (res as any) || {}

    setSucursales(suc.map((s: any) => {
      const x = r[s.id] || {}
      const totalClientes = x.totalClientes || 0
      const activos = x.activos || 0, lost = x.lost || 0, failed = x.failed || 0
      const mes = Number(x.mes || 0), anterior = Number(x.anterior || 0)
      return {
        ...s,
        ingresos:    Number(x.ingresos || 0),
        crecimiento: anterior > 0 ? Math.round(((mes - anterior) / anterior) * 100) : 0,
        retencion:   totalClientes > 0 ? Math.round((activos / totalClientes) * 100) : 0,
        totalClientes, activos, lost, failed,
        expired: Math.max(totalClientes - activos - lost - failed, 0),
      }
    }))
    setLoading(false)
  }

  useEffect(() => { fetchSucursales() }, [])

  const handleEditar = (s: SucursalStats) => {
    setSucursalEdit(s)
    setModalOpen(true)
  }

  const handleCerrarModal = () => {
    setModalOpen(false)
    setSucursalEdit(null)
  }

  if (loading || cargandoPermisos) return <div className="p-10 text-zinc-500 italic">Cargando sucursales Navy...</div>

  return (
    <div className="p-6 space-y-6 bg-zinc-50 min-h-screen">

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-black text-zinc-900">Sucursales</h1>
          <p className="text-zinc-400 text-sm mt-0.5">Visión general de todas las sucursales</p>
        </div>
        <button
          onClick={() => { setSucursalEdit(null); setModalOpen(true) }}
          className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl font-bold text-sm flex items-center gap-2 transition"
        >
          + Nueva sucursal
        </button>
      </div>

      {/* Cards top — ingresos rápidos */}
      {sucursales.length > 0 && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {sucursales.map(s => (
            <SucursalCardTop
              key={s.id}
              nombre={s.nombre}
              ciudad={s.ciudad}
              ingresos={s.ingresos}
              crecimiento={s.crecimiento}
              color={s.color}
            />
          ))}
        </div>
      )}

      {/* Cards detalle */}
      {sucursales.length === 0 ? (
        <div className="text-center py-20 text-zinc-400 italic">
          No hay sucursales registradas. ¡Crea la primera!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sucursales.map(s => (
            <SucursalCardDetalle
              key={s.id}
              id={s.id}
              nombre={s.nombre}
              ciudad={s.ciudad}
              gerente={s.gerente}
              estatus={s.estatus}
              ingresos={s.ingresos}
              retencion={s.retencion}
              crecimiento={s.crecimiento}
              capacidad={s.capacidad}
              totalClientes={s.totalClientes}
              activos={s.activos}
              lost={s.lost}
              failed={s.failed}
              expired={s.expired}
              onEditar={() => handleEditar(s)}
              color={s.color}
            />
          ))}
        </div>
      )}

      {/* Modal crear / editar */}
      <DrawerSucursal
        isOpen={modalOpen}
        onClose={handleCerrarModal}
        onSuccess={() => { handleCerrarModal(); fetchSucursales() }}
        sucursal={sucursalEdit}
      />
    </div>
  )
}