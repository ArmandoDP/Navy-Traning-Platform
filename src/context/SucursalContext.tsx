'use client'
// src/context/SucursalContext.tsx — sucursal elegida arriba en el CRM
// Dirección: ve todas las sucursales y "Global".
// Todo el demás staff: SOLO sus sucursales vinculadas (staff_sucursales + sucursal asignada), sin "Global".
//
// Velocidad: ninguna pantalla pide datos hasta que esto termina. Antes eran 4 consultas en fila
// (sucursales → sesión → staff → staff_sucursales) en CADA carga del CRM. Ahora:
//   1) arranca al instante con lo que se guardó la última vez (si es la misma persona), y
//   2) se pone al día con 2 consultas al mismo tiempo, en segundo plano.
import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from 'react'
import { supabase } from '@/lib/supabase'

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
const CACHE = 'navy_sucursales_cache_v1'

// ─── Context ──────────────────────────────────────────────────────────────────
const SucursalContext = createContext<SucursalContextType>({
  sucursales: [], sucursalActiva: null, setSucursalActiva: () => {}, sucursalId: null,
  puedeGlobal: false, sinSucursales: false, cargando: true,
})

// ─── Provider ─────────────────────────────────────────────────────────────────
export function SucursalProvider({ children }: { children: ReactNode }) {
  const [sucursales,     setSucursales]     = useState<Sucursal[]>([])
  const [sucursalActiva, setActiva]         = useState<Sucursal | null>(null)
  const [puedeGlobal,    setPuedeGlobal]    = useState(false)
  const [sinSucursales,  setSinSucursales]  = useState(false)
  const [cargando,       setCargando]       = useState(true)
  // Usuario con el que se calcularon las sucursales (ver onAuthStateChange abajo)
  const usuarioActual = useRef<string | null | undefined>(undefined)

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

  const cargar = useCallback(async () => {
    const { data: { session } } = await supabase.auth.getSession()   // local, no va a internet
    const uid = session?.user?.id ?? null
    usuarioActual.current = uid
    const correo = session?.user?.email

    // 1) Lo guardado de la última vez (misma persona): las pantallas arrancan ya
    let enCache = false
    if (uid) {
      try {
        const c = JSON.parse(localStorage.getItem(CACHE) || 'null')
        if (c && c.uid === uid && Array.isArray(c.permitidas)) { aplicar(c.permitidas, !!c.global); enCache = true }
      } catch {}
    } else {
      try { localStorage.removeItem(CACHE) } catch {}
    }
    if (!enCache) setCargando(true)

    // 2) Al día: las dos consultas al mismo tiempo (el staff ya trae sus sucursales vinculadas)
    const [{ data: todas, error }, { data: st }] = await Promise.all([
      supabase.from('sucursales').select('id, nombre, ciudad, color').eq('estatus', 'Activa').order('nombre'),
      correo
        ? supabase.from('staff').select('id, rol, sucursal_asignada_id, staff_sucursales(sucursal_id)').ilike('email', correo).maybeSingle()
        : Promise.resolve({ data: null as any }),
    ])
    if (usuarioActual.current !== uid) return                         // cambió de usuario mientras cargaba
    if (error && enCache) return                                       // sin internet: se queda con lo guardado
    const lista: Sucursal[] = (todas || []).map((s: any) => ({ ...s, nombre: (s.nombre || '').trim() }))

    let permitidas = lista
    let global = true
    if (st && st.rol !== 'direccion') {
      global = false
      const ids = new Set<string>([...((st as any).staff_sucursales || []).map((v: any) => v.sucursal_id), st.sucursal_asignada_id].filter(Boolean))
      permitidas = lista.filter(s => ids.has(s.id))
    }
    aplicar(permitidas, global)
    if (uid && !error) { try { localStorage.setItem(CACHE, JSON.stringify({ uid, permitidas, global })) } catch {} }
  }, [aplicar])

  useEffect(() => {
    cargar()
    // Al entrar o salir de sesión, se vuelve a calcular qué sucursales puede ver.
    // Supabase dispara SIGNED_IN cada vez que regresas a la pestaña aunque sea el mismo usuario:
    // en ese caso NO se recarga (antes eso ponía "cargando", las pantallas se recargaban y se
    // borraban los drawers abiertos).
    const { data: sub } = supabase.auth.onAuthStateChange((evento, session) => {
      const uid = session?.user?.id ?? null
      if (evento === 'SIGNED_OUT') { try { localStorage.removeItem(CACHE) } catch {} }
      const cambio = evento === 'SIGNED_OUT' ||
        ((evento === 'SIGNED_IN' || evento === 'USER_UPDATED') && uid !== usuarioActual.current)
      if (cambio) setTimeout(() => cargar(), 0)              // fuera del callback de Supabase
    })
    return () => sub.subscription.unsubscribe()
  }, [cargar])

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
