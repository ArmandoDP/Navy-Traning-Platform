'use client'
// src/context/AuthContext.tsx — quién está dentro del CRM.
// Arranca al instante con lo guardado en el navegador y se pone al día en segundo plano.
// Es el ÚNICO lugar que consulta al staff logueado: también trae sus sucursales vinculadas,
// así el selector de sucursal y el menú ya no vuelven a preguntar lo mismo.
import { createContext, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react'
import { supabase } from '@/lib/supabase'
import { Rol, Modulo, tieneAcceso, puedeEditar, esGlobal } from '@/lib/permisos'

export interface StaffSesion {
  id:              string
  nombre:          string
  primer_apellido: string
  email:           string
  rol:             Rol
  sucursal_id:     string | null
  foto_url:        string | null
  tipo?:           string | null   // Coach, Front, Manager… (el menú lo usa para el checador)
  sucursales_ids?: string[]        // sucursales vinculadas (staff_sucursales); lo usa el selector de sucursal
}

interface AuthContextType {
  staff:        StaffSesion | null
  loading:      boolean
  tieneAcceso:  (modulo: Modulo) => boolean
  puedeEditar:  (modulo: Modulo) => boolean
  esGlobal:     boolean
}

const AuthContext = createContext<AuthContextType>({
  staff:       null,
  loading:     true,
  tieneAcceso: () => false,
  puedeEditar: () => false,
  esGlobal:    false,
})

const CLAVE = 'navy_staff'
const COLUMNAS = 'id, nombre, primer_apellido, email, rol, sucursal_asignada_id, foto_url, tipo, staff_sucursales(sucursal_id)'

const aSesion = (data: any): StaffSesion => ({
  id:              data.id,
  nombre:          data.nombre,
  primer_apellido: data.primer_apellido,
  email:           data.email,
  rol:             (data.rol || 'staff_navy') as Rol,
  sucursal_id:     data.sucursal_asignada_id,
  foto_url:        data.foto_url,
  tipo:            data.tipo ?? null,
  sucursales_ids:  (data.staff_sucursales || []).map((v: any) => v.sucursal_id).filter(Boolean),
})

export function AuthProvider({ children }: { children: ReactNode }) {
  const [staff,   setStaffEstado] = useState<StaffSesion | null>(null)
  const [loading, setLoading]      = useState(true)
  // Usuario con el que ya se cargó el staff. Supabase dispara SIGNED_IN cada vez que regresas a la
  // pestaña del navegador aunque sea el mismo usuario; si se recargara todo, el CRM "parpadea" y
  // se borran los drawers abiertos. Solo se recarga si de verdad cambió el usuario.
  const usuarioActual = useRef<string | null>(null)
  // Si ya hay una carga en camino, las demás llamadas esperan esa misma (antes salían 2 consultas
  // iguales al abrir el CRM: la del arranque y la del SIGNED_IN que llega casi al mismo tiempo).
  const enCurso = useRef<Promise<void> | null>(null)

  // Solo cambia el staff si los datos son distintos (mismo contenido = mismo objeto, sin re-render)
  const setStaff = (nuevo: StaffSesion | null) =>
    setStaffEstado(prev => JSON.stringify(prev) === JSON.stringify(nuevo) ? prev : nuevo)

  useEffect(() => {
    fetchStaff()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        usuarioActual.current = null
        setStaff(null)
        setLoading(false)
        try { localStorage.removeItem(CLAVE) } catch {}
        return
      }
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        const uid = session?.user?.id ?? null
        if (uid && uid === usuarioActual.current) return        // mismo usuario: no recargar
        // Fuera del callback: llamar a Supabase dentro de onAuthStateChange puede trabarse
        setTimeout(() => fetchStaff(), 0)
      }
      // TOKEN_REFRESHED e INITIAL_SESSION: no hacen nada
    })
    return () => subscription.unsubscribe()
  }, [])

  const fetchStaff = () => {
    if (!enCurso.current) enCurso.current = cargar().finally(() => { enCurso.current = null })
    return enCurso.current
  }

  const cargar = async () => {
    const { data: { session } } = await supabase.auth.getSession()   // local, no va a internet
    if (!session) { usuarioActual.current = null; setStaff(null); setLoading(false); return }
    usuarioActual.current = session.user.id
    const correo = (session.user.email || '').toLowerCase()

    // 1) Lo guardado en el navegador, si es de esta misma persona: el CRM arranca sin esperar
    let enCache = false
    try {
      const c = JSON.parse(localStorage.getItem(CLAVE) || 'null')
      if (c && String(c.email || '').toLowerCase() === correo) { setStaff(c); setLoading(false); enCache = true }
    } catch {}

    // 2) Al día desde la base (en segundo plano si ya había algo guardado)
    const { data } = await supabase.from('staff').select(COLUMNAS).eq('email', session.user.email).order('estatus').limit(1).maybeSingle()   // con correo repetido, la fila Activa primero (antes .single() fallaba con 2 filas)
    if (usuarioActual.current !== session.user.id) return             // cambió de usuario mientras cargaba
    if (data) {
      const s = aSesion(data)
      setStaff(s)
      try { localStorage.setItem(CLAVE, JSON.stringify(s)) } catch {}
    } else if (!enCache) {
      setStaff(null)
    }
    setLoading(false)
  }

  // El mismo objeto mientras no cambie nada: así las pantallas no se vuelven a dibujar de más
  const valor = useMemo<AuthContextType>(() => ({
    staff,
    loading,
    tieneAcceso: (modulo) => staff ? tieneAcceso(staff.rol, modulo) : false,
    puedeEditar: (modulo) => staff ? puedeEditar(staff.rol, modulo) : false,
    esGlobal:    staff ? esGlobal(staff.rol) : false,
  }), [staff, loading])

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export const useAuth = () => useContext(AuthContext)