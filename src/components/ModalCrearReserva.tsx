'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { X, Search, Check, AlertCircle, Snowflake } from 'lucide-react'
import { logActividad } from '@/lib/log-actividad'
import { useAuth } from '@/context/AuthContext'
import { traducirErrorReserva } from '@/lib/ventanaReserva'

// ─── Tipos ────────────────────────────────────────────────────────────────────
interface Cliente {
  id: string; nombre_completo: string; email: string
  telefono?: string; plan?: string; nombre_plan?: string
  clases_restantes?: number; estatus?: string
  estatus_membresia?: string
}
interface Clase {
  id: string; nombre_clase: string; horario: string
  capacidad_max: number; tipo_clase: string; salon: string
  sucursal_id?: string; total_reservas?: number
  wellhub_slot_id?: string | null
  wellhub_class_id?: string | null
  totalpass_occurrence_uuid?: string | null
  staff?: { nombre: string; primer_apellido: string }
  sucursales?: { id: string; nombre: string; color: string }
}
interface Spot {
  id: string; numero: number; estatus: string; cliente_id?: string
}
interface Sucursal { id: string; nombre: string; color: string }

interface Props { isOpen: boolean; onClose: () => void; onSuccess: () => void }

const HORARIO_FILTERS = ['Cualquiera', 'Mañana', 'Tarde', 'Noche']

// Fin de los 14 días que muestra el selector de fecha
const finVentana = () => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + 14); return d.toISOString() }
// Quita lo que rompe el filtro de búsqueda (comas, paréntesis, comodines)
const limpiarBusqueda = (t: string) => t.replace(/[,()%*\\]/g, ' ').trim()

function getHorarioLabel(hora: number) {
  if (hora >= 6  && hora < 12) return 'Mañana'
  if (hora >= 12 && hora < 18) return 'Tarde'
  if (hora >= 18)               return 'Noche'
  return 'Mañana'
}

// ─── Barra de progreso ────────────────────────────────────────────────────────
function ProgressBar({ step }: { step: 1 | 2 | 3 }) {
  return (
    <div className="flex gap-1 px-6 py-2">
      {[1, 2, 3].map(s => (
        <div key={s} className={`h-0.5 flex-1 rounded-full transition-all ${s <= step ? 'bg-gray-900' : 'bg-gray-200'}`} />
      ))}
    </div>
  )
}

// ─── Componente principal ─────────────────────────────────────────────────────
export default function ModalCrearReserva({ isOpen, onClose, onSuccess }: Props) {
  const [step,     setStep]     = useState<1|2|3>(1)
  const [loading,  setLoading]  = useState(false)

  // Data
  const [clientes,   setClientes]   = useState<Cliente[]>([])
  const [clases,     setClases]     = useState<Clase[]>([])
  const [sucursales, setSucursales] = useState<Sucursal[]>([])
  // Mapa real del salón (el mismo que usa la app): el lugar se guarda en reservas.spot_id
  const [layout,     setLayout]     = useState<any[]>([])
  const [roomSpots,  setRoomSpots]  = useState<any[]>([])
  const [ocupados,   setOcupados]   = useState<string[]>([])
  const [cargandoMapa, setCargandoMapa] = useState(false)

  // Selecciones
  const [clienteSeleccionado, setClienteSeleccionado] = useState<Cliente | null>(null)
  const [claseSeleccionada,   setClaseSeleccionada]   = useState<Clase | null>(null)
  const [spotSeleccionado,    setSpotSeleccionado]    = useState<any | null>(null)   // fila de room_spots

  // Filtros paso 2
  const [busCliente,     setBusCliente]     = useState('')
  const [sucursalFiltro, setSucursalFiltro] = useState('Todas')
  const [fechaActiva,    setFechaActiva]    = useState(new Date())
  const [horarioFiltro,  setHorarioFiltro]  = useState('Cualquiera')
  const [yaReservado, setYaReservado] = useState(false)
  
  const [modalLlena, setModalLlena] = useState(false)
  const { staff } = useAuth()

  // Al abrir — solo clases y sucursales
  useEffect(() => {
    if (!isOpen) return
    Promise.all([
      // Solo los 14 días que se pueden elegir (antes: TODAS las clases futuras con todas sus reservas)
      supabase.from('clases')
        .select('id, nombre_clase, horario, capacidad_max, tipo_clase, salon, sucursal_id, room_id, duracion_minutos, staff(nombre, primer_apellido), reservas(estatus), sucursales(id, nombre, color)')
        .eq('estado', 'Activa').gte('horario', new Date().toISOString()).lt('horario', finVentana()).order('horario'),
      supabase.from('sucursales').select('id, nombre, color').eq('estatus', 'Activa').order('nombre'),
    ]).then(([{ data: cls }, { data: sucs }]) => {
      if (cls) setClases(cls.map((c: any) => ({
        ...c,
        total_reservas: c.reservas?.filter((r: any) => r.estatus !== 'Cancelada').length || 0,
      })))
      if (sucs) setSucursales(sucs)
    })
  }, [isOpen])

  // Buscar clientes con debounce e incluir estatus de membresías
  useEffect(() => {
    const texto = limpiarBusqueda(busCliente)
    if (texto.length < 2) { setClientes([]); return }
    const timer = setTimeout(async () => {
      const { data } = await supabase.from('clientes')
        .select(`
          id, nombre_completo, email, telefono, plan, nombre_plan, clases_restantes, estatus,
          membresias(estatus, fecha_fin)
        `)
        .eq('estatus', 'Activo')
        .or(`nombre_completo.ilike.%${texto}%,email.ilike.%${texto}%`)
        .order('nombre_completo')
        .limit(10)

      if (data) {
        const mapeados = data.map((c: any) => {
          const membActivaPausada = c.membresias?.find((m: any) => m.estatus === 'Pausada' || m.estatus === 'Activa')
          return {
            ...c,
            estatus_membresia: membActivaPausada?.estatus || 'Sin Plan'
          }
        })
        setClientes(mapeados)
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [busCliente])

  // ── Cargar spots cuando se selecciona clase ───────────────────────────────────
  useEffect(() => {
    if (!claseSeleccionada) { setLayout([]); setRoomSpots([]); setOcupados([]); setSpotSeleccionado(null); return }
    const cargarSpots = async () => {
      setCargandoMapa(true)
      const roomId = (claseSeleccionada as any).room_id
      const [{ data: room }, { data: res }] = await Promise.all([
        roomId
          ? supabase.from('rooms').select('layout, room_spots(id, numero, tipo, fila, columna, bloqueado)').eq('id', roomId).single()
          : Promise.resolve({ data: null as any }),
        supabase.from('reservas').select('spot_id, estatus').eq('clase_id', claseSeleccionada.id).not('spot_id', 'is', null),
      ])
      setLayout(Array.isArray(room?.layout) ? room.layout : [])
      setRoomSpots(room?.room_spots || [])
      // Ocupado = cualquier reserva no cancelada (incluye 'Asistió')
      setOcupados((res || []).filter((r: any) => !['Cancelada', 'Cancelado'].includes(r.estatus)).map((r: any) => r.spot_id))
      setSpotSeleccionado(null)
      setCargandoMapa(false)
    }
    cargarSpots()
  }, [claseSeleccionada])

  // ── Ya reservado ─────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!clienteSeleccionado || !claseSeleccionada) { setYaReservado(false); return }
    supabase.from('reservas').select('id')
      .eq('cliente_id', clienteSeleccionado.id).eq('clase_id', claseSeleccionada.id).neq('estatus', 'Cancelada').limit(1)
      .then(({ data }) => setYaReservado((data?.length || 0) > 0))
  }, [clienteSeleccionado, claseSeleccionada])

  // ── Reset ─────────────────────────────────────────────────────────────────────
  const resetForm = () => {
    setStep(1); setBusCliente(''); setClienteSeleccionado(null)
    setClaseSeleccionada(null); setSpotSeleccionado(null); setOcupados([])
    setSucursalFiltro('Todas'); setFechaActiva(new Date())
    setHorarioFiltro('Cualquiera'); setYaReservado(false)
  }

  // ── Submit con candado de Pausa ──────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!clienteSeleccionado || !claseSeleccionada) return

    // 🔒 Validación estricta de Membresía Pausada
    if (clienteSeleccionado.estatus_membresia === 'Pausada') {
      alert('⚠️ No es posible crear reservas: La membresía de este cliente se encuentra PAUSADA. Reanuda su plan desde la ficha del cliente antes de agendar.')
      return
    }

    setLoading(true)

    // Verificar cupo
    const reservasActivas = claseSeleccionada.total_reservas || 0
    const llena = reservasActivas >= claseSeleccionada.capacidad_max

    // El lugar pudo ocuparse mientras el modal estaba abierto (la base no lo valida en reservas del CRM)
    if (spotSeleccionado && !llena) {
      const { data: tomado } = await supabase.from('reservas').select('id')
        .eq('clase_id', claseSeleccionada.id).eq('spot_id', spotSeleccionado.id)
        .not('estatus', 'in', '("Cancelada","Cancelado")').limit(1)
      if (tomado && tomado.length > 0) {
        alert('Ese lugar acaba de ser tomado. Elige otro.')
        setOcupados(o => [...o, spotSeleccionado.id]); setSpotSeleccionado(null); setLoading(false); return
      }
    }

    const { data: reserva, error } = await supabase.from('reservas').insert([{
      cliente_id:   clienteSeleccionado.id,
      clase_id:     claseSeleccionada.id,
      estatus:      'Confirmada',
      lista_espera: llena,
      origen:       'CRM',
      spot_id:      llena ? null : (spotSeleccionado?.id ?? null),   // igual que la app: el lugar va en la reserva
    }]).select().single()

    if (error) { alert('Error: ' + traducirErrorReserva(error.message)); setLoading(false); return }

    // Plataformas, aviso al cliente y bitácora: en segundo plano (antes el modal esperaba a los tres)
    const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL
    fetch(`${BACKEND}/sync/cupos`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ clase_id: claseSeleccionada.id }),
    }).catch(e => console.warn('Error sincronizando cupos:', e))

    if (reserva) {
      fetch(`${BACKEND}/reservas/confirmar-notificacion`, {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reserva_id: reserva.id,
          cliente_id: clienteSeleccionado.id,
          clase_id:   claseSeleccionada.id,
        }),
      }).catch(e => console.warn('Error enviando notificación:', e))
    }

    logActividad({
      tipo:        'reserva_creada_crm',
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} creó una reserva para ${clienteSeleccionado?.nombre_completo} en "${claseSeleccionada?.nombre_clase}"`,
      tabla:       'reservas',
      accion:      'INSERT',
      metadata:    { clase_id: claseSeleccionada?.id, cliente_id: clienteSeleccionado?.id, nombre_clase: claseSeleccionada?.nombre_clase },
      sucursal_id: claseSeleccionada?.sucursal_id,
      staff_id:    staff?.id,
    })?.catch?.(() => {})
    onSuccess(); onClose(); resetForm()
    setLoading(false)
  }

  // ── Filtros paso 2 ────────────────────────────────────────────────────────────
  const diasDisponibles = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() + i); return d
  })

  const clasesFiltradas = clases.filter(c => {
    const f = new Date(c.horario)
    const mismaFecha = f.toDateString() === fechaActiva.toDateString()
    const sucOk = sucursalFiltro === 'Todas' || c.sucursales?.nombre === sucursalFiltro
    const horOk = horarioFiltro === 'Cualquiera' || getHorarioLabel(f.getHours()) === horarioFiltro
    return mismaFecha && sucOk && horOk
  })

  // ── Mapa del salón ────────────────────────────────────────────────────────────
  const CELL = 48, GAP = 6
  const maxCol = layout.length ? Math.max(...layout.map((s: any) => s.columna)) : 0
  const maxFil = layout.length ? Math.max(...layout.map((s: any) => s.fila))    : 0
  const libres = roomSpots.filter(s => !s.bloqueado && !ocupados.includes(s.id)).length

  const DIAS_SHORT = ['dom','lun','mar','mié','jue','vie','sáb']
  const MESES_SHORT = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic']

  const llena = claseSeleccionada ? (claseSeleccionada.total_reservas || 0) >= claseSeleccionada.capacidad_max : false

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl overflow-hidden">

        {/* Header */}
        <div className="flex justify-between items-center px-6 pt-5 pb-1">
          <div>
            <h2 className="text-base font-black text-gray-900">Nueva reserva</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Paso {step} de 3 · {step === 1 ? 'Cliente' : step === 2 ? 'Clase' : 'Spot'}
            </p>
          </div>
          <button onClick={() => { onClose(); resetForm() }} className="text-gray-400 hover:text-gray-700 transition">
            <X size={18}/>
          </button>
        </div>

        <ProgressBar step={step} />

        {/* ── PASO 1: Cliente ── */}
        {step === 1 && (
          <div className="px-6 pb-4">
            <div className="relative mb-3">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input
                autoFocus
                placeholder="Buscar por nombre o email..."
                className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-gray-50"
                value={busCliente}
                onChange={e => { setBusCliente(e.target.value); setClienteSeleccionado(null) }}
              />
            </div>

            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">
              Cliente · {clientes.length} resultados
            </p>

            <div className="space-y-1 max-h-72 overflow-y-auto">
              {clientes.map(c => {
                const selected = clienteSeleccionado?.id === c.id
                const esPausado = c.estatus_membresia === 'Pausada'

                return (
                  <button key={c.id} onClick={() => setClienteSeleccionado(selected ? null : c)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl flex items-center gap-3 transition ${
                      selected ? (esPausado ? 'bg-amber-50 border border-amber-300' : 'bg-green-50 border border-green-200') : 'hover:bg-gray-50 border border-transparent'
                    }`}>
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-sm font-black flex-shrink-0 ${
                      selected ? (esPausado ? 'bg-amber-200 text-amber-900' : 'bg-green-200 text-green-800') : 'bg-gray-200 text-gray-600'
                    }`}>
                      {c.nombre_completo.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-gray-900 truncate">{c.nombre_completo}</p>
                        {esPausado && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                            <Snowflake size={10} /> PAUSADA
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400 truncate">{c.email}</p>
                    </div>
                    {selected && <Check size={16} className={esPausado ? 'text-amber-600' : 'text-green-600'} />}
                  </button>
                )
              })}
            </div>

            {clienteSeleccionado && (
              clienteSeleccionado.estatus_membresia === 'Pausada' ? (
                <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-center gap-3">
                  <Snowflake size={16} className="text-amber-600 flex-shrink-0"/>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-amber-900">{clienteSeleccionado.nombre_completo}</p>
                    <p className="text-xs text-amber-700 font-medium mt-0.5">
                      ⚠️ La membresía de este cliente está PAUSADA. Reanúdala para agendar reservas.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 bg-green-50 border border-green-200 rounded-xl px-4 py-3 flex items-center gap-3">
                  <Check size={14} className="text-green-600 flex-shrink-0"/>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900">{clienteSeleccionado.nombre_completo}</p>
                    {(clienteSeleccionado.nombre_plan || clienteSeleccionado.plan) && (
                      <p className="text-xs text-green-700">
                        {clienteSeleccionado.nombre_plan || clienteSeleccionado.plan}
                        {clienteSeleccionado.clases_restantes != null && ` · ${clienteSeleccionado.clases_restantes} clases restantes`}
                      </p>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        )}

        {/* ── PASO 2: Clase ── */}
        {step === 2 && (
          <div className="px-6 pb-4 space-y-4">
            <p className="text-sm font-bold text-gray-900">{clienteSeleccionado?.nombre_completo}</p>

            {/* Sucursales */}
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Sucursal</p>
              <div className="flex gap-2 flex-wrap">
                {['Todas', ...sucursales.map(s => s.nombre)].map(s => {
                  const suc  = sucursales.find(x => x.nombre === s)
                  const active = sucursalFiltro === s
                  return (
                    <button key={s} onClick={() => setSucursalFiltro(s)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 transition ${
                        active ? 'border-current text-white' : 'border-gray-200 text-gray-600 hover:border-gray-400 bg-white'
                      }`}
                      style={active && suc ? { backgroundColor: suc.color, borderColor: suc.color } :
                             active ? { backgroundColor: '#111827', borderColor: '#111827' } : {}}>
                      {s}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Fecha */}
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Fecha</p>
              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {diasDisponibles.map((d, i) => {
                  const active = d.toDateString() === fechaActiva.toDateString()
                  const hoy    = d.toDateString() === new Date().toDateString()
                  return (
                    <button key={i} onClick={() => setFechaActiva(d)}
                      className={`flex flex-col items-center px-3 py-2 rounded-xl flex-shrink-0 transition border-2 min-w-[52px] ${
                        active ? 'bg-gray-900 border-gray-900 text-white' : 'border-gray-200 text-gray-600 hover:border-gray-400'
                      }`}>
                      <span className="text-[10px] font-medium uppercase">{DIAS_SHORT[d.getDay()]}</span>
                      <span className="text-base font-black leading-tight">{d.getDate()}</span>
                      <span className="text-[10px]">{MESES_SHORT[d.getMonth()]}</span>
                      {hoy && !active && <span className="w-1 h-1 rounded-full bg-indigo-500 mt-0.5"/>}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Horario */}
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">Horario</p>
              <div className="flex gap-2">
                {HORARIO_FILTERS.map(h => (
                  <button key={h} onClick={() => setHorarioFiltro(h)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold border-2 transition ${
                      horarioFiltro === h ? 'bg-gray-900 border-gray-900 text-white' : 'border-gray-200 text-gray-600 hover:border-gray-400'
                    }`}>
                    {h}
                  </button>
                ))}
              </div>
            </div>

            {/* Lista de clases */}
            <div>
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-2">
                {clasesFiltradas.length} clases disponibles
              </p>
              <div className="space-y-1.5 max-h-52 overflow-y-auto">
                {clasesFiltradas.length === 0 ? (
                  <p className="text-sm text-gray-400 italic text-center py-6">No hay clases para este día</p>
                ) : clasesFiltradas.map(c => {
                  const hora      = new Date(c.horario).toLocaleTimeString('es-MX', { hour:'2-digit', minute:'2-digit', hour12: false })
                  const reservas  = c.total_reservas || 0
                  const estaLlena = reservas >= c.capacidad_max
                  const selected  = claseSeleccionada?.id === c.id
                  const tipo      = c.tipo_clase || 'General'
                  const color     = c.sucursales?.color || '#6366f1'
                  
                  return (
                    <button 
                      key={c.id} 
                      disabled={estaLlena}
                      onClick={() => {
                        if (estaLlena) return
                        setClaseSeleccionada(selected ? null : c)
                      }}
                      className={`w-full text-left px-4 py-3 rounded-xl border-2 transition flex items-center gap-3 ${
                        estaLlena 
                          ? 'opacity-50 bg-gray-50 border-red-200 cursor-not-allowed' 
                          : selected 
                          ? 'border-gray-900 bg-gray-50 cursor-pointer' 
                          : 'border-gray-100 hover:border-gray-300 bg-white cursor-pointer'
                      }`}>
                      <span className="text-sm font-black text-gray-900 w-12 flex-shrink-0">{hora}</span>
                      <div className="w-0.5 h-8 rounded-full flex-shrink-0" style={{ backgroundColor: color }}/>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-gray-900">{c.nombre_clase}</p>
                        <p className="text-xs text-gray-400">{tipo} · {c.salon} · {(c as any).duracion_minutos || 60} min</p>
                      </div>
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full flex-shrink-0 ${
                        estaLlena ? 'bg-red-100 text-red-600' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {reservas}/{c.capacidad_max}
                      </span>
                      {selected && <Check size={14} className="text-gray-900 flex-shrink-0"/>}
                    </button>
                  )
                })}
              </div>
            </div>

            {yaReservado && (
              <div className="flex items-center gap-2 bg-red-50 border border-red-200 rounded-xl p-3 text-red-600 text-xs font-bold">
                <AlertCircle size={13}/> Este socio ya tiene una reserva en esta clase
              </div>
            )}
          </div>
        )}

        {/* ── PASO 3: Spot ── */}
        {step === 3 && (
          <div className="px-6 pb-4 space-y-4">
            <div className="flex items-center gap-2 text-xs text-gray-500 flex-wrap">
              <span className="font-bold text-gray-900">{clienteSeleccionado?.nombre_completo}</span>
              <span>·</span>
              <span>{claseSeleccionada?.sucursales?.nombre}</span>
              <span>·</span>
              <span>{claseSeleccionada && new Date(claseSeleccionada.horario).toLocaleDateString('es-MX', { weekday:'short', day:'numeric', month:'short' })}</span>
              <span>·</span>
              <span>{claseSeleccionada && new Date(claseSeleccionada.horario).toLocaleTimeString('es-MX', { hour:'2-digit', minute:'2-digit', hour12: false })}</span>
              <span>·</span>
              <span>{claseSeleccionada?.nombre_clase}</span>
            </div>

            {/* Grid de spots */}
            {cargandoMapa ? (
              <p className="text-xs text-gray-400 py-8 text-center">Cargando mapa del salón...</p>
            ) : layout.length === 0 ? (
              <p className="text-xs text-gray-400 bg-gray-50 rounded-xl p-4 text-center">Este salón no tiene mapa de lugares. Se reservará sin lugar.</p>
            ) : (
              <div className="bg-gray-50 rounded-2xl p-3 overflow-auto max-h-80">
                <div style={{ position: 'relative', width: (maxCol + 1) * (CELL + GAP), height: (maxFil + 1) * (CELL + GAP) }}>
                  {layout.map((celda: any, i: number) => {
                    const left = celda.columna * (CELL + GAP), top = celda.fila * (CELL + GAP)
                    if (celda.tipo === 'Coach')   return <div key={i} style={{ position: 'absolute', left, top, width: CELL, height: CELL }} className="flex items-center justify-center rounded-xl bg-gray-800 text-lg">🎤</div>
                    if (celda.tipo === 'Entrada') return <div key={i} style={{ position: 'absolute', left, top, width: CELL, height: CELL }} className="flex items-center justify-center rounded-xl bg-gray-100 text-lg">🚪</div>
                    const spot = roomSpots.find((rs: any) => rs.fila === celda.fila && rs.columna === celda.columna)
                    if (!spot) return null
                    const tomado = ocupados.includes(spot.id) || spot.bloqueado || llena
                    const sel = spotSeleccionado?.id === spot.id
                    return (
                      <button key={i} disabled={tomado} onClick={() => setSpotSeleccionado(sel ? null : spot)}
                        style={{ position: 'absolute', left, top, width: CELL, height: CELL }}
                        className={`rounded-xl border-2 text-xs font-bold transition flex items-center justify-center ${
                          tomado ? 'bg-red-100 border-red-200 text-red-400 cursor-not-allowed'
                          : sel  ? 'bg-gray-900 border-gray-900 text-white'
                          :        'bg-white border-gray-200 text-gray-600 hover:border-gray-400'}`}>
                        {spot.numero}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {layout.length > 0 && !llena && (
              <p className="text-[11px] text-gray-400">
                {spotSeleccionado ? `Lugar elegido: ${spotSeleccionado.numero}` : libres === 0 ? 'No quedan lugares libres: se reservará sin lugar.' : 'Elige el lugar del cliente (igual que en la app). Si no eliges, queda sin lugar asignado.'}
              </p>
            )}

            {/* Leyenda */}
            <div className="flex items-center gap-4 flex-wrap">
              {[
                { label: `Disponible · ${llena ? 0 : libres}`, cls: 'border-2 border-gray-200 bg-white' },
                { label: `Seleccionado`, cls: 'bg-gray-900' },
                { label: `Ocupado`, cls: 'bg-red-100' },
              ].map(l => (
                <div key={l.label} className="flex items-center gap-1.5">
                  <div className={`w-3.5 h-3.5 rounded-md flex-shrink-0 ${l.cls}`}/>
                  <span className="text-[11px] text-gray-500">{l.label}</span>
                </div>
              ))}
            </div>

            {llena && (
              <div className="flex items-center gap-2 bg-yellow-50 border border-yellow-200 rounded-xl p-3 text-yellow-700 text-xs font-bold">
                <AlertCircle size={13}/> Clase llena — el socio entrará a lista de espera
              </div>
            )}
          </div>
        )}

        {/* Footer */}
        <div className="flex gap-3 px-6 py-4 border-t border-gray-100">
          {step > 1 && (
            <button onClick={() => setStep(s => (s - 1) as 1|2|3)}
              className="px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition">
              Atrás
            </button>
          )}
          <button onClick={() => { onClose(); resetForm() }}
            className="px-4 py-2.5 border border-gray-200 rounded-xl text-sm font-bold text-gray-600 hover:bg-gray-50 transition">
            Cancelar
          </button>
          <div className="flex-1"/>
          {step < 3 ? (
            <button
              onClick={() => {
                if (step === 1 && clienteSeleccionado?.estatus_membresia === 'Pausada') {
                  alert('⚠️ No puedes continuar: La membresía de este cliente se encuentra PAUSADA.')
                  return
                }
                setStep(s => (s + 1) as 1|2|3)
              }}
              disabled={
                (step === 1 && (!clienteSeleccionado || clienteSeleccionado.estatus_membresia === 'Pausada')) ||
                (step === 2 && (!claseSeleccionada || yaReservado || (claseSeleccionada.total_reservas || 0) >= claseSeleccionada.capacidad_max))
              }
              className="px-6 py-2.5 bg-gray-900 hover:bg-gray-800 text-white font-bold rounded-xl text-sm disabled:opacity-40 transition cursor-pointer">
              Continuar
            </button>
          ) : (
            <button onClick={handleSubmit} disabled={loading || clienteSeleccionado?.estatus_membresia === 'Pausada'}
              className="flex items-center gap-2 px-6 py-2.5 bg-gray-900 hover:bg-gray-800 text-white font-bold rounded-xl text-sm disabled:opacity-40 transition cursor-pointer">
              <Check size={15}/>
              {loading ? 'Procesando...' : llena ? 'Agregar a lista de espera' : 'Crear reserva'}
            </button>
          )}
        </div>

      </div>

      {/* Modal suplementario de sobrecupo */}
      {modalLlena && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden">
            <div className="bg-gray-900 px-6 py-8 flex flex-col items-center text-center">
              <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center mb-4">
                <span className="text-3xl">🚫</span>
              </div>
              <h3 className="text-xl font-black text-white mb-2">Clase llena</h3>
              <p className="text-gray-400 text-sm">No hay cupos disponibles para esta clase.</p>
            </div>
            <div className="px-6 py-5 space-y-3">
              <div className="bg-gray-50 rounded-xl px-4 py-3 text-sm text-gray-600">
                <p className="font-bold text-gray-900">{claseSeleccionada?.nombre_clase}</p>
                <p className="text-xs text-gray-400 mt-0.5">
                  {claseSeleccionada?.total_reservas}/{claseSeleccionada?.capacidad_max} reservas · Clase llena
                </p>
              </div>
              <p className="text-xs text-gray-400 text-center">
                Puedes agregar al cliente a lista de espera o elegir otra clase.
              </p>
              <button onClick={() => setModalLlena(false)}
                className="w-full py-3 bg-gray-900 text-white rounded-xl font-bold text-sm hover:bg-gray-800 transition">
                Elegir otra clase
              </button>
              <button onClick={async () => {
                if (clienteSeleccionado?.estatus_membresia === 'Pausada') {
                  alert('⚠️ No se puede agregar a lista de espera: La membresía está PAUSADA.')
                  setModalLlena(false)
                  return
                }
                setModalLlena(false)
                setLoading(true)
                await supabase.from('reservas').insert([{
                  cliente_id:   clienteSeleccionado!.id,
                  clase_id:     claseSeleccionada!.id,
                  estatus:      'Pendiente',
                  lista_espera: true,
                  origen:       'CRM',
                }])
                onSuccess(); onClose(); resetForm()
                setLoading(false)
              }}
                className="w-full py-3 border border-gray-200 text-gray-600 rounded-xl font-bold text-sm hover:bg-gray-50 transition">
                Agregar a lista de espera
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}