'use client'
// src/components/clientes/DrawerEditarCliente.tsx
// Drawer para editar un cliente. Se adapta según el tipo: cliente Navy, Wellhub, TotalPass o clase muestra.
import { useState, useEffect, useCallback } from 'react'
import { X, User, CreditCard, LifeBuoy, Activity, Sparkles, MapPin, Calendar } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import ToastExito from '@/components/ToastExito'
import { logActividad } from '@/lib/log-actividad'
import { useAuth } from '@/context/AuthContext'
import TabDatos from '@/components/clientes/editar/TabDatos'
import TabMembresia from '@/components/clientes/editar/TabMembresia'
import TabAcceso from '@/components/clientes/editar/TabAcceso'
import TabPlataforma from '@/components/clientes/editar/TabPlataforma'
import TabProspecto from '@/components/clientes/editar/TabProspecto'
import { tipoDeCliente, TIPOS } from '@/components/clientes/editar/tipoCliente'
import { apiSoporte, hoyCDMX, fechaLarga } from '@/components/clientes/editar/utils'

interface Props {
  isOpen:    boolean
  cliente:   any
  onClose:   () => void
  onSuccess: () => void
}

type Tab = 'datos' | 'membresia' | 'plataforma' | 'seguimiento' | 'acceso'

const formVacio = {
  nombre: '', primer_apellido: '', segundo_apellido: '', email: '', telefono: '',
  fecha_nacimiento: '', sexo: '', sucursal_id: '', forma_pago: '', estatus: 'Activo',
  nps: '', fecha_alta_original: '',
}

export default function DrawerEditarCliente({ isOpen, cliente, onClose, onSuccess }: Props) {
  const { staff } = useAuth()
  const esDireccion = staff?.rol === 'direccion'
  const puedeCondonar = esDireccion || ['gerente', 'gerencia'].includes(String(staff?.rol || '').trim().toLowerCase())   // quitar No Show: dirección y gerentes

  const [tab,       setTab]        = useState<Tab>('datos')
  const [form,       setForm]       = useState(formVacio)
  const [notas,      setNotas]      = useState('')
  const [sucursales, setSucursales] = useState<{ id: string; nombre: string }[]>([])
  const [membresias, setMembresias] = useState<any[]>([])
  const [soporte,    setSoporte]    = useState<any>(null)
  const [cargandoSop, setCargandoSop] = useState(false)
  const [guardando,  setGuardando]  = useState(false)
  const [toast,      setToast]      = useState(false)
  const [error,      setError]      = useState('')

  const set = (k: string, v: string) => setForm(p => ({ ...p, [k]: v }))

  const cargarMembresias = useCallback(async () => {
    if (!cliente) return
    const { data } = await supabase.from('membresias')
      .select('*, paquetes(nombre, vigencia_dias)')
      .eq('cliente_id', cliente.id)
      .order('fecha_inicio', { ascending: false })
    setMembresias(data || [])
  }, [cliente])

  const cargarSoporte = useCallback(async () => {
    if (!cliente) return
    setCargandoSop(true)
    try { setSoporte(await apiSoporte(`/cliente/${cliente.id}`)) }
    catch { setSoporte(null) }
    setCargandoSop(false)
  }, [cliente])

  useEffect(() => {
    if (!cliente || !isOpen) return
    setTab('datos'); setError(''); setSoporte(null)
    setForm({
      nombre:              cliente.nombre || cliente.nombre_completo?.split(' ')[0] || '',
      primer_apellido:     cliente.primer_apellido || '',
      segundo_apellido:    cliente.segundo_apellido || '',
      email:               cliente.email || '',
      telefono:            cliente.telefono || '',
      fecha_nacimiento:    cliente.fecha_nacimiento?.slice(0, 10) || '',
      sexo:                cliente.sexo || '',
      sucursal_id:         cliente.sucursal_id || '',
      forma_pago:          cliente.forma_pago || '',
      estatus:             cliente.estatus || 'Activo',
      nps:                 cliente.nps?.toString() || '',
      fecha_alta_original: cliente.fecha_alta_original?.slice(0, 10) || '',
    })
    cargarMembresias()
    cargarSoporte()
    supabase.from('sucursales').select('id, nombre').eq('estatus', 'Activa').order('nombre')
      .then(({ data }) => setSucursales(data || []))
  }, [cliente, isOpen, cargarMembresias, cargarSoporte])

  // Plan actual (para las notas y para saber si es cliente Navy)
  const hoy = hoyCDMX()
  const activas = membresias.filter(m => m.estatus === 'Activa')
  const actual = activas
      .filter(m => m.fecha_inicio <= hoy && (!m.fecha_fin || m.fecha_fin >= hoy) && !m.activacion_pendiente)
      .sort((a, b) => (a.fecha_fin || '9999-12-31').localeCompare(b.fecha_fin || '9999-12-31'))[0]
    || activas.find(m => m.activacion_pendiente) || null

  useEffect(() => { setNotas(actual?.notas || '') }, [actual?.id])  // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen || !cliente) return null

  const tipo = tipoDeCliente(cliente, activas.length > 0)
  const info = TIPOS[tipo]

  const tabs: { key: Tab; label: string; icon: any }[] = [
    { key: 'datos', label: 'Datos', icon: User },
    ...(tipo === 'navy'      ? [{ key: 'membresia'   as Tab, label: 'Membresía', icon: CreditCard }] : []),
    ...(tipo === 'wellhub' || tipo === 'totalpass'
                             ? [{ key: 'plataforma'  as Tab, label: `Actividad en ${info.etiqueta}`, icon: Activity }] : []),
    ...(tipo === 'prospecto' ? [{ key: 'seguimiento' as Tab, label: 'Seguimiento', icon: Sparkles }] : []),
    { key: 'acceso', label: 'Acceso y soporte', icon: LifeBuoy },
  ]

  const iniciales = (cliente.nombre_completo || cliente.email || '?')
    .split(' ').filter(Boolean).slice(0, 2).map((p: string) => p[0]).join('').toUpperCase()
  const sucursal = sucursales.find(s => s.id === cliente.sucursal_id)?.nombre

  const guardar = async () => {
    if (!form.nombre.trim() || !form.email.trim()) { setError('El nombre y el correo son obligatorios.'); setTab('datos'); return }
    setGuardando(true); setError('')
    try {
      const email = form.email.trim().toLowerCase()
      const correoCambio = email !== (cliente.email || '').trim().toLowerCase()
      const nombreCompleto = [form.nombre, form.primer_apellido, form.segundo_apellido].map(x => x.trim()).filter(Boolean).join(' ')

      const cambiaNotas = !!actual && (actual.notas || '') !== notas
      const [{ error: e1 }, r2] = await Promise.all([
        supabase.from('clientes').update({
          nombre_completo:     nombreCompleto,
          primer_apellido:     form.primer_apellido.trim(),
          segundo_apellido:    form.segundo_apellido.trim(),
          email,
          telefono:            form.telefono.trim(),
          fecha_nacimiento:    form.fecha_nacimiento || null,
          sexo:                form.sexo,
          sucursal_id:         form.sucursal_id || null,
          forma_pago:          form.forma_pago,
          estatus:             form.estatus,
          nps:                 form.nps ? Number(form.nps) : null,
          fecha_alta_original: form.fecha_alta_original || null,
        }).eq('id', cliente.id),
        cambiaNotas
          ? supabase.from('membresias').update({ notas: notas || null }).eq('id', actual.id)
          : Promise.resolve({ error: null }),
      ])
      if (e1) throw e1
      if ((r2 as any).error) throw (r2 as any).error

      // Si cambió el correo y tiene cuenta, el correo de acceso cambia también
      let avisoCorreo = ''
      if (correoCambio && cliente.supabase_user_id) {
        try { await apiSoporte(`/cliente/${cliente.id}/sincronizar-correo`, 'POST') }
        catch (e: any) { avisoCorreo = e.message }
      }

      logActividad({
        tipo:        'cliente_editado',
        descripcion: `${staff?.nombre} ${staff?.primer_apellido} editó el perfil de "${nombreCompleto}"`,
        tabla:       'clientes',
        accion:      'UPDATE',
        metadata:    { cliente_id: cliente.id, email, correo_cambio: correoCambio },
        sucursal_id: form.sucursal_id || null,
        staff_id:    staff?.id,
      })?.catch?.(() => {})

      if (avisoCorreo) {
        setError(`Se guardaron los datos, pero el correo de acceso no se pudo cambiar: ${avisoCorreo}`)
        setTab('acceso')
      } else {
        setToast(true)
      }
      cargarSoporte()
      onSuccess()
    } catch (e: any) {
      setError(`No se pudo guardar: ${e.message || 'inténtalo de nuevo'}`)
    }
    setGuardando(false)
  }

  const muestraGuardar = tab === 'datos' || tab === 'membresia'

  return (
    <>
      {toast && <ToastExito titulo="Cliente actualizado" mensaje="Los cambios se guardaron correctamente." onClose={() => setToast(false)} />}

      <div onClick={onClose} className="fixed inset-0 z-[60] bg-gray-900/35 backdrop-blur-[2px]" />

      <div className="fixed bottom-3 right-3 top-3 z-[61] flex w-[min(600px,calc(100vw-24px))] flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl">

        {/* Encabezado oscuro (mismo estilo que el perfil) */}
        <header className="shrink-0 p-6 text-white" style={{ background: '#171B24' }}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-4">
              <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[18px] bg-white text-lg font-black text-gray-900">{iniciales}</span>
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wide text-white/55">EDITAR CLIENTE</p>
                <h2 className="truncate text-xl font-black tracking-tight">{cliente.nombre_completo || 'Sin nombre'}</h2>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-[11px] font-bold">
                  <span className="rounded-lg bg-white px-2 py-0.5 text-gray-900">{info.etiqueta}</span>
                  {sucursal && <span className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5"><MapPin size={10} /> {sucursal}</span>}
                  <span className="flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5"><Calendar size={10} /> Desde {fechaLarga(cliente.created_at)}</span>
                  {cliente.origen === 'Migración' && <span className="rounded-lg bg-amber-400/15 px-2 py-0.5 text-amber-300">Sistema anterior</span>}
                </div>
              </div>
            </div>
            <button onClick={onClose} className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white/60 hover:bg-white/10 hover:text-white"><X size={18} /></button>
          </div>
          <p className="mt-3 text-xs text-white/55">{info.descripcion}</p>
        </header>

        {/* Pestañas */}
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-gray-100 px-4 py-2.5">
          {tabs.map(t => {
            const Icon = t.icon
            return (
              <button key={t.key} onClick={() => setTab(t.key)}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-bold transition ${
                  tab === t.key ? 'bg-[#171B24] text-white' : 'text-gray-500 hover:bg-gray-100'}`}>
                <Icon size={13} /> {t.label}
              </button>
            )
          })}
        </nav>

        {/* Contenido */}
        <div className="flex-1 overflow-y-auto bg-gray-50/60 p-5">
          {error && <div className="mb-4 text-xs font-bold text-red-700 bg-red-50 border border-red-100 rounded-xl p-3">{error}</div>}

          {tab === 'datos' && (
            <TabDatos cliente={cliente} form={form} set={set} sucursales={sucursales} tipo={tipo} correoOriginal={cliente.email} />
          )}
          {tab === 'membresia' && (
            <TabMembresia cliente={cliente} membresias={membresias} esDireccion={esDireccion}
              notas={notas} setNotas={setNotas}
              onCambio={() => { cargarMembresias(); cargarSoporte(); onSuccess() }} onRefresh={cargarMembresias}/>
          )}
          {tab === 'plataforma' && (tipo === 'wellhub' || tipo === 'totalpass') && (
            <TabPlataforma cliente={cliente} tipo={tipo} soporte={soporte} cargando={cargandoSop} />
          )}
          {tab === 'seguimiento' && <TabProspecto cliente={cliente} soporte={soporte} cargando={cargandoSop} />}
          {tab === 'acceso' && (
            <TabAcceso cliente={cliente} tipo={tipo} soporte={soporte} cargando={cargandoSop}
              recargar={cargarSoporte} esDireccion={esDireccion} puedeCondonar={puedeCondonar} irA={t => setTab(t as Tab)}
              onEliminado={m => { alert(m); onSuccess(); onClose() }} />
          )}
        </div>

        {/* Pie */}
        {muestraGuardar && (
          <div className="flex shrink-0 gap-3 border-t border-gray-100 bg-white px-5 py-4">
            <button onClick={onClose} className="flex-1 py-3 border border-gray-200 rounded-xl text-sm font-bold text-gray-700 hover:bg-gray-50">Cancelar</button>
            <button onClick={guardar} disabled={guardando}
              className="flex-1 py-3 bg-[#171B24] text-white rounded-xl text-sm font-bold hover:opacity-90 disabled:opacity-50">
              {guardando ? 'Guardando...' : 'Guardar cambios'}
            </button>
          </div>
        )}
      </div>
    </>
  )
}