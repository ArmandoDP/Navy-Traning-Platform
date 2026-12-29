// src/app/api/actividad/log/route.ts
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin }             from '@/lib/supabase-admin'
import { exigirStaff, TODO_EL_STAFF } from '@/lib/auth-api'

export async function POST(req: NextRequest) {
  const sesion = await exigirStaff(TODO_EL_STAFF)
  if (sesion instanceof NextResponse) return sesion

  const body = await req.json()

  if (!body.tipo || !body.descripcion) {
    return NextResponse.json({ error: 'tipo y descripcion son requeridos' }, { status: 400 })
  }

  const { error } = await supabaseAdmin.from('actividad_log').insert({
    tipo:        body.tipo,
    descripcion: body.descripcion,
    tabla:       body.tabla       || null,
    accion:      body.accion      || null,
    metadata:    body.metadata    || null,
    sucursal_id: body.sucursal_id || null,
    staff_id:    sesion.id,   // quien tiene la sesión, no lo que diga el navegador
  })

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ ok: true })
}