// src/app/api/actividad/route.ts
// Bitácora de actividad del CRM.
// - Solo responde a alguien del staff con sesión (antes cualquiera que supiera la dirección podía leerla).
// - La revisión de la sesión y la consulta van AL MISMO TIEMPO: no agrega espera.
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin }             from '@/lib/supabase-admin'

export const dynamic = 'force-dynamic'

const POR_PAGINA = 50

export async function GET(req: NextRequest) {
  const token = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '').trim()
  if (!token) return NextResponse.json({ error: 'Sin sesión' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const tabla      = searchParams.get('tabla')
  const busqueda   = (searchParams.get('busqueda') || '').trim()
  const sucursal   = searchParams.get('sucursal')
  const staffId    = searchParams.get('staff')
  const soloStaff  = searchParams.get('soloStaff') === '1'
  const desde      = searchParams.get('desde')
  const hasta      = searchParams.get('hasta')
  const pagina     = Math.max(0, parseInt(searchParams.get('pagina') || '0') || 0)

  let q = supabaseAdmin
    .from('actividad_log')
    .select('*, staff(id, nombre, primer_apellido, rol)')
    .order('created_at', { ascending: false })
    .range(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA - 1)

  if (sucursal)                   q = q.eq('sucursal_id', sucursal)
  if (tabla && tabla !== 'todas') q = q.eq('tabla', tabla)
  if (busqueda)                   q = q.ilike('descripcion', `%${busqueda}%`)
  if (staffId)                    q = q.eq('staff_id', staffId)
  if (soloStaff)                  q = q.not('staff_id', 'is', null)
  if (desde)                      q = q.gte('created_at', `${desde}T00:00:00-06:00`)
  if (hasta)                      q = q.lte('created_at', `${hasta}T23:59:59-06:00`)

  // Sesión y datos al mismo tiempo
  const [{ data: u }, { data, error }] = await Promise.all([supabaseAdmin.auth.getUser(token), q])
  const user = u?.user
  if (!user) return NextResponse.json({ error: 'Sesión vencida' }, { status: 401 })

  const { data: st } = await supabaseAdmin.from('staff').select('id')
    .or(`supabase_user_id.eq.${user.id},email.ilike.${(user.email || '-').replace(/[,()]/g, '')}`)
    .limit(1).maybeSingle()
  if (!st) return NextResponse.json({ error: 'Solo staff' }, { status: 403 })

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data || [])
}