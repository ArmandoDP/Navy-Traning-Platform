import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Deja el correo de la cuenta de acceso igual al de la ficha del staff.
// Solo recibe el id: el correo se lee de la ficha, así no se puede mandar uno cualquiera.
export async function POST(req: NextRequest) {
  const { staff_id } = await req.json()
  if (!staff_id) return NextResponse.json({ error: 'Falta el empleado' }, { status: 400 })

  const { data: st } = await supabaseAdmin.from('staff').select('email, supabase_user_id').eq('id', staff_id).maybeSingle()
  const email = String(st?.email || '').trim().toLowerCase()
  if (!st?.supabase_user_id || !email) return NextResponse.json({ ok: true, sin_cambios: true })

  const { data: actual } = await supabaseAdmin.auth.admin.getUserById(st.supabase_user_id)
  if (!actual?.user) return NextResponse.json({ error: 'Su cuenta de acceso ya no existe' }, { status: 404 })
  if ((actual.user.email || '').toLowerCase() === email) return NextResponse.json({ ok: true, sin_cambios: true })

  const { error } = await supabaseAdmin.auth.admin.updateUserById(st.supabase_user_id, { email, email_confirm: true })
  if (error) {
    const enUso = (error as any).code === 'email_exists' || /already.*registered|already been registered/i.test(error.message)
    return NextResponse.json(
      { error: enUso ? 'Ese correo ya lo usa otra cuenta' : error.message },
      { status: enUso ? 409 : 400 }
    )
  }
  // La app revisa la ficha de cliente (origen Staff) con ese correo: también se actualiza
  const anterior = (actual.user.email || '').toLowerCase()
  if (anterior) await supabaseAdmin.from('clientes').update({ email }).ilike('email', anterior).eq('origen', 'Staff')
  return NextResponse.json({ ok: true })
}
