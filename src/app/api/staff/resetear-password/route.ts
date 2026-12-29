import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { exigirStaff, TODO_EL_STAFF, puedeTocarCuenta, sinPermisoCuenta } from '@/lib/auth-api'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Recorre todas las páginas: antes solo se revisaban los primeros 50 usuarios y casi nadie se encontraba
async function buscarUsuario(email: string) {
  for (let page = 1; page <= 50; page++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 })
    if (error) return null
    const user = data.users.find(u => u.email?.toLowerCase() === email)
    if (user) return user
    if (data.users.length < 1000) break
  }
  return null
}

export async function POST(req: NextRequest) {
  const sesion = await exigirStaff(TODO_EL_STAFF)
  if (sesion instanceof NextResponse) return sesion

  const { email, password } = await req.json()

  const found = await buscarUsuario(String(email || '').trim().toLowerCase())
  if (!found) return NextResponse.json({ error: 'Usuario no encontrado' }, { status: 404 })

  if (!(await puedeTocarCuenta(sesion, { userId: found.id, email: found.email }))) return sinPermisoCuenta()

  const { error } = await supabaseAdmin.auth.admin.updateUserById(found.id, { password })
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}
