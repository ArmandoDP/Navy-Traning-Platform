// src/lib/auth-api.ts
// Candado de las rutas /api del CRM: quién llama y con qué rol.
// El middleware no revisa /api, así que cada ruta que toca datos tiene que pedirlo aquí.
// La sesión llega en las cookies que ya guarda el CRM al iniciar sesión (no hay que mandar nada extra).
import { NextResponse } from 'next/server'
import { cookies, headers } from 'next/headers'
import { createServerClient } from '@supabase/ssr'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { Rol, normalizarRol } from '@/lib/permisos'

export interface StaffSesion {
  id: string
  rol: Rol
  sucursales: string[]
}

export const SOLO_DIRECCION: Rol[] = ['direccion']
export const MANAGERS: Rol[]       = ['direccion', 'gerente']
export const RECEPCION: Rol[]      = ['direccion', 'gerente', 'staff_navy']
export const TODO_EL_STAFF: Rol[]  = ['direccion', 'gerente', 'staff_navy', 'staff_galley']

const CAMPOS = 'id, rol, estatus, email, supabase_user_id, sucursal_asignada_id, staff_sucursales(sucursal_id)'

const sucursalesDe = (s: any): string[] =>
  [s.sucursal_asignada_id, ...(s.staff_sucursales || []).map((v: any) => v.sucursal_id)].filter(Boolean)

const sinComodines = (correo: string) => correo.replace(/[%_,()\\]/g, m => (m === '_' || m === '%' ? `\\${m}` : ''))

async function usuarioDeLaSesion() {
  const token = ((await headers()).get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (token) return (await supabaseAdmin.auth.getUser(token)).data.user
  const almacen = await cookies()
  const cliente = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_DEFAULT_KEY!,
    { cookies: { getAll: () => almacen.getAll(), setAll: () => {} } },
  )
  return (await cliente.auth.getUser()).data.user
}

/** Las fichas de staff ligadas a una cuenta de acceso o a un correo. */
async function fichasDe(userId?: string | null, email?: string | null): Promise<any[]> {
  const consultas = []
  if (userId) consultas.push(supabaseAdmin.from('staff').select(CAMPOS).eq('supabase_user_id', userId))
  if (email)  consultas.push(supabaseAdmin.from('staff').select(CAMPOS).ilike('email', sinComodines(email.trim())))
  const filas: any[] = []
  for (const r of await Promise.all(consultas)) {
    if (r.error) throw new Error(r.error.message)      // ante la duda, no se deja pasar
    filas.push(...(r.data || []))
  }
  return filas
}

/**
 * Regresa el staff con sesión o la respuesta de rechazo:
 *   const s = await exigirStaff(MANAGERS)
 *   if (s instanceof NextResponse) return s
 */
export async function exigirStaff(roles: Rol[]): Promise<StaffSesion | NextResponse> {
  const user = await usuarioDeLaSesion()
  if (!user) return NextResponse.json({ error: 'Inicia sesión para continuar.' }, { status: 401 })
  const fichas = await fichasDe(user.id, user.email)
  const ficha = fichas.find(f => (f.estatus || 'Activo') === 'Activo')
  const rol = normalizarRol(ficha?.rol)
  if (!ficha || !rol || !roles.includes(rol)) {
    return NextResponse.json({ error: 'No tienes permiso para esta acción.' }, { status: 403 })
  }
  return { id: ficha.id, rol, sucursales: sucursalesDe(ficha) }
}

/**
 * ¿Puede cambiar la contraseña o el correo de esta cuenta?
 * Dirección: cualquiera. Los demás: la suya. Gerente: además, recepción y Galley de sus sucursales.
 * Una cuenta que no es de staff (cliente) la puede atender quien haya pasado exigirStaff.
 */
export async function puedeTocarCuenta(
  actor: StaffSesion, cuenta: { userId?: string | null; email?: string | null },
): Promise<boolean> {
  if (actor.rol === 'direccion') return true
  const fichas = await fichasDe(cuenta.userId, cuenta.email)
  if (fichas.some(f => f.id === actor.id)) return true
  return fichas.every(f =>
    actor.rol === 'gerente'
    && ['staff_navy', 'staff_galley'].includes(normalizarRol(f.rol) || '')
    && sucursalesDe(f).some(id => actor.sucursales.includes(id)))
}

export const sinPermisoCuenta = () =>
  NextResponse.json({ error: 'No tienes permiso para cambiar el acceso de esta persona.' }, { status: 403 })
