'use client'
// src/components/clientes/drawer/DrawerClienteHeader.tsx
// Encabezado oscuro del perfil del cliente (mismo estilo que el perfil de Staff).
import { X, Pencil, Smartphone, MessageCircle, MapPin } from 'lucide-react'
import { estadoReserva } from '@/lib/estadoReserva'

const NEGRO = '#171B24'

interface Props {
  cliente:      any
  reservas:     any[]
  pagos:        any[]
  noShows:      number
  asistencias?: any[]
  onEditar:     () => void
  onClose:      () => void
  onCuentaApp:  () => void
  cuentaAbierta?: boolean
}

const diaCDMX = (d: Date | string) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })

function hace(iso?: string | null) {
  if (!iso) return 'Nunca'
  const hoy = new Date(`${diaCDMX(new Date())}T12:00:00`).getTime()
  const dia = new Date(`${diaCDMX(iso)}T12:00:00`).getTime()
  const n = Math.round((hoy - dia) / 86400000)
  if (n <= 0) return 'Hoy'
  if (n === 1) return 'Ayer'
  if (n < 31) return `Hace ${n} días`
  const m = Math.round(n / 30)
  return m === 1 ? 'Hace 1 mes' : `Hace ${m} meses`
}

const iniciales = (c: any) => (c.nombre_completo || c.email || '?')
  .split(' ').filter(Boolean).slice(0, 2).map((p: string) => p[0]).join('').toUpperCase()

export default function DrawerClienteHeader({ cliente, reservas, noShows, asistencias = [], onEditar, onClose, onCuentaApp, cuentaAbierta }: Props) {
  const sucNombre = cliente.sucursales?.nombre || ''
  const sucColor  = cliente.sucursales?.color  || '#9ca3af'

  // Visitas = días que entró este mes (check-ins por QR o desde la clase)
  const mesActual = diaCDMX(new Date()).slice(0, 7)
  const checkins  = asistencias.map(a => a.fecha_checkin).filter(Boolean) as string[]
  const visitasMes = new Set(checkins.filter(f => diaCDMX(f).slice(0, 7) === mesActual).map(f => diaCDMX(f))).size
  // Si no hay check-ins, se toma la última clase a la que sí asistió
  const ultimaClase = reservas.filter(r => estadoReserva(r, asistencias) === 'asistio' && r.clases?.horario)
    .map(r => r.clases.horario as string).sort().pop()
  const ultima = [checkins.sort().pop(), ultimaClase].filter(Boolean).sort().pop() as string | undefined

  const desde = cliente.fecha_alta_original || cliente.created_at
  const desdeTxt = desde
    ? new Date(`${String(desde).slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { month: 'short', year: 'numeric' }).replace('.', '')
    : '—'

  const tel = String(cliente.telefono || '').replace(/\D/g, '')
  const whatsapp = tel ? `https://wa.me/${tel.length === 10 ? `52${tel}` : tel}` : null
  const tieneApp = !!cliente.supabase_user_id
  const activo = (cliente.estatus || 'Activo') === 'Activo'

  const stats: [string, string][] = [
    ['Visitas este mes', String(visitasMes)],
    ['Última visita', hace(ultima)],
    ['Faltas sin avisar', String(noShows)],
    ['Cliente desde', desdeTxt],
  ]

  const boton = 'flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/10'

  return (
    <header className="shrink-0 p-6 text-white" style={{ background: NEGRO }}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-[20px] bg-white text-xl font-black text-gray-900">{iniciales(cliente)}</span>
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-black tracking-tight">{cliente.nombre_completo || 'Sin nombre'}</h2>
            <p className="mt-0.5 truncate text-xs text-white/55">
              {cliente.email}{cliente.telefono ? ` · ${cliente.telefono}` : ''}
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-bold">
              <span className={`rounded-lg px-2 py-0.5 ${activo ? 'bg-emerald-500/20 text-emerald-300' : 'bg-white/10 text-white/60'}`}>{cliente.estatus || 'Activo'}</span>
              {sucNombre && (
                <span className="flex items-center gap-1 rounded-lg bg-white px-2 py-0.5 text-gray-900">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: sucColor }} /> {sucNombre}
                </span>
              )}
              <span className={`rounded-lg px-2 py-0.5 ${tieneApp ? 'bg-white/10' : 'bg-amber-400/15 text-amber-300'}`}>
                {tieneApp ? 'Tiene cuenta en la app' : 'Sin cuenta en la app'}
              </span>
            </div>
          </div>
        </div>
        <button onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white/60 hover:bg-white/10 hover:text-white"><X size={18} /></button>
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {whatsapp && (
          <a href={whatsapp} target="_blank" rel="noreferrer" className={boton}>
            <MessageCircle size={13} className="text-emerald-400" /> WhatsApp
          </a>
        )}
        <button onClick={onEditar} className={boton}><Pencil size={13} /> Editar datos del cliente</button>
        <button onClick={onCuentaApp} className={`${boton} ${cuentaAbierta ? 'bg-white !text-gray-900 hover:bg-white' : ''}`}>
          <Smartphone size={13} /> Cuenta de la app
        </button>
      </div>

      <div className="mt-5 grid grid-cols-4 gap-2">
        {stats.map(([t, v]) => (
          <div key={t} className="rounded-2xl bg-white/[.07] px-3 py-2.5">
            <p className="text-[11px] text-white/55">{t}</p>
            <b className="block truncate text-lg font-black">{v}</b>
          </div>
        ))}
      </div>
      {!sucNombre && (
        <p className="mt-3 flex items-center gap-1 text-[11px] text-amber-300"><MapPin size={11} /> Este cliente no tiene sucursal asignada.</p>
      )}
    </header>
  )
}