// Publicar clases en Wellhub y TotalPass, y encontrar las que todavía no se han publicado.
// Se usa en el panel "Por publicar": las clases se crean antes (para dar ventaja de reserva a los clientes de Navy)
// y se publican en las plataformas todas juntas cuando el equipo decide.
import { supabase } from '@/lib/supabase'
import { BACKEND_URL } from '@/lib/backend'
import { traerTodo } from '@/lib/galley'

export interface ClasePendiente {
  id:                        string
  nombre_clase:              string
  descripcion:               string | null
  horario:                   string
  duracion_minutos:          number
  capacidad_max:             number
  sucursal_id:               string
  wellhub_slot_id:           string | null
  totalpass_occurrence_uuid: string | null
  staff?:                    any
  sucursales?:               any
}

const COLUMNAS = 'id, nombre_clase, descripcion, horario, duracion_minutos, capacidad_max, sucursal_id, wellhub_slot_id, totalpass_occurrence_uuid, staff(nombre, primer_apellido), sucursales(nombre)'
// Pendiente = clase activa, que aún no empieza, y que le falta Wellhub o TotalPass
const FALTA_ALGUNA = 'wellhub_slot_id.is.null,totalpass_occurrence_uuid.is.null'

export async function contarPendientes(sucursalId: string | null): Promise<number> {
  let q = supabase.from('clases').select('id', { count: 'exact', head: true })
    .eq('estado', 'Activa').gt('horario', new Date().toISOString()).or(FALTA_ALGUNA)
  if (sucursalId) q = q.eq('sucursal_id', sucursalId)
  const { count } = await q
  return count || 0
}

export async function cargarPendientes(sucursalId: string | null): Promise<ClasePendiente[]> {
  const ahora = new Date().toISOString()
  return traerTodo<ClasePendiente>((desde, hasta) => {
    let q = supabase.from('clases').select(COLUMNAS)
      .eq('estado', 'Activa').gt('horario', ahora).or(FALTA_ALGUNA).order('horario').range(desde, hasta)
    if (sucursalId) q = q.eq('sucursal_id', sucursalId)
    return q
  })
}

export type Resultado = { ok: true } | { ok: false; motivo: string }

/** Una petición con tiempo límite: siempre termina y dice por qué falló. */
async function pedir(url: string, body: unknown, leerError: (r: Response) => Promise<string>, plataforma: string): Promise<Resultado> {
  const control = new AbortController()
  const limite = setTimeout(() => control.abort(), 45000)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: control.signal })
    if (res.ok) return { ok: true }
    return { ok: false, motivo: await leerError(res) }
  } catch (e: any) {
    return { ok: false, motivo: e?.name === 'AbortError' ? `${plataforma} tardó demasiado en responder` : `No se pudo conectar con ${plataforma}` }
  } finally {
    clearTimeout(limite)
  }
}

export async function publicarWellhub(c: ClasePendiente): Promise<Resultado> {
  const r = await pedir('/api/wellhub/publicar-clase', {
    claseId: c.id, nombre: c.nombre_clase, descripcion: c.descripcion || c.nombre_clase, horario: c.horario,
    duracionMinutos: c.duracion_minutos, capacidadMax: c.capacidad_max,
  }, async res => (await res.json().catch(() => ({}))).error || `Error ${res.status}`, 'Wellhub')
  // Queda marcada como publicada en Wellhub (así "Copiar semana" también publica las copias)
  if (r.ok) await supabase.from('clases').update({ publicar_wellhub: true }).eq('id', c.id)
  return r
}

export async function publicarTotalpass(c: ClasePendiente): Promise<Resultado> {
  const s = Array.isArray(c.staff) ? c.staff[0] : c.staff
  const r = await pedir(`${BACKEND_URL}/totalpass-booking/publicar-clase`, {
    clase_id: c.id, sucursal_id: c.sucursal_id, nombre: c.nombre_clase, descripcion: c.descripcion || c.nombre_clase,
    horario: c.horario, duracion_minutos: c.duracion_minutos, capacidad_max: c.capacidad_max,
    coach: s ? `${s.nombre} ${s.primer_apellido || ''}`.trim() : 'Navy Coach',
  }, async res => (await res.json().catch(() => ({}))).detail || res.statusText || `Error ${res.status}`, 'TotalPass')
  if (r.ok) await supabase.from('clases').update({ publicar_totalpass: true }).eq('id', c.id)
  return r
}
