'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase }               from '@/lib/supabase'
import { useSucursal }            from '@/context/SucursalContext'
import { Bell, Zap, Megaphone }   from 'lucide-react'
import AlertasLista               from '@/components/alertas/AlertasLista'
import AlertasAutomaticas         from '@/components/alertas/AlertasAutomaticas'
import AlertasAnuncios            from '@/components/alertas/AlertasAnuncios'

type Tab = 'alertas' | 'automaticas' | 'anuncios'

const TABS: { key: Tab; label: string; icon: React.ReactNode }[] = [
  { key: 'alertas',      label: 'Alertas',      icon: <Bell size={14}/>      },
  { key: 'automaticas',  label: 'Automáticas',  icon: <Zap size={14}/>       },
  { key: 'anuncios',     label: 'Anuncios',     icon: <Megaphone size={14}/> },
]

// Antes se descargaban TODAS las alertas sin resolver (de mil en mil) de todas las sucursales y se
// filtraban en el navegador; y cualquier alerta nueva en cualquier sucursal volvía a descargar todo.
// Ahora: la base filtra por sucursal, se traen las más recientes y los contadores salen de la base.
const LIMITE = 300

export default function AlertasPage() {
  const { sucursalId, sucursalActiva, cargando: cargandoSuc } = useSucursal()
  const [tab,      setTab]      = useState<Tab>('alertas')
  const [alertas,  setAlertas]  = useState<any[]>([])
  const [loading,  setLoading]  = useState(true)
  const [noLeidas, setNoLeidas] = useState(0)
  const [total,    setTotal]    = useState(0)
  const ultimo = useRef(0)

  const contar = useCallback(async () => {
    let cNo = supabase.from('alertas').select('id', { count: 'exact', head: true }).eq('resuelta', false).eq('leida', false)
    let cTo = supabase.from('alertas').select('id', { count: 'exact', head: true }).eq('resuelta', false)
    if (sucursalId) { cNo = cNo.eq('sucursal_id', sucursalId); cTo = cTo.eq('sucursal_id', sucursalId) }
    const [{ count: n }, { count: t }] = await Promise.all([cNo, cTo])
    setNoLeidas(n || 0); setTotal(t || 0)
  }, [sucursalId])

  const fetchAlertas = useCallback(async () => {
    if (cargandoSuc) return
    const id = ++ultimo.current
    let q = supabase
      .from('alertas')
      .select('*, clientes(nombre_completo), clases(nombre_clase), sucursales(nombre)')
      .eq('resuelta', false)
      .order('created_at', { ascending: false })
      .limit(LIMITE)
    if (sucursalId) q = q.eq('sucursal_id', sucursalId)

    const [{ data, error }] = await Promise.all([q, contar()])
    if (id !== ultimo.current) return
    if (error) console.error('Error al cargar alertas:', error)
    setAlertas(data || [])
    setLoading(false)
  }, [sucursalId, cargandoSuc, contar])

  useEffect(() => {
    if (cargandoSuc) return
    fetchAlertas()

    // En vivo, solo esta sucursal. Nuevas → una recarga (varias seguidas = una sola).
    // Cambios (leída / resuelta) → se acomodan en la lista sin volver a descargar.
    let tNuevas: ReturnType<typeof setTimeout> | null = null
    let tConteo: ReturnType<typeof setTimeout> | null = null
    const recargar = () => { if (tNuevas) clearTimeout(tNuevas); tNuevas = setTimeout(fetchAlertas, 600) }
    const recontar = () => { if (tConteo) clearTimeout(tConteo); tConteo = setTimeout(contar, 800) }

    const channel = supabase.channel(`alertas-${sucursalId ?? 'todas'}`)
      .on('postgres_changes', {
        event: '*', schema: 'public', table: 'alertas',
        ...(sucursalId ? { filter: `sucursal_id=eq.${sucursalId}` } : {}),
      }, (p: any) => {
        if (p.eventType === 'INSERT') return recargar()
        if (p.eventType === 'UPDATE') {
          const n = p.new || {}
          if (n.resuelta) setAlertas(prev => prev.filter(a => a.id !== n.id))
          else setAlertas(prev => prev.map(a => a.id === n.id ? { ...a, leida: n.leida } : a))
        }
        if (p.eventType === 'DELETE') {
          const id = p.old?.id
          if (id) setAlertas(prev => prev.filter(a => a.id !== id))
        }
        recontar()
      })
      .subscribe()
    return () => {
      if (tNuevas) clearTimeout(tNuevas)
      if (tConteo) clearTimeout(tConteo)
      supabase.removeChannel(channel)
    }
  }, [sucursalId, cargandoSuc, fetchAlertas, contar])

  const marcarLeida = async (id: string) => {
    const antes = alertas.find(a => a.id === id)
    setAlertas(prev => prev.map(a => a.id === id ? { ...a, leida: true } : a))
    if (antes && !antes.leida) setNoLeidas(n => Math.max(0, n - 1))
    await supabase.from('alertas').update({ leida: true }).eq('id', id)
  }

  const marcarResuelta = async (id: string) => {
    const antes = alertas.find(a => a.id === id)
    setAlertas(prev => prev.filter(a => a.id !== id))
    setTotal(t => Math.max(0, t - 1))
    if (antes && !antes.leida) setNoLeidas(n => Math.max(0, n - 1))
    await supabase.from('alertas').update({ resuelta: true }).eq('id', id)
  }

  // Marca como leídas las de la sucursal que estás viendo (en Global, todas)
  const marcarTodas = async () => {
    setAlertas(prev => prev.map(a => ({ ...a, leida: true })))
    setNoLeidas(0)
    let q = supabase.from('alertas').update({ leida: true }).eq('leida', false)
    if (sucursalId) q = q.eq('sucursal_id', sucursalId)
    await q
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Alertas</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            Centro de notificaciones y anuncios
            {sucursalActiva && ` · ${sucursalActiva.nombre}`}
          </p>
        </div>
      </div>

      {/* Tabs principales */}
      <div className="flex gap-2">
        {TABS.map(t => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition border ${
              tab === t.key
                ? 'bg-gray-900 text-white border-gray-900'
                : 'bg-white text-gray-500 border-gray-200 hover:bg-gray-50'
            }`}>
            {t.icon}
            {t.label}
            {t.key === 'alertas' && noLeidas > 0 && (
              <span className="bg-red-500 text-white text-xs font-black px-1.5 py-0.5 rounded-full">
                {noLeidas}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === 'alertas' && !loading && total > alertas.length && (
        <p className="text-xs text-gray-400">
          Mostrando las {alertas.length} más recientes de {total.toLocaleString('es-MX')} sin resolver.
        </p>
      )}

      {/* Contenido */}
      {tab === 'alertas'     && <AlertasLista alertas={alertas} loading={loading} onMarcarLeida={marcarLeida} onMarcarResuelta={marcarResuelta} onMarcarTodas={marcarTodas} />}
      {tab === 'automaticas' && <AlertasAutomaticas />}
      {tab === 'anuncios'    && <AlertasAnuncios />}
    </div>
  )
}
