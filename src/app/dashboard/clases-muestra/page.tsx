'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import { supabase }            from '@/lib/supabase'
import { useSucursal }         from '@/context/SucursalContext'
import { Plus, Search, User, Calendar, MapPin, Mail, RefreshCw, Star } from 'lucide-react'
import DrawerClaseMuestra, { ReservaAEditar } from '@/components/clases-muestra/DrawerClaseMuestra'
import DrawerConvertirProspecto from '@/components/clases-muestra/DrawerConvertirProspecto'

// Se cargan los más recientes primero, de POR_TANDA en POR_TANDA ("Mostrar más").
// La búsqueda se hace en la base, así encuentra también a los más viejos.
const POR_TANDA = 150

export default function ClasesMuestraPage() {
  const { sucursalId, cargando: cargandoSuc } = useSucursal()
  const [prospectos, setProspectos]               = useState<any[]>([])
  const [loading, setLoading]                     = useState(true)
  const [busqueda, setBusqueda]                   = useState('')
  const [buscar, setBuscar]                       = useState('')      // la búsqueda ya "asentada" (300 ms)
  const [limite, setLimite]                       = useState(POR_TANDA)
  const [hayMas, setHayMas]                       = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [drawerConvertir, setDrawerConvertir] = useState(false)
  const [prospectoAConvertir, setProspectoAConvertir] = useState<any | null>(null)
  const [reservaAEditar, setReservaAEditar]       = useState<ReservaAEditar | null>(null)
  const ultimo = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => { setBuscar(busqueda.trim()); setLimite(POR_TANDA) }, 300)
    return () => clearTimeout(t)
  }, [busqueda])

  const fetchProspectos = useCallback(async () => {
    if (cargandoSuc) return
    const id = ++ultimo.current
    let q = supabase
      .from('clientes')
      .select(`
        *, registrado_por_staff:registrado_por(id, nombre, primer_apellido, email, tipo),
        reservas!inner(
          id, estatus, es_clase_muestra, clase_id,
          clases(id, nombre_clase, horario, sucursales(nombre))
        )
      `)
      .eq('origen', 'Clase Muestra')
      .eq('reservas.es_clase_muestra', true)
      .order('created_at', { ascending: false })
      .limit(limite + 1)                                  // uno extra para saber si hay más

    if (sucursalId) q = q.eq('sucursal_id', sucursalId)
    const texto = buscar.replace(/[,()%*\\]/g, ' ').trim()
    if (texto.length >= 2) q = q.or(`nombre_completo.ilike.%${texto}%,email.ilike.%${texto}%`)

    const { data } = await q
    if (id !== ultimo.current) return
    const filas = data || []
    setHayMas(filas.length > limite)
    setProspectos(filas.slice(0, limite))
    setLoading(false)
  }, [sucursalId, cargandoSuc, buscar, limite])

  useEffect(() => { fetchProspectos() }, [fetchProspectos])

  const handleAbrirReagendar = (p: any, reserva: any) => {
    setReservaAEditar({
      id: reserva?.id,
      clase_id_anterior: reserva?.clase_id,
      prospecto: {
        nombre: p.nombre_completo,
        email: p.email,
        telefono: p.telefono,
        clienteId: p.id,
      },
    })
    setDrawerOpen(true)
  }

  const handleNuevoRegistro = () => {
    setReservaAEditar(null)
    setDrawerOpen(true)
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Clases Muestra</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            Registra prospectos para una clase de muestra gratuita
          </p>
        </div>
        <button onClick={handleNuevoRegistro}
          className="flex items-center gap-2 px-4 py-2.5 bg-gray-900 text-white rounded-xl text-sm font-bold hover:bg-gray-700 transition">
          <Plus size={15}/> Nueva clase muestra
        </button>
      </div>

      {/* Buscador */}
      <div className="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-4 py-2.5 w-72">
        <Search size={14} className="text-gray-400"/>
        <input placeholder="Buscar prospecto..."
          value={busqueda} onChange={e => setBusqueda(e.target.value)}
          className="bg-transparent text-sm text-gray-600 outline-none w-full placeholder:text-gray-400" />
      </div>

      {/* Lista */}
      {loading ? (
        <div className="text-center py-20 text-gray-400 text-sm">Cargando...</div>
      ) : prospectos.length === 0 ? (
        <div className="text-center py-20">
          <div className="w-16 h-16 bg-gray-100 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <User size={28} className="text-gray-300"/>
          </div>
          <p className="text-gray-400 text-sm">{buscar ? 'Nadie coincide con la búsqueda' : 'Sin prospectos registrados'}</p>
          {!buscar && <p className="text-gray-300 text-xs mt-1">Registra la primera clase muestra</p>}
        </div>
      ) : (
        <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100">
                <th className="text-left px-5 py-3 text-xs font-black text-gray-400 uppercase tracking-widest">Prospecto</th>
                <th className="text-left px-5 py-3 text-xs font-black text-gray-400 uppercase tracking-widest">Clase</th>
                <th className="text-left px-5 py-3 text-xs font-black text-gray-400 uppercase tracking-widest">Sucursal</th>
                <th className="text-left px-5 py-3 text-xs font-black text-gray-400 uppercase tracking-widest">Estatus</th>
                <th className="text-center px-5 py-3 text-xs font-black text-gray-400 uppercase tracking-widest">Acciones</th>
                <th className="text-center px-5 py-3 text-xs font-black text-gray-400 uppercase tracking-widest">Registrado por</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {prospectos.map(p => {
                const reserva = p.reservas?.[0]
                const clase   = reserva?.clases
                return (
                  <tr key={p.id} className="hover:bg-gray-50 transition">
                    <td className="px-5 py-4">
                      <p className="text-sm font-bold text-gray-900">{p.nombre_completo}</p>
                      <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                        <Mail size={11}/> {p.email}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      {clase ? (
                        <>
                          <p className="text-sm font-bold text-gray-900">{clase.nombre_clase}</p>
                          <p className="text-xs text-gray-400 flex items-center gap-1 mt-0.5">
                            <Calendar size={11}/>
                            {new Date(clase.horario).toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City', day: 'numeric', month: 'short' })}
                            {' · '}
                            {new Date(clase.horario).toLocaleTimeString('es-MX', { timeZone: 'America/Mexico_City', hour: '2-digit', minute: '2-digit', hour12: true })}
                          </p>
                        </>
                      ) : <span className="text-xs text-gray-300">—</span>}
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-sm text-gray-600 flex items-center gap-1">
                        <MapPin size={12}/> {clase?.sucursales?.nombre || '—'}
                      </p>
                    </td>
                    <td className="px-5 py-4">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                        reserva?.estatus === 'Confirmada'
                          ? 'bg-emerald-50 text-emerald-600'
                          : reserva?.estatus === 'No Show'
                          ? 'bg-red-50 text-red-500'
                          : 'bg-gray-100 text-gray-500'
                      }`}>
                        {reserva?.estatus || 'Pendiente'}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      {p.registrado_por_staff ? (
                        <div>
                          <p className="text-sm font-bold text-gray-900">
                            {p.registrado_por_staff.nombre} {p.registrado_por_staff.primer_apellido}
                          </p>
                          <p className="text-xs text-gray-400">{p.registrado_por_staff.email}</p>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-500 mt-1 inline-block">
                            {p.registrado_por_staff.tipo}
                          </span>
                        </div>
                      ) : <span className="text-xs text-gray-300">—</span>}
                    </td>
                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => handleAbrirReagendar(p, reserva)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-bold text-gray-700 hover:bg-gray-100 transition"
                      >
                        <RefreshCw size={12} />
                        Reagendar
                      </button>
                      <button
                        onClick={() => { setProspectoAConvertir(p); setDrawerConvertir(true) }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 ml-4 rounded-lg bg-amber-50 border border-amber-200 text-xs font-bold text-amber-700 hover:bg-amber-100 transition">
                        <Star size={12} fill="currentColor"/> Convertir a Navy
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          {hayMas && (
            <div className="border-t border-gray-100 p-3 text-center">
              <button onClick={() => setLimite(l => l + POR_TANDA)}
                className="rounded-xl border border-gray-200 px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50">
                Mostrar más
              </button>
            </div>
          )}
        </div>
      )}

      <DrawerClaseMuestra
        isOpen={drawerOpen}
        onClose={() => { setDrawerOpen(false); setReservaAEditar(null); }}
        onSuccess={() => { setDrawerOpen(false); setReservaAEditar(null); fetchProspectos(); }}
        reservaAEditar={reservaAEditar}
      />
      <DrawerConvertirProspecto
        isOpen={drawerConvertir}
        prospecto={prospectoAConvertir}
        onClose={() => { setDrawerConvertir(false); setProspectoAConvertir(null) }}
        onSuccess={() => { setDrawerConvertir(false); setProspectoAConvertir(null); fetchProspectos() }}
      />
    </div>
  )
}
