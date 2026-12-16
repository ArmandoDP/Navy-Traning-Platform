'use client'
// src/components/clientes/drawer/DrawerCliente.tsx
// Perfil del cliente. 4 pestañas: Membresía, Reservas, Pagos y Notas y actividad.
// La cuenta de la app se abre con el botón "Cuenta de la app" del encabezado.
import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { RefreshCw, AlertTriangle, ArrowLeft } from 'lucide-react'
import DrawerClienteHeader from './DrawerClienteHeader'
import TabMembresia        from './tabs/TabMembresia'
import TabReservas         from './tabs/TabReservas'
import TabPagos            from './tabs/TabPagos'
import TabNotas            from './tabs/TabNotas'
import TabActividad        from './tabs/TabActividad'
import TabAccesoCliente    from './tabs/TabAccesoCliente'

type Tab = 'membresia' | 'reservas' | 'pagos' | 'notas' | 'acceso'

// Si la carga del cliente tarda más que esto, se avisa en vez de dejar "Cargando..." para siempre
const ESPERA_MS = 20000
function conTiempo<T>(p: Promise<T>): Promise<T> {
  let t: ReturnType<typeof setTimeout>
  const limite = new Promise<never>((_, rechazar) => {
    t = setTimeout(() => rechazar(new Error('La carga tardó demasiado.')), ESPERA_MS)
  })
  return Promise.race([p, limite]).finally(() => clearTimeout(t))
}

const SEL_RESERVAS = '*, clases(nombre_clase, horario, tipo_clase, staff(nombre, primer_apellido), sucursales(nombre))'

interface Props {
  clienteId: string | null
  isOpen:    boolean
  onClose:   () => void
  onEditar:  (cliente: any) => void
}

export default function DrawerCliente({ clienteId, isOpen, onClose, onEditar }: Props) {
  const [tab,           setTab]           = useState<Tab>('membresia')
  const [cliente,       setCliente]       = useState<any>(null)
  const [reservas,      setReservas]      = useState<any[]>([])
  const [pagos,         setPagos]         = useState<any[]>([])
  const [notas,         setNotas]         = useState<any[]>([])
  const [comunicaciones,setComunicaciones]= useState<any[]>([])
  const [asistencias,   setAsistencias]   = useState<any[]>([])
  const [loading,       setLoading]       = useState(true)
  const [errorCarga,    setErrorCarga]    = useState<string | null>(null)

  const pedido = useRef(0)

  // silencioso = recarga sin el "Cargando..." (después de una acción dentro del drawer)
  const fetchData = async (silencioso?: unknown) => {
    if (!clienteId) return
    const id = ++pedido.current
    if (silencioso !== true) { setLoading(true); setErrorCarga(null) }

    let resp: any[]
    try {
      resp = await conTiempo(Promise.all([
        supabase.from('clientes').select('*, sucursales(nombre, color), paquetes(nombre, numero_clases, precio)')
          .eq('id', clienteId).single(),
        supabase.from('reservas').select(SEL_RESERVAS)
          .eq('cliente_id', clienteId).order('created_at', { ascending: false }),
        supabase.from('pagos').select('*, sucursales(nombre)')
          .eq('cliente_id', clienteId).order('fecha_pago', { ascending: false }),
        supabase.from('notas_cliente').select('*')
          .eq('cliente_id', clienteId).order('created_at', { ascending: false }),
        supabase.from('comunicaciones').select('*')
          .eq('cliente_id', clienteId).order('created_at', { ascending: false }),
        // Check-ins registrados (por QR o desde la clase): para saber si asistió
        supabase.from('asistencias').select('clase_id, fecha_checkin').eq('cliente_id', clienteId),
      ]))
    } catch (e: any) {
      console.error('Error al cargar el cliente:', e)
      if (id !== pedido.current) return
      if (silencioso !== true) { setErrorCarga(e?.message || 'No se pudo cargar el cliente.'); setLoading(false) }
      return
    }
    const [{ data: cli, error: errCli }, { data: res }, { data: pgs }, { data: nts }, { data: coms }, { data: asis }] = resp
    if (id !== pedido.current) return            // ya se abrió otro cliente

    // PGRST116 = no hay ese cliente (se muestra "Cliente no encontrado"); cualquier otro error sí se avisa
    if (!cli && errCli && errCli.code !== 'PGRST116' && silencioso !== true) {
      console.error('Error al cargar el cliente:', errCli)
      setErrorCarga(errCli.message || 'No se pudo cargar el cliente.')
      setLoading(false)
      return
    }
    if (cli) setCliente(cli)
    setReservas(res || [])
    setPagos(pgs || [])
    setNotas(nts || [])
    setComunicaciones(coms || [])
    setAsistencias(asis || [])
    setLoading(false)
  }

  // Solo reservas y check-ins (lo que cambia desde fuera): al entrar a esas pestañas
  const refrescarReservas = async () => {
    if (!clienteId) return
    const id = pedido.current
    const [{ data: res }, { data: asis }] = await Promise.all([
      supabase.from('reservas').select(SEL_RESERVAS).eq('cliente_id', clienteId).order('created_at', { ascending: false }),
      supabase.from('asistencias').select('clase_id, fecha_checkin').eq('cliente_id', clienteId),
    ])
    if (id !== pedido.current) return
    if (res)  setReservas(res)
    if (asis) setAsistencias(asis)
  }
  const recargarSilencioso = () => fetchData(true)

  useEffect(() => {
    if (isOpen && clienteId) { fetchData(); setTab('membresia') }
  }, [isOpen, clienteId]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (isOpen && clienteId && (tab === 'reservas' || tab === 'notas')) refrescarReservas()
  }, [tab]) // eslint-disable-line react-hooks/exhaustive-deps

  const noShows = reservas.filter(r => r.estatus === 'No Show' || (['Cancelada', 'Cancelado'].includes(r.estatus) && r.clase_consumida === true)).length

  const TABS: { key: Tab; label: string }[] = [
    { key: 'membresia', label: 'Membresía' },
    { key: 'reservas',  label: `Reservas · ${reservas.length}` },
    { key: 'pagos',     label: 'Pagos' },
    { key: 'notas',     label: `Notas y actividad${notas.length ? ` · ${notas.length}` : ''}` },
  ]

  return (
    <>
      {/* Fondo */}
      <div onClick={onClose}
        className={`fixed inset-0 z-40 bg-gray-900/35 backdrop-blur-[2px] transition-opacity duration-300 ${
          isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'}`} />

      {/* Drawer flotante */}
      <aside className={`fixed bottom-3 right-3 top-3 z-50 flex w-[min(680px,calc(100vw-24px))] flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl transition duration-300 ease-out ${
        isOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-[110%] opacity-0'}`}>

        {errorCarga ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
            <AlertTriangle size={28} className="text-amber-500" />
            <p className="text-sm font-bold text-gray-700">No se pudo cargar este cliente</p>
            <p className="max-w-sm break-words text-xs text-gray-400">{errorCarga}</p>
            <div className="mt-1 flex gap-2">
              <button onClick={() => fetchData()}
                className="flex items-center gap-2 rounded-xl bg-[#171B24] px-4 py-2 text-sm font-bold text-white hover:opacity-90">
                <RefreshCw size={14} /> Reintentar
              </button>
              <button onClick={onClose} className="rounded-xl border border-gray-200 px-4 py-2 text-sm font-bold text-gray-600 hover:bg-gray-50">Cerrar</button>
            </div>
          </div>
        ) : loading ? (
          <div className="flex flex-1 items-center justify-center gap-2 text-sm text-gray-400">
            <RefreshCw size={16} className="animate-spin" /> Cargando cliente…
          </div>
        ) : !cliente ? (
          <div className="flex flex-1 items-center justify-center text-sm text-gray-400">Cliente no encontrado</div>
        ) : (
          <>
            <DrawerClienteHeader
              cliente={cliente}
              reservas={reservas}
              pagos={pagos}
              noShows={noShows}
              asistencias={asistencias}
              onEditar={() => onEditar(cliente)}
              onClose={onClose}
              onCuentaApp={() => setTab(tab === 'acceso' ? 'membresia' : 'acceso')}
              cuentaAbierta={tab === 'acceso'}
            />

            {tab === 'acceso' ? (
              <nav className="flex shrink-0 items-center gap-2 border-b border-gray-100 px-4 py-2.5">
                <button onClick={() => setTab('membresia')}
                  className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[13px] font-bold text-gray-500 hover:bg-gray-100">
                  <ArrowLeft size={14} /> Regresar al perfil
                </button>
                <span className="text-[13px] font-black text-gray-900">Cuenta de la app</span>
              </nav>
            ) : (
              <nav className="flex shrink-0 gap-1 overflow-x-auto border-b border-gray-100 px-4 py-2.5">
                {TABS.map(t => (
                  <button key={t.key} onClick={() => setTab(t.key)}
                    className={`shrink-0 rounded-xl px-3 py-1.5 text-[13px] font-bold transition ${
                      tab === t.key ? 'bg-[#171B24] text-white' : 'text-gray-500 hover:bg-gray-100'}`}>
                    {t.label}
                  </button>
                ))}
              </nav>
            )}

            <div className="flex-1 overflow-y-auto p-5">
              {tab === 'membresia' && <TabMembresia cliente={cliente} reservas={reservas} onRefresh={recargarSilencioso} />}
              {tab === 'reservas'  && <TabReservas  reservas={reservas} asistencias={asistencias} />}
              {tab === 'pagos'     && <TabPagos     pagos={pagos} />}
              {tab === 'notas'     && (
                <div className="space-y-6">
                  <TabNotas clienteId={clienteId!} notas={notas} onRefresh={recargarSilencioso} />
                  <TabActividad reservas={reservas} pagos={pagos} comunicaciones={comunicaciones} asistencias={asistencias} />
                </div>
              )}
              {tab === 'acceso'    && <TabAccesoCliente cliente={cliente} onRefresh={recargarSilencioso} />}
            </div>
          </>
        )}
      </aside>
    </>
  )
}