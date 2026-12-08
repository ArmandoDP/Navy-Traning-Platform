'use client'
// src/context/SucursalContext.tsx — sucursal elegida arriba en el CRM
// Dirección: ve todas las sucursales y "Global".
// Todo el demás staff: SOLO sus sucursales vinculadas (staff_sucursales + sucursal asignada), sin "Global".
//
// Velocidad: ya NO consulta al staff (eso lo hace AuthContext una sola vez y aquí se reutiliza).
// Solo pide la lista de sucursales, y arranca con la que se guardó la última vez.
import { createContext, useContext, useState, useEffect, useCallback, useMemo, ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface Sucursal {
  id:     string
  nombre: string
  ciudad: string
  color:  string
}

interface SucursalContextType {
  sucursales:        Sucursal[]          // las que esta persona puede ver
  sucursalActiva:    Sucursal | null     // null = Global (solo dirección)
  setSucursalActiva: (s: Sucursal | null) => void
  sucursalId:        string | null       // shorthand para queries
  puedeGlobal:       boolean             // true solo para dirección
  sinSucursales:     boolean             // staff sin ninguna sucursal vinculada
  cargando:          boolean
}

// Si alguien del staff no tiene sucursales, las pantallas filtran por este id que no existe:
// así no ve datos de ninguna sucursal (en vez de verlo todo como si fuera "Global").
const NINGUNA = '00000000-0000-0000-0000-000000000000'
const CLAVE = 'navy_sucursal_activa'
const CACHE_LISTA = 'navy_sucursales_lista_v2'

// ─── Context ──────────────────────────────────────────────────────────────────
const SucursalContext = createContext<SucursalContextType>({
  sucursales: [], sucursalActiva: null, setSucursalActiva: () => {}, sucursalId: null,
  puedeGlobal: false, sinSucursales: false, cargando: true,
})

// ─── Provider ─────────────────────────────────────────────────────────────────
export function SucursalProvider({ children }: { children: ReactNode }) {
  const { staff, loading: cargandoAuth } = useAuth()
  const [lista,          setLista]          = useState<Sucursal[] | null>(null)   // todas las activas
  const [sucursales,     setSucursales]     = useState<Sucursal[]>([])
  const [sucursalActiva, setActiva]         = useState<Sucursal | null>(null)
  const [puedeGlobal,    setPuedeGlobal]    = useState(false)
  const [sinSucursales,  setSinSucursales]  = useState(false)
  const [cargando,       setCargando]       = useState(true)

  // 1) Lista de sucursales: la guardada al instante + UNA consulta para ponerla al día
  useEffect(() => {
    let vivo = true
    try { localStorage.removeItem('navy_sucursales_cache_v1') } catch {}   // caché de la versión anterior
    try {
      const c = JSON.parse(localStorage.getItem(CACHE_LISTA) || 'null')
      if (Array.isArray(c)) setLista(c)
    } catch {}
    supabase.from('sucursales').select('id, nombre, ciudad, color').eq('estatus', 'Activa').order('nombre')
      .then(({ data, error }) => {
        if (!vivo) return
        if (error || !data) { setLista(prev => prev ?? []); return }   // sin internet: se queda con lo guardado
        const l: Sucursal[] = data.map((s: any) => ({ ...s, nombre: (s.nombre || '').trim() }))
        setLista(prev => JSON.stringify(prev) === JSON.stringify(l) ? prev : l)
        try { localStorage.setItem(CACHE_LISTA, JSON.stringify(l)) } catch {}
      })
    return () => { vivo = false }
  }, [])

  const aplicar = useCallback((permitidas: Sucursal[], global: boolean) => {
    // Si la lista no cambió, se conserva el mismo arreglo (evita recargas en las pantallas)
    setSucursales(prev => JSON.stringify(prev) === JSON.stringify(permitidas) ? prev : permitidas)
    setPuedeGlobal(global)
    setSinSucursales(!global && permitidas.length === 0)

    // Sucursal de arranque: la última que eligió (si todavía puede verla); si no, Global (dirección) o la primera
    let guardada: string | null = null
    try { guardada = localStorage.getItem(CLAVE) } catch {}
    const previa = permitidas.find(s => s.id === guardada) || null
    const nueva = global ? previa : (previa || permitidas[0] || null)
    setActiva(prev => (prev?.id ?? null) === (nueva?.id ?? null) && JSON.stringify(prev) === JSON.stringify(nueva) ? prev : nueva)
    setCargando(false)
  }, [])

  // 2) Qué sucursales puede ver: sale del staff que ya cargó AuthContext (sin otra consulta)
  const llaveStaff = staff
    ? `${staff.id}|${staff.rol}|${staff.sucursal_id ?? ''}|${staff.sucursales_ids ? staff.sucursales_ids.join(',') : '?'}`
    : ''
  useEffect(() => {
    if (lista === null) return                       // todavía no hay lista de sucursales
    if (!staff) {
      if (!cargandoAuth) aplicar([], false)          // sin sesión o sin registro de staff
      return
    }
    if (staff.rol === 'direccion') { aplicar(lista, true); return }
    if (!staff.sucursales_ids) return                // guardado viejo sin sus sucursales: esperar el dato al día
    const ids = new Set<string>([...staff.sucursales_ids, staff.sucursal_id].filter(Boolean) as string[])
    aplicar(lista.filter(s => ids.has(s.id)), false)
  }, [lista, llaveStaff, cargandoAuth, aplicar]) // eslint-disable-line react-hooks/exhaustive-deps

  const setSucursalActiva = useCallback((s: Sucursal | null) => {
    if (!s && !puedeGlobal) return                                   // solo dirección puede ver Global
    if (s && !sucursales.some(x => x.id === s.id)) return            // no puede elegir una que no tiene
    setActiva(s)
    try { s ? localStorage.setItem(CLAVE, s.id) : localStorage.removeItem(CLAVE) } catch {}
  }, [puedeGlobal, sucursales])

  // El mismo objeto mientras no cambie nada: las pantallas no se vuelven a dibujar de más
  const valor = useMemo<SucursalContextType>(() => ({
    sucursales,
    sucursalActiva,
    setSucursalActiva,
    // Mientras carga o si no tiene sucursales: un id que no existe, para que ninguna pantalla traiga datos de todas
    sucursalId: (cargando || sinSucursales) ? NINGUNA : (sucursalActiva?.id ?? null),
    puedeGlobal,
    sinSucursales,
    cargando,
  }), [sucursales, sucursalActiva, setSucursalActiva, puedeGlobal, sinSucursales, cargando])

  return <SucursalContext.Provider value={valor}>{children}</SucursalContext.Provider>
}

// ─── Hook ─────────────────────────────────────────────────────────────────────
export function useSucursal() {
  return useContext(SucursalContext)
}