'use client'
// src/components/clientes/drawer/tabs/TabMembresia.tsx — membresía del cliente (ficha)
import { useState, useEffect, ReactNode } from 'react'
import { Calendar, RefreshCw, Gift, Clock, Repeat, CreditCard, Ban, Layers, History,
         Ticket, MapPin, AlertTriangle, CheckCircle2, XCircle, Hourglass, Snowflake, Play, ChevronRight } from 'lucide-react'
import { supabase }        from '@/lib/supabase'
import { useAuth }         from '@/context/AuthContext'
import ToastExito          from '@/components/ToastExito'
import ModalPagoSucursal   from '@/components/clientes/ModalPagoSucursal'
import ModalFechasMembresia from '@/components/clientes/ModalFechasMembresia'
import ModalPausarMembresia from '../ModalPausarMembresia'
import ModalReanudarMembresia from '../ModalReanudarMembresia'
import { logActividad }    from '@/lib/log-actividad'

interface Props { cliente: any; reservas: any[]; onRefresh?: () => void }

const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL
const hoyCDMX = () => new Date(Date.now() - 6 * 3600 * 1000).toISOString().split('T')[0]
const fecha   = (d?: string | null, largo = true) => d
  ? new Date(`${d.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', largo ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'short' })
  : '—'

const dias = (d?: string | null) => {
  if (!d) return null
  const fechaFin = new Date(`${d.slice(0, 10)}T00:00:00`)
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  const diffTime = fechaFin.getTime() - hoy.getTime()
  return Math.round(diffTime / (1000 * 60 * 60 * 24))
}

const dinero  = (n: any) => `$${Number(n || 0).toLocaleString('es-MX')}`
const esMigracion = (m: any) => String(m?.origen || '').toLowerCase().includes('migr')

async function backend(path: string, body?: any) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(`${BACKEND}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.detail || 'No se pudo completar')
  return data
}

const SEL = '*, paquetes(nombre, vigencia_dias, es_recurrente, clases_incluidas, penalizacion_noshow, monto_penalizacion, acceso_total, acceso_sucursal_hermana)'

function Tarjeta({ icon, titulo, ayuda, derecha, children }: { icon: ReactNode; titulo: string; ayuda?: string; derecha?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[18px] border border-gray-200 bg-white p-4">
      <div className="mb-3 flex items-start gap-3">
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-gray-100 text-gray-600">{icon}</div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-black text-gray-900">{titulo}</p>
          {ayuda && <p className="mt-0.5 text-xs leading-4 text-gray-500">{ayuda}</p>}
        </div>
        {derecha}
      </div>
      {children}
    </section>
  )
}

// Acción secundaria: cuadrito con ícono + título + explicación. Si no tiene permiso se ve gris con el motivo.
function Accion({ icon, titulo, desc, onClick, tono = 'gris', bloqueado }:
  { icon: ReactNode; titulo: string; desc: string; onClick?: () => void; tono?: 'gris' | 'verde' | 'azul' | 'indigo'; bloqueado?: string }) {
  const ic = { gris: 'bg-gray-100 text-gray-700', verde: 'bg-emerald-50 text-emerald-700', azul: 'bg-sky-50 text-sky-700', indigo: 'bg-indigo-50 text-indigo-700' }[tono]
  return (
    <button onClick={bloqueado ? undefined : onClick} disabled={!!bloqueado}
      className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 text-left transition ${
        bloqueado ? 'cursor-not-allowed border-gray-100 bg-gray-50' : 'border-gray-200 bg-white hover:border-gray-300 hover:bg-gray-50'}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${bloqueado ? 'bg-gray-100 text-gray-400' : ic}`}>{icon}</span>
      <span className="min-w-0">
        <b className={`block text-[13px] font-black ${bloqueado ? 'text-gray-400' : 'text-gray-900'}`}>{titulo}</b>
        <span className="block text-xs leading-4 text-gray-500">{bloqueado || desc}</span>
      </span>
    </button>
  )
}

export default function TabMembresia({ cliente, reservas, onRefresh }: Props) {
  const { staff } = useAuth()
  
  const rolStaff = String(staff?.rol || '').trim().toLowerCase()
  
  // Exclusivo para Dirección (Pausar, Regalar, Migrar, Renovación)
  const esDireccion = rolStaff === 'direccion' || Boolean((staff as any)?.es_direccion)
  
  // Exclusivo para Dirección O Gerencia (Editar fechas)
  const esDireccionOGerencia = esDireccion || rolStaff === 'gerencia' || rolStaff === 'gerente'

  const [toast,         setToast]         = useState<string | null>(null)
  const [modalPago,     setModalPago]     = useState(false)
  const [modalPaquete,  setModalPaquete]  = useState(false)
  const [modalMigracion, setModalMigracion] = useState(false)
  const [pausarOpen,    setPausarOpen]    = useState(false)
  const [reanudarOpen,  setReanudarOpen]  = useState(false)
  const [paquetes,      setPaquetes]      = useState<any[]>([])
  const [paqueteSel,    setPaqueteSel]    = useState('')
  const [paqueteMigra,  setPaqueteMigra]  = useState('')
  const [fechaInicioMigracion, setFechaInicioMigracion] = useState(hoyCDMX())
  const [fechaFinMigracion,    setFechaFinMigracion]    = useState(hoyCDMX())
  const [asignando,     setAsignando]     = useState(false)
  const [migrando,      setMigrando]      = useState(false)
  const [loadingPaq,    setLoadingPaq]    = useState(false)
  const [cancelarRenov, setCancelarRenov] = useState(false)
  const [membresias,    setMembresias]    = useState<any[]>([])
  const [loading,       setLoading]       = useState(true)
  const [membFechas,    setMembFechas]    = useState<string | null>(null)
  const [noShows,       setNoShows]       = useState(0)
  const [cambiandoRenov, setCambiandoRenov] = useState(false)
  const [pausas,        setPausas]        = useState<any[]>([])
  const [quienPauso,    setQuienPauso]    = useState<Record<string, string>>({})

  useEffect(() => { cargar() }, [cliente.id])

  const cargar = async () => {
    setLoading(true)
    const [{ data }, { count }, { data: ps }] = await Promise.all([
      supabase.from('membresias').select(SEL).eq('cliente_id', cliente.id).order('fecha_inicio', { ascending: false }),
      supabase.from('penalizaciones_noshow').select('id', { count: 'exact', head: true }).eq('cliente_id', cliente.id).eq('estatus', 'Pendiente'),
      supabase.from('membresia_pausas')
        .select('id, membresia_id, evento, dias_pausados, fecha_fin_original, nueva_fecha_fin, motivo, creado_por, created_at')
        .eq('cliente_id', cliente.id).order('created_at', { ascending: false }).limit(50),
    ])
    setMembresias(data || [])
    setNoShows(count || 0)
    setPausas(ps || [])
    // Nombre de quien pausó o reanudó (si fue el sistema, no trae persona)
    const ids = [...new Set((ps || []).map((p: any) => p.creado_por).filter(Boolean))] as string[]
    if (ids.length) {
      const { data: st } = await supabase.from('staff').select('id, nombre, primer_apellido').in('id', ids)
      setQuienPauso(Object.fromEntries((st || []).map((s: any) => [s.id, `${s.nombre || ''} ${s.primer_apellido || ''}`.trim()])))
    } else setQuienPauso({})
    setLoading(false)
  }

  // Quién, cuándo y por qué se pausó o reanudó. En "Plan" solo las de la membresía actual si está pausada;
  // en "Historial", todas.
  const tarjetaPausas = (soloDe?: string) => {
    const lista = soloDe ? pausas.filter(p => p.membresia_id === soloDe) : pausas
    if (lista.length === 0) return null
    const nombrePlan = (id: string) => membresias.find(m => m.id === id)?.paquetes?.nombre || 'Plan'
    const cuando = (iso: string) => new Date(iso).toLocaleString('es-MX', {
      timeZone: 'America/Mexico_City', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    return (
      <Tarjeta icon={<Snowflake size={15} />} titulo="Pausas de la membresía"
        ayuda="Quién pausó o reanudó el plan, cuándo y por qué.">
        <div className="space-y-3">
          {lista.map(p => {
            const pauso = p.evento === 'PAUSA'
            const quien = p.creado_por ? (quienPauso[p.creado_por] || 'Alguien del equipo') : 'Automático (terminó la pausa)'
            return (
              <div key={p.id} className="flex gap-3">
                <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${pauso ? 'bg-blue-50 text-blue-600' : 'bg-emerald-50 text-emerald-600'}`}>
                  {pauso ? <Snowflake size={13} /> : <Play size={13} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-bold text-gray-900">
                    {pauso ? `Pausó ${p.dias_pausados} días` : 'Reanudó'} · {nombrePlan(p.membresia_id)}
                  </p>
                  <p className="text-[11px] text-gray-500">{quien} · {cuando(p.created_at)}</p>
                  {pauso && (
                    <p className="text-[11px] text-gray-500">
                      {p.nueva_fecha_fin
                        ? <>Vencimiento: {fecha(p.fecha_fin_original, false)} → <span className="font-semibold text-gray-700">{fecha(p.nueva_fecha_fin, false)}</span></>
                        : 'Sin fecha de vencimiento (sigue esperando su primera reserva)'}
                    </p>
                  )}
                  {!pauso && p.nueva_fecha_fin && (
                    <p className="text-[11px] text-gray-500">Vence el <span className="font-semibold text-gray-700">{fecha(p.nueva_fecha_fin, false)}</span></p>
                  )}
                  {p.motivo && <p className="text-[11px] text-gray-400 mt-0.5 leading-4">{p.motivo}</p>}
                </div>
              </div>
            )
          })}
        </div>
      </Tarjeta>
    )
  }

  const recargarTodo = () => { cargar(); onRefresh?.() }
  const sincronizar = () => backend(`/clientes-estado/sincronizar/${cliente.id}`).catch(() => {})

  const hoy = hoyCDMX()
  const vigentes = membresias.filter(m => (m.estatus === 'Activa' || m.estatus === 'Pausada') && (m.activacion_pendiente || !m.fecha_fin || m.fecha_fin >= hoy))   // sin fecha_fin = plan por clases: dura hasta que se acaben
  const ordenadas = [...vigentes].sort((a, b) =>
    Number(esMigracion(a)) - Number(esMigracion(b)) ||
    Number((b.fecha_inicio || '') <= hoy) - Number((a.fecha_inicio || '') <= hoy) ||
    (b.fecha_fin || '').localeCompare(a.fecha_fin || '') ||
    Number(b.precio_pagado || 0) - Number(a.precio_pagado || 0))
  const actual  = ordenadas.find(m => m.activacion_pendiente || (m.fecha_inicio || '') <= hoy) || null
  const enCola  = vigentes.filter(m => m.id !== actual?.id && !m.activacion_pendiente && (m.fecha_inicio || '') > hoy)
                          .sort((a, b) => a.fecha_inicio.localeCompare(b.fecha_inicio))[0] || null
  const historial = membresias.filter(m => m.id !== actual?.id && m.id !== enCola?.id)
  const enFila = !actual ? membresias.find(m => m.estatus === 'En fila') || null : null   // ya pagó: solo espera a que termine el anterior
  const ultimaVencida = !actual && !enFila ? historial.find(m => m.estatus !== 'Cancelada') : null

  const paq      = actual?.paquetes || {}

  const restan = actual && !actual.activacion_pendiente
    ? (actual.estatus === 'Pausada' && actual.fecha_inicio_pausa && actual.fecha_fin_original
      ? Math.max(0, Math.round((new Date(`${actual.fecha_fin_original.slice(0, 10)}T00:00:00`).getTime() - new Date(`${actual.fecha_inicio_pausa.slice(0, 10)}T00:00:00`).getTime()) / (1000 * 60 * 60 * 24)))
        : dias(actual.fecha_fin))      
    : null

  // Igual que la app: cancelar tarde también cuenta como clase usada
  const usadas   = actual ? reservas.filter(r => r.membresia_id === actual.id && (!['Cancelada', 'Cancelado'].includes(r.estatus) || r.clase_consumida)).length : 0
  // Igual que la app: si la membresía trae `clases_restantes` (planes Legacy migrados con su saldo real), ese es el total; si no, las clases del paquete
  const total    = actual?.clases_restantes != null ? Number(actual.clases_restantes) : (paq.clases_incluidas || null)
  const pctTiempo = actual && !actual.activacion_pendiente && actual.fecha_inicio && actual.fecha_fin
    ? Math.min(100, Math.max(0, Math.round((Date.now() - new Date(`${actual.fecha_inicio}T00:00:00`).getTime()) /
        (new Date(`${actual.fecha_fin}T23:59:59`).getTime() - new Date(`${actual.fecha_inicio}T00:00:00`).getTime()) * 100)))
    : 0

  // Ya usó todas sus clases pero todavía tiene una reservada por venir: el plan se cierra solo cuando pase esa clase
  const ultimaReservada = !!actual && !actual.activacion_pendiente && actual.estatus !== 'Pausada' && total != null && usadas >= total
    && reservas.some(r => r.membresia_id === actual.id && !['Cancelada', 'Cancelado'].includes(r.estatus)
                          && r.clases?.horario && new Date(r.clases.horario).getTime() > Date.now())

  const estado = !actual
    ? (enFila ? { t: 'Pagado · en fila', c: 'bg-amber-50 text-amber-700', i: Hourglass } : ultimaVencida ? { t: 'Vencido', c: 'bg-rose-50 text-rose-700', i: XCircle } : { t: 'Sin plan', c: 'bg-gray-100 text-gray-500', i: XCircle })
    : actual.estatus === 'Pausada' ? { t: 'Pausada', c: 'bg-sky-50 text-sky-700', i: Snowflake }
    : actual.activacion_pendiente ? { t: 'Esperando su primera reserva', c: 'bg-amber-50 text-amber-700', i: Hourglass }
    : ultimaReservada ? { t: 'Última clase reservada', c: 'bg-amber-50 text-amber-700', i: Hourglass }
    : (restan ?? 99) <= 7 ? { t: `Vence en ${restan} ${restan === 1 ? 'día' : 'días'}`, c: 'bg-orange-50 text-orange-700', i: AlertTriangle }
    : { t: 'Vigente', c: 'bg-emerald-50 text-emerald-700', i: CheckCircle2 }
  const EstadoIcon = estado.i

  const cambiarRenovacion = async (cancelar: boolean) => {
    if (!actual) return
    setCambiandoRenov(true)
    try {
      const r = await backend(`/cobros/renovacion/${actual.id}`, { cancelar })
      setToast(cancelar
        ? (r.en_stripe ? 'Renovación cancelada: Stripe ya no le cobrará' : 'Renovación cancelada')
        : (r.en_stripe ? 'Renovación reactivada en Stripe' : 'Renovación reactivada'))
      recargarTodo()
    } catch (e: any) { setToast(e.message) }
    setCambiandoRenov(false)
  }

  const abrirMigracion = async () => {
    setLoadingPaq(true); setModalMigracion(true)
    let q = supabase.from('paquetes').select('id, nombre, vigencia_dias, paquete_precios!inner(sucursal_id, activo)')
      .eq('estatus', 'Activo').eq('paquete_precios.activo', true).order('nombre')
    if (cliente.sucursal_id) q = q.eq('paquete_precios.sucursal_id', cliente.sucursal_id)
    const { data } = await q
    setPaquetes(data || []); setLoadingPaq(false)
  }

  const ejecutarMigracion = async () => {
    const paquete = paquetes.find(p => p.id === paqueteMigra)
    if (!paquete || !fechaInicioMigracion || !fechaFinMigracion) return
    setMigrando(true)

    await supabase.from('membresias').insert([{
      cliente_id:    cliente.id,
      paquete_id:    paqueteMigra,
      fecha_inicio:  fechaInicioMigracion,
      fecha_fin:     fechaFinMigracion,
      estatus:       fechaFinMigracion >= hoyCDMX() ? 'Activa' : 'Vencida',
      precio_pagado: 0,
      origen:        'Migración',
    }])

    await logActividad({
      tipo:        'membresia_migrada',
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} migró la membresía "${paquete.nombre}" a "${cliente.nombre_completo}"`,
      tabla:       'membresias', 
      accion:      'INSERT',
      metadata:    { cliente_id: cliente.id, paquete: paquete.nombre, inicio: fechaInicioMigracion, fin: fechaFinMigracion },
      sucursal_id: cliente.sucursal_id || null, 
      staff_id:    staff?.id,
    })

    await sincronizar()
    setModalMigracion(false)
    setPaqueteMigra('')
    setMigrando(false)
    recargarTodo()
    setToast('Membresía migrada correctamente ✓')
  }

  const abrirCortesia = async () => {
    setLoadingPaq(true); setModalPaquete(true)
    let q = supabase.from('paquetes').select('id, nombre, vigencia_dias, paquete_precios!inner(sucursal_id, activo)')
      .eq('estatus', 'Activo').eq('paquete_precios.activo', true).order('nombre')
    if (cliente.sucursal_id) q = q.eq('paquete_precios.sucursal_id', cliente.sucursal_id)
    const { data } = await q
    setPaquetes(data || []); setLoadingPaq(false)
  }

  const fechaFinCubierta = vigentes.map(m => m.fecha_fin).filter(Boolean).sort().pop()
  const asignarCortesia = async () => {
    const paquete = paquetes.find(p => p.id === paqueteSel)
    if (!paquete) return
    setAsignando(true)
    const inicio = fechaFinCubierta && fechaFinCubierta > hoy ? fechaFinCubierta : hoy
    const finD = new Date(`${inicio}T12:00:00`); finD.setDate(finD.getDate() + paquete.vigencia_dias)
    const fin = finD.toISOString().split('T')[0]

    await supabase.from('membresias').insert({
      cliente_id: cliente.id, paquete_id: paqueteSel, fecha_inicio: inicio, fecha_fin: fin,
      estatus: 'Activa', precio_pagado: 0, origen: 'Cortesia',
    })
    await supabase.from('pagos').insert({
      cliente_id: cliente.id, monto: 0, estatus: 'Completado', metodo_pago: 'Cortesía', canal: 'Navy',
      concepto: `Cortesía — ${paquete.nombre}`, fecha_pago: hoy, sucursal_id: cliente.sucursal_id,
    })
    if (cancelarRenov && actual) await backend(`/cobros/renovacion/${actual.id}`, { cancelar: true }).catch(() => {})
    fetch('/api/correo/paquete-cortesia', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: cliente.email, nombre: cliente.nombre_completo, paquete_nombre: paquete.nombre,
        vigencia_dias: paquete.vigencia_dias, fecha_inicio: fecha(inicio), fecha_fin: fecha(fin),
        tiene_membresia: !!(fechaFinCubierta && fechaFinCubierta > hoy),
      }),
    }).catch(() => {})
    await logActividad({
      tipo:        'paquete_asignado_cortesia',
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} regaló "${paquete.nombre}" a "${cliente.nombre_completo}"`,
      tabla:       'membresias', accion: 'INSERT',
      metadata:    { cliente_id: cliente.id, paquete: paquete.nombre, inicio, fin },
      sucursal_id: cliente.sucursal_id || null, staff_id: staff?.id,
    })
    await sincronizar()
    setModalPaquete(false); setPaqueteSel(''); setCancelarRenov(false); setAsignando(false)
    recargarTodo()
    setToast('Paquete regalado y correo enviado ✓')
  }

  type Nivel = 'ok' | 'ojo' | 'bloquea'
  const reglas: { icon: ReactNode; label: string; val: string; que: string; nivel: Nivel; accion?: { t: string; f: () => void } }[] = actual ? [
    ...(noShows > 0 ? [{
      icon: <Ban size={15} />, label: 'No Show sin pagar', nivel: 'bloquea' as Nivel,
      val: `${noShows} ${noShows === 1 ? 'pendiente' : 'pendientes'}`,
      que: 'No puede reservar en la app hasta que la pague desde su celular. Dirección y gerencia pueden condonarla directamente aquí.',
      accion: esDireccionOGerencia ? {
        t: 'Condonar penalización',
        f: async () => {
          try {
            const { data: pen } = await supabase.from('penalizaciones_noshow').select('id, estatus').eq('cliente_id', cliente.id)
            const pendiente = pen?.find(p => String(p.estatus).toLowerCase() === 'pendiente')

            if (pendiente) {
              await backend(`/soporte/cliente/${cliente.id}/condonar/${pendiente.id}`)
              setToast('Penalización condonada: ya puede reservar.')
              recargarTodo()
            } else {
              setToast('No se encontró ninguna penalización pendiente.')
            }
          } catch (e: any) {
            setToast(e.message)
          } 
        }
      } : undefined,
    }]: []),
    {
      icon: <Repeat size={15} />, label: 'Renovación automática',
      nivel: (paq.es_recurrente && !actual.stripe_subscription_id && !actual.renovacion_cancelada) ? 'ojo' as Nivel : 'ok' as Nivel,
      val: !paq.es_recurrente && actual.stripe_subscription_id && !actual.renovacion_cancelada ? `Siguiente plan programado: se cobra el ${fecha(actual.fecha_fin, false)}`
        : !paq.es_recurrente ? 'No aplica · pago único'
        : actual.renovacion_cancelada ? 'Cancelada'
        : actual.stripe_subscription_id ? `Se cobra el ${fecha(actual.fecha_fin, false)}` : 'Sin tarjeta guardada',
      que: !paq.es_recurrente && actual.stripe_subscription_id && !actual.renovacion_cancelada ? 'Ya se programó su siguiente plan: ese día se le cobra solo a su tarjeta y arranca.'
        : !paq.es_recurrente ? 'Cuando termine, tendrá que comprar otro plan.'
        : actual.renovacion_cancelada ? 'No se le volverá a cobrar; al terminar tendrá que comprar otro plan.'
        : actual.stripe_subscription_id ? 'Stripe le cobra solo ese día y su plan se extiende solo.'
        : 'Al terminar no se cobrará solo. Cóbrale con su tarjeta o envíale el cobro a su app para guardarla.',
      accion: paq.es_recurrente && !actual.stripe_subscription_id && !actual.renovacion_cancelada ? { t: 'Cobrar con tarjeta', f: () => setModalPago(true) } : undefined,
    },
    {
      icon: <Ticket size={15} />, label: 'Clases',
      nivel: total && total - usadas <= 1 ? 'ojo' as Nivel : 'ok' as Nivel,
      val: total ? `${usadas} de ${total} usadas` : `Ilimitadas · ${usadas} reservadas`,
      que: total ? (total - usadas <= 0 ? 'Ya usó todas sus clases; necesita otro plan para seguir reservando.'
                                         : `Le ${total - usadas === 1 ? 'queda 1 clase' : `quedan ${total - usadas} clases`}${actual.fecha_fin ? ` hasta el ${fecha(actual.fecha_fin, false)}` : ''}.`)
                 : 'Puede reservar todas las clases que quiera mientras su plan esté vigente.',
    },
    {
      icon: <Clock size={15} />, label: 'Cancelar una clase', nivel: 'ok' as Nivel, val: 'Hasta 12 h antes',
      que: 'Desde la app puede cancelar hasta 12 horas antes. Después, solo recepción puede cancelar.',
    },
    {
      icon: <AlertTriangle size={15} />, label: 'No Show', nivel: 'ok' as Nivel,
      val: paq.penalizacion_noshow ? `${dinero(paq.monto_penalizacion)} por falta` : 'Sin penalización',
      que: paq.penalizacion_noshow ? 'Si reserva y no llega, se le cobra solo a su tarjeta guardada.' : 'Su paquete no cobra por faltar a una clase.',
    },
    {
      icon: <MapPin size={15} />, label: 'Acceso', nivel: 'ok' as Nivel,
      val: [paq.acceso_total ? 'Todas las salas' : 'Salas de su paquete', paq.acceso_sucursal_hermana && 'sucursal hermana'].filter(Boolean).join(' + '),
      que: paq.acceso_sucursal_hermana ? 'También puede reservar en la sucursal hermana.' : 'Solo puede reservar en su sucursal.',
    },
  ] : []
  const alertas = reglas.filter(r => r.nivel !== 'ok')
  const SEMAFORO: Record<Nivel, { caja: string; punto: string; texto: string; etiqueta: string }> = {
    bloquea: { caja: 'bg-red-50 border-red-100',         punto: 'bg-red-500',     texto: 'text-red-700',     etiqueta: 'Bloquea' },
    ojo:     { caja: 'bg-amber-50 border-amber-100',     punto: 'bg-amber-400',   texto: 'text-amber-800',   etiqueta: 'Revisar' },
    ok:      { caja: 'bg-white border-gray-100',         punto: 'bg-emerald-500', texto: 'text-gray-800',    etiqueta: 'En orden' },
  }

  // Cobro automático: su plan mensual se renueva solo, o ya se le programó el siguiente plan (aunque el actual sea de pago único, ej. Legacy)
  const renovacionActiva = !!(actual?.stripe_subscription_id && !actual?.renovacion_cancelada)
  const avisoVence = actual && !actual.activacion_pendiente && actual.estatus !== 'Pausada' && restan != null && restan >= 0 && restan <= 7 && !renovacionActiva
  const hayBloqueo = alertas.some(a => a.nivel === 'bloquea')

  if (loading) return (
    <div className="space-y-4">{[200, 70, 160].map(h => <div key={h} className="animate-pulse rounded-[18px] bg-gray-100" style={{ height: h }} />)}</div>
  )

  return (
    <div className="space-y-4">
      {toast && <ToastExito titulo="✓ Listo" mensaje={toast} onClose={() => setToast(null)} duracion={3000} />}

      <ModalPagoSucursal isOpen={modalPago} cliente={cliente} onClose={() => setModalPago(false)}
        onSuccess={() => { setModalPago(false); recargarTodo() }} />
      <ModalFechasMembresia isOpen={!!membFechas} membresiaId={membFechas} onClose={() => setMembFechas(null)}
        onSuccess={recargarTodo} />
      <ModalPausarMembresia isOpen={pausarOpen} membresia={actual} clienteId={cliente.id} onClose={() => setPausarOpen(false)}
        onSuccess={recargarTodo} />
      <ModalReanudarMembresia isOpen={reanudarOpen} membresia={actual} clienteId={cliente.id} onClose={() => setReanudarOpen(false)}
        onSuccess={recargarTodo} />

      {/* ── Avisos: lo que hay que atender con este cliente ── */}
      {(avisoVence || alertas.length > 0) && (
        <div className={`space-y-2 rounded-2xl border px-4 py-3 text-sm ${hayBloqueo ? 'border-rose-200 bg-rose-50 text-rose-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
          {avisoVence && (
            <div className="flex gap-2.5">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>
                Su membresía <b>{restan === 0 ? 'vence hoy' : `vence en ${restan} ${restan === 1 ? 'día' : 'días'}`}</b> ({fecha(actual.fecha_fin, false)}) y no se le cobrará sola. Ofrécele renovar.
              </span>
            </div>
          )}
          {alertas.map(a => (
            <div key={a.label} className="flex gap-2.5">
              {a.nivel === 'bloquea' ? <Ban size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
              <div className="min-w-0 flex-1">
                <span><b>{a.label}: {a.val}.</b> {a.que}</span>
                {a.accion && (
                  <button onClick={a.accion.f} className="mt-1.5 block rounded-lg bg-[#171B24] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90">
                    {a.accion.t} →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Plan actual ── */}
      <section className="rounded-[18px] border border-gray-200 bg-white p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wide text-gray-500">PLAN ACTUAL</p>
            <p className="mt-0.5 truncate text-[22px] font-black leading-tight tracking-tight text-gray-900">
              {actual?.paquetes?.nombre || enFila?.paquetes?.nombre || (ultimaVencida ? ultimaVencida.paquetes?.nombre : 'Sin plan')}
            </p>
            <p className="mt-0.5 text-xs text-gray-500">
              {actual
                ? [actual.precio_pagado ? dinero(actual.precio_pagado) : 'Sin costo', paq.vigencia_dias && `${paq.vigencia_dias} días`, actual.origen && `vía ${actual.origen}`].filter(Boolean).join(' · ')
                : enFila ? 'Ya está pagado: empieza al terminar su plan actual, con su primera reserva'
                : ultimaVencida ? `Terminó el ${fecha(ultimaVencida.fecha_fin)}` : 'Todavía no compra un plan'}
            </p>
          </div>
          <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2 py-1 text-[11px] font-bold ${estado.c}`}>
            <EstadoIcon size={12} /> {estado.t}
          </span>
        </div>

        {actual && !actual.activacion_pendiente && (
          <>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="text-4xl font-black leading-none text-gray-900">{Math.max(0, restan ?? 0)}</p>
                <p className="mt-1 text-xs text-gray-500">
                  {actual.estatus === 'Pausada' ? 'días de plan congelados' : (restan === 1 ? 'día restante' : 'días restantes')}
                </p>
              </div>
              {total != null && actual.estatus !== 'Pausada' && (
                <div className="text-right">
                  <p className="text-2xl font-black leading-none text-gray-900">{Math.max(0, total - usadas)}</p>
                  <p className="mt-1 text-xs text-gray-500">{total - usadas === 1 ? 'clase disponible' : 'clases disponibles'}</p>
                </div>
              )}
            </div>

            {actual.estatus === 'Pausada' && (
              <div className="mt-3 space-y-1.5 rounded-2xl bg-sky-50 px-4 py-3 text-xs">
                <div className="flex justify-between"><span className="text-sky-700">Se pausó el</span><b className="text-gray-900">{fecha(actual.fecha_inicio_pausa, false)}</b></div>
                <div className="flex justify-between"><span className="text-sky-700">Días de pausa autorizados</span><b className="text-gray-900">+{actual.dias_pausa_programados || 0} días</b></div>
                <div className="flex justify-between"><span className="text-sky-700">Nueva fecha de vencimiento</span><b className="text-emerald-700">{fecha(actual.fecha_fin, false)}</b></div>
              </div>
            )}

            <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-gray-100">
              <div className={`h-full rounded-full ${actual.estatus === 'Pausada' ? 'bg-sky-400' : (restan ?? 99) <= 7 ? 'bg-orange-400' : 'bg-emerald-500'}`}
                style={{ width: `${pctTiempo}%` }} />
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-gray-500">
              <span>Empezó {fecha(actual.fecha_inicio, false)}</span>
              <span>Vence {fecha(actual.fecha_fin, false)}</span>
            </div>
          </>
        )}

        {actual?.activacion_pendiente && (
          <div className="mt-4 rounded-2xl bg-gray-50 px-4 py-3 text-sm leading-5 text-gray-600">
            Su plan <b className="text-gray-900">todavía no empieza a contar</b>. Arranca con sus {paq.vigencia_dias} días completos el día que reserve su primera clase
            {actual.fecha_compra ? <> (lo compró el {fecha(actual.fecha_compra)}; si no reserva, se activa solo a los 30 días)</> : null}.
          </div>
        )}
      </section>

      {/* ── Renovación automática (solo planes recurrentes) ── */}
      {actual && (paq.es_recurrente || renovacionActiva) && (
        <div className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${
          actual.renovacion_cancelada ? 'border-rose-200 bg-rose-50' : actual.stripe_subscription_id ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white ${
            actual.renovacion_cancelada ? 'text-rose-600' : actual.stripe_subscription_id ? 'text-emerald-600' : 'text-amber-600'}`}>
            {actual.stripe_subscription_id && !actual.renovacion_cancelada ? <Repeat size={17} /> : actual.renovacion_cancelada ? <XCircle size={17} /> : <CreditCard size={17} />}
          </span>
          <div className="min-w-0 flex-1">
            <p className={`text-sm font-black ${actual.renovacion_cancelada ? 'text-rose-700' : actual.stripe_subscription_id ? 'text-emerald-800' : 'text-amber-800'}`}>
              {actual.renovacion_cancelada ? 'Cobro automático cancelado'
                : actual.stripe_subscription_id ? 'Cobro automático activo' : 'Plan mensual sin tarjeta guardada'}
            </p>
            <p className="mt-0.5 text-xs leading-4 text-gray-600">
              {actual.renovacion_cancelada ? `No se le volverá a cobrar. Su plan termina el ${fecha(actual.fecha_fin)}.`
                : actual.stripe_subscription_id ? (actual.activacion_pendiente
                    ? 'El primer cobro se programa cuando arranque su plan.'
                    : !paq.es_recurrente
                    ? `Ya se programó su siguiente plan: el ${fecha(actual.fecha_fin)} se le cobra solo a su tarjeta y ese día arranca. No hace falta volver a cobrarle.`
                    : `Stripe le cobra solo el ${fecha(actual.fecha_fin)} y su plan se extiende.`)
                : 'Al terminar no se cobrará solo. Cóbrale con su tarjeta o envíale el cobro a su app para guardarla.'}
            </p>
          </div>
          {esDireccion && actual.stripe_subscription_id && (
            <button onClick={() => cambiarRenovacion(!actual.renovacion_cancelada)} disabled={cambiandoRenov}
              className={`shrink-0 rounded-xl px-3 py-2 text-xs font-bold transition disabled:opacity-50 ${
                actual.renovacion_cancelada ? 'bg-emerald-600 text-white hover:bg-emerald-700' : 'border border-rose-200 bg-white text-rose-600 hover:bg-rose-50'}`}>
              {cambiandoRenov ? '…' : actual.renovacion_cancelada ? 'Reactivar' : 'Cancelar cobro automático'}
            </button>
          )}
        </div>
      )}

      {/* ── Acción principal (si ya tiene un plan pagado en fila, no se ofrece cobrar de nuevo) ── */}
      {!enFila && <button onClick={() => setModalPago(true)}
        className="flex w-full items-center gap-3 rounded-2xl bg-[#171B24] px-4 py-3.5 text-left text-white transition hover:opacity-95">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/10"><RefreshCw size={17} /></span>
        <span className="min-w-0 flex-1">
          <b className="block text-sm font-black">{actual ? 'Renovar o cambiar de plan' : 'Cobrarle un plan'}</b>
          <span className="block text-xs text-white/55">Cobra con su tarjeta guardada o mándale el cobro a su app</span>
        </span>
        <ChevronRight size={18} />
      </button>}

      {/* ── Otras acciones (con permisos) ── */}
      <div>
        <p className="mb-2 text-sm font-black text-gray-900">Otras acciones</p>
        <div className="grid grid-cols-2 gap-2">
          <Accion tono="verde" icon={<Gift size={16} />} titulo="Regalar un paquete" desc="Sin costo; le llega un correo"
            onClick={abrirCortesia} bloqueado={!esDireccion ? 'Solo Dirección' : undefined} />
          {actual?.estatus === 'Pausada' ? (
            <Accion tono="verde" icon={<Play size={16} />} titulo="Reanudar membresía" desc="Descongela el plan y ajusta el vencimiento"
              onClick={() => setReanudarOpen(true)} bloqueado={!esDireccionOGerencia ? 'Solo Dirección y Gerencia' : undefined} />
          ) : (
            <Accion tono="azul" icon={<Snowflake size={16} />} titulo="Pausar membresía" desc="Congela días y recorre el vencimiento"
              onClick={() => setPausarOpen(true)} bloqueado={!esDireccionOGerencia ? 'Solo Dirección y Gerencia' : !actual ? 'Necesita un plan activo' : undefined} />
          )}
          <Accion icon={<Calendar size={16} />} titulo="Cambiar fechas" desc="Mover el inicio o el vencimiento del plan"
            onClick={() => actual && setMembFechas(actual.id)}
            bloqueado={!esDireccionOGerencia ? 'Solo Dirección y Gerencia' : !actual ? 'Necesita un plan activo' : undefined} />
          <Accion icon={<Layers size={16} />} titulo="Registrar plan anterior" desc="Migración del sistema viejo, sin cobro"
            onClick={abrirMigracion} bloqueado={!esDireccionOGerencia ? 'Solo Dirección y Gerencia' : undefined} />
        </div>
      </div>

      {/* Si el plan está pausado: quién lo pausó, cuándo y por qué */}
      {actual?.estatus === 'Pausada' && tarjetaPausas(actual.id)}

      {enCola && (
        <div className="flex items-center gap-3 rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50/60 px-4 py-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white text-indigo-600"><Clock size={17} /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-bold tracking-wide text-indigo-600">SIGUE DESPUÉS · YA PAGADO</p>
            <p className="text-sm font-black text-gray-900">{enCola.paquetes?.nombre}</p>
            <p className="text-xs text-gray-500">{fecha(enCola.fecha_inicio)} → {fecha(enCola.fecha_fin)}</p>
          </div>
          {esDireccionOGerencia && (
            <button onClick={() => setMembFechas(enCola.id)} className="shrink-0 text-xs font-bold text-indigo-600 hover:underline">Cambiar fechas</button>
          )}
        </div>
      )}

      {/* ── Reglas de su plan ── */}
      {actual && (
        <Tarjeta icon={<Ticket size={15} />} titulo="Reglas de su plan" ayuda={`Lo que aplica para ${actual.paquetes?.nombre || 'su plan'}.`}>
          <div>
            {reglas.map(r => {
              const st = SEMAFORO[r.nivel]
              return (
                <div key={r.label} className="flex gap-3 border-b border-gray-100 py-2.5 last:border-0">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${st.punto}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="text-[13px] text-gray-500">{r.label}</span>
                      <b className={`text-right text-[13px] font-black ${r.nivel === 'ok' ? 'text-gray-900' : st.texto}`}>{r.val}</b>
                    </div>
                    <p className="mt-0.5 text-xs leading-4 text-gray-400">{r.que}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </Tarjeta>
      )}

      {/* ── Planes anteriores ── */}
      <Tarjeta icon={<History size={15} />} titulo="Planes anteriores" ayuda="Del más reciente al más antiguo.">
        {historial.length === 0 ? (
          <p className="rounded-xl bg-gray-50 py-4 text-center text-xs text-gray-400">Sin planes anteriores.</p>
        ) : (
          <div>
            {historial.slice(0, 10).map(m => (
              <div key={m.id} className="flex items-center justify-between gap-3 border-b border-gray-100 py-2.5 last:border-0">
                <div className="min-w-0">
                  <b className="block truncate text-[13px] text-gray-900">{m.paquetes?.nombre || 'Paquete'}</b>
                  <p className="text-xs text-gray-500">{fecha(m.fecha_inicio, false)} → {fecha(m.fecha_fin, false)}{m.origen ? ` · ${m.origen}` : ''}</p>
                </div>
                <div className="shrink-0 text-right">
                  <b className="block text-xs text-gray-700">{m.precio_pagado ? dinero(m.precio_pagado) : 'Sin costo'}</b>
                  <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                    m.estatus === 'Cancelada' ? 'bg-rose-50 text-rose-600' : m.estatus === 'Activa' ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-500'}`}>{m.estatus}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </Tarjeta>

      {/* Historial de pausas (si alguna vez se pausó y ahorita no está pausada) */}
      {actual?.estatus !== 'Pausada' && tarjetaPausas()}

      {modalPaquete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div onClick={() => setModalPaquete(false)} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative bg-white rounded-[24px] shadow-2xl p-6 w-full max-w-sm space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center"><Gift size={18} /></div>
              <div>
                <h3 className="text-lg font-black text-gray-900">Regalar un paquete</h3>
                <p className="text-xs text-gray-400">
                  {fechaFinCubierta && fechaFinCubierta > hoy
                    ? `Empieza cuando termine lo que ya tiene (${fecha(fechaFinCubierta)}).`
                    : 'Empieza hoy.'} Sin costo; le llega un correo.
                </p>
              </div>
            </div>
            {loadingPaq ? <div className="py-8 text-center text-gray-400 text-sm">Cargando paquetes...</div> : (
              <select value={paqueteSel} onChange={e => setPaqueteSel(e.target.value)}
                className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-gray-50">
                <option value="">Elige el paquete</option>
                {paquetes.map(p => <option key={p.id} value={p.id}>{p.nombre} — {p.vigencia_dias} días</option>)}
              </select>
            )}
            {actual?.paquetes?.es_recurrente && actual?.stripe_subscription_id && !actual?.renovacion_cancelada && (
              <label className="flex items-center gap-3 cursor-pointer bg-orange-50 border border-orange-100 rounded-xl px-4 py-3">
                <input type="checkbox" checked={cancelarRenov} onChange={e => setCancelarRenov(e.target.checked)} className="w-4 h-4 rounded" />
                <div>
                  <p className="text-xs font-bold text-orange-700">Cancelar su renovación automática</p>
                  <p className="text-[11px] text-orange-500">Stripe no le cobrará al terminar su plan actual</p>
                </div>
              </label>
            )}
            <div className="flex gap-2">
              <button onClick={() => { setModalPaquete(false); setCancelarRenov(false) }}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50">Cancelar</button>
              <button onClick={asignarCortesia} disabled={!paqueteSel || asignando}
                className="flex-1 py-2.5 bg-[#171B24] text-white rounded-xl text-sm font-bold hover:bg-gray-700 disabled:opacity-40">
                {asignando ? 'Regalando…' : 'Regalar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalMigracion && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div onClick={() => setModalMigracion(false)} className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
          <div className="relative bg-white rounded-[24px] shadow-2xl p-6 w-full max-w-sm space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><Layers size={18} /></div>
              <div>
                <h3 className="text-lg font-black text-gray-900">Migrar membresía</h3>
                <p className="text-xs text-gray-400">Registra un plan anterior o activo sin cobro ni cargos en tarjeta.</p>
              </div>
            </div>

            {loadingPaq ? <div className="py-8 text-center text-gray-400 text-sm">Cargando paquetes...</div> : (
              <div className="space-y-3">
                <div>
                  <label className="text-[11px] font-bold text-gray-500 mb-1 block">Paquete</label>
                  <select value={paqueteMigra} onChange={e => {
                      const pSel = paquetes.find(p => p.id === e.target.value)
                      setPaqueteMigra(e.target.value)
                      if (pSel && fechaInicioMigracion) {
                        const d = new Date(`${fechaInicioMigracion}T12:00:00`)
                        d.setDate(d.getDate() + pSel.vigencia_dias)
                        setFechaFinMigracion(d.toISOString().split('T')[0])
                      }
                    }}
                    className="w-full border border-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-gray-50">
                    <option value="">Elige el paquete</option>
                    {paquetes.map(p => <option key={p.id} value={p.id}>{p.nombre} — {p.vigencia_dias} días</option>)}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-gray-500 mb-1 block">Fecha inicio</label>
                    <input type="date" value={fechaInicioMigracion} onChange={e => {
                        const nuevaFecha = e.target.value
                        setFechaInicioMigracion(nuevaFecha)
                        const pSel = paquetes.find(p => p.id === paqueteMigra)
                        if (pSel && nuevaFecha) {
                          const d = new Date(`${nuevaFecha}T12:00:00`)
                          d.setDate(d.getDate() + pSel.vigencia_dias)
                          setFechaFinMigracion(d.toISOString().split('T')[0])
                        }
                      }}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs outline-none bg-gray-50" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-gray-500 mb-1 block">Fecha fin</label>
                    <input type="date" value={fechaFinMigracion} onChange={e => setFechaFinMigracion(e.target.value)}
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs outline-none bg-gray-50" />
                  </div>
                </div>
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button onClick={() => setModalMigracion(false)}
                className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50">Cancelar</button>
              <button onClick={ejecutarMigracion} disabled={!paqueteMigra || migrando}
                className="flex-1 py-2.5 bg-indigo-600 text-white rounded-xl text-sm font-bold hover:bg-indigo-700 disabled:opacity-40">
                {migrando ? 'Migrando…' : 'Guardar migración'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}