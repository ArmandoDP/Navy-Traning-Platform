'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useSucursal } from '@/context/SucursalContext'
import { Upload, Plus, RefreshCw, Link2 } from 'lucide-react'
import ModalLinkPago from '@/components/pagos/ModalLinkPago'
import ClientesMetricas from '@/components/clientes/ClientesMetricas'
import ClientesTabla, { POR_PAGINA, FILTROS_VACIOS, type Filtros, type Tab, type Orden } from '@/components/clientes/ClientesTabla'
import DrawerNuevoCliente from '@/components/clientes/DrawerNuevoCliente'
import DrawerEditarCliente from '@/components/clientes/DrawerEditarCliente'
import DrawerCliente from '@/components/clientes/drawer/DrawerCliente'
import ModalConfirmarEliminar from '@/components/clientes/ModalConfirmarEliminar'

// Formateador estricto para evitar desfases por zona horaria UTC
const formatearFechaLocal = (fRaw: any): string => {
  if (!fRaw) return 'Sin fecha'
  const str = String(fRaw).trim()
  if (str.length >= 10 && str.includes('-')) {
    const [year, month, day] = str.slice(0, 10).split('-')
    if (year && month && day) return `${day}/${month}/${year}`
  }
  const d = new Date(fRaw)
  if (isNaN(d.getTime())) return 'Sin fecha'
  return d.toLocaleDateString('es-MX', { timeZone: 'America/Mexico_City' })
}

export default function ClientesPage() {
  const { sucursalId, sucursalActiva } = useSucursal()

  // Clientes: la base regresa solo los 15 de la página (función clientes_pagina), ya filtrados y ordenados.
  // Antes se bajaban TODOS los clientes de la sucursal (840 en Condesa) para mostrar 15.
  const [clientes, setClientes] = useState<any[]>([])
  const [total, setTotal] = useState(0)
  const [pctTarjeta, setPctTarjeta] = useState(0)
  const [metricas, setMetricas] = useState({ activos: 0, expirados: 0, pagos_fallidos: 0, perdidos: 0 })
  const [loading, setLoading] = useState(true)          // solo la primera vez (pantalla completa)
  const [actualizando, setActualizando] = useState(false)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)

  const [tab, setTab] = useState<Tab>('todo')
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VACIOS)
  const [orden, setOrden] = useState<Orden>({ col: '', dir: 'asc' })
  const [pagina, setPagina] = useState(1)

  const [nuevoOpen, setNuevoOpen] = useState(false)
  const [drawerClienteId, setDrawerClienteId] = useState<string | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [editarCliente, setEditarCliente] = useState<any | null>(null)
  const [editarOpen, setEditarOpen] = useState(false)
  const [exportando, setExportando] = useState(false)
  const [linkPagoOpen, setLinkPagoOpen] = useState(false)

  // Estados para el control del modal de eliminación definitiva
  const [modalEliminarOpen, setModalEliminarOpen] = useState(false)
  const [idsAEliminar, setIdsAEliminar] = useState<string[]>([])
  const [eliminando, setEliminando] = useState(false)

  // Lo que se teclea (nombre, sucursal, plan) se busca 300 ms después de dejar de escribir
  const [texto, setTexto] = useState({ nombre: '', sucursal: '', plan: '' })
  useEffect(() => {
    const t = setTimeout(() => setTexto(prev =>
      prev.nombre === filtros.nombre && prev.sucursal === filtros.sucursal && prev.plan === filtros.plan
        ? prev : { nombre: filtros.nombre, sucursal: filtros.sucursal, plan: filtros.plan }), 300)
    return () => clearTimeout(t)
  }, [filtros.nombre, filtros.sucursal, filtros.plan])

  const sucFiltro = sucursalId && !['global', 'null', 'undefined'].includes(String(sucursalId).trim().toLowerCase()) ? sucursalId : null

  const argumentos = useCallback((offset: number, limit: number | null) => ({
    p_suc: sucFiltro,
    p_q: texto.nombre,
    p_tab: tab,
    p_canal: filtros.canal,
    p_estado: filtros.estado,
    p_sucursal: texto.sucursal,
    p_plan: texto.plan,
    p_desde: filtros.fechaInicio,
    p_hasta: filtros.fechaFin,
    p_orden: orden.col,
    p_dir: orden.dir,
    p_offset: offset,
    p_limit: limit,
  }), [sucFiltro, texto, tab, filtros.canal, filtros.estado, filtros.fechaInicio, filtros.fechaFin, orden])

  // Solo vale la última respuesta (si cambias rápido de página o filtro, las viejas se ignoran)
  const ultima = useRef(0)
  const fetchClientes = useCallback(async () => {
    const id = ++ultima.current
    setActualizando(true)
    const { data, error } = await supabase.rpc('clientes_pagina', argumentos((pagina - 1) * POR_PAGINA, POR_PAGINA))
    if (id !== ultima.current) return
    if (error) {
      console.error('Error al cargar clientes:', error)
      setErrorCarga(error.message)
    } else {
      const r: any = data || {}
      setClientes(r.filas || [])
      setTotal(r.total || 0)
      setPctTarjeta(r.pct_tarjeta || 0)
      if (r.metricas) setMetricas(r.metricas)
      setErrorCarga(null)
      // Si la página quedó vacía (p. ej. después de borrar), regresar a la última que sí tiene
      const paginas = Math.max(1, Math.ceil((r.total || 0) / POR_PAGINA))
      if (pagina > paginas) setPagina(paginas)
    }
    setActualizando(false)
    setLoading(false)
  }, [argumentos, pagina])

  useEffect(() => { fetchClientes() }, [fetchClientes])

  // Al cambiar de sucursal: regresar a la página 1
  useEffect(() => { setPagina(1) }, [sucFiltro])

  const onFiltro = (k: string, v: string) => { setFiltros(p => ({ ...p, [k]: v })); setPagina(1) }
  const onLimpiar = () => { setFiltros(FILTROS_VACIOS); setPagina(1) }
  const onTab = (t: Tab) => { setTab(t); setPagina(1) }
  const onOrden = (col: string) => { setOrden(o => ({ col, dir: o.col === col && o.dir === 'asc' ? 'desc' : 'asc' })); setPagina(1) }

  // Para exportar (solo tablas que no son clientes)
  const fetchAllTableComplete = async (tableName: string) => {
    let allData: any[] = []
    let page = 0
    const pageSize = 1000
    while (true) {
      const { data, error } = await supabase.from(tableName).select('*').range(page * pageSize, (page + 1) * pageSize - 1)
      if (error) { console.warn(`Error al consultar ${tableName}:`, error); break }
      if (!data || data.length === 0) break
      allData = allData.concat(data)
      if (data.length < pageSize) break
      page++
    }
    return allData
  }

  const extraerTextoMetodo = (valor: any): string | null => {
    if (!valor) return null
    if (typeof valor === 'string' && valor.trim() !== '') return valor.trim()
    if (typeof valor === 'object') {
      const val = valor.nombre || valor.metodo || valor.tipo || valor.label || valor.brand
      if (val && typeof val === 'string' && val.trim() !== '') return val.trim()
    }
    return null
  }

  const handleExportar = async () => {
    try {
      setExportando(true)

      // Todos los que cumplen los filtros (no solo la página), ya armados por la base
      const { data: exp, error: errExp } = await supabase.rpc('clientes_pagina', argumentos(0, null))
      if (errExp) throw errExp
      const listaAExportar: any[] = (exp as any)?.filas || []

      if (!listaAExportar || listaAExportar.length === 0) {
        setExportando(false)
        return
      }

      const [
        reservasAll,
        pagosAll,
        clasesAll,
        salasAll,
        sucursalesAll
      ] = await Promise.all([
        fetchAllTableComplete('reservas'),
        fetchAllTableComplete('pagos'),
        fetchAllTableComplete('clases'),
        fetchAllTableComplete('salas'),
        fetchAllTableComplete('sucursales')
      ])

      const mapaClases: Record<string, any> = {}
      const mapaSalas: Record<string, string> = {}
      const mapaSucursales: Record<string, string> = {}

      clasesAll.forEach((cl: any) => { if (cl?.id) mapaClases[cl.id] = cl })
      salasAll.forEach((sl: any) => { if (sl?.id) mapaSalas[sl.id] = sl.nombre || sl.name })
      sucursalesAll.forEach((sc: any) => { if (sc?.id) mapaSucursales[sc.id] = sc.nombre || sc.name })

      const ahora = new Date()

      const esSeccionPorVencer = listaAExportar.every(c => {
        const membresiasList = Array.isArray(c.membresias) ? c.membresias : (c.membresias ? [c.membresias] : [])
        const miMembresiaActiva = membresiasList.find((m: any) => String(m.estatus).toLowerCase() === 'activa')
        const fVenc = miMembresiaActiva?.fecha_fin ? new Date(miMembresiaActiva.fecha_fin) : null
        if (!fVenc) return false
        const dias = Math.ceil((fVenc.getTime() - ahora.getTime()) / (1000 * 3600 * 24))
        return dias >= 0 && dias <= 7
      }) || listaAExportar.length < 50

      const headers = [
        'Nombre Completo',
        'Email',
        'Teléfono',
        'Estatus',
        'Estudio / Sucursal',
        'Canal / Plataforma Registro',
        'Plan Actual',
        ...(esSeccionPorVencer ? ['Días / Estatus Vencimiento'] : []),
        'Fecha Alta',
        'Antigüedad',
        'Nivel Experiencia',
        'Fecha Vencimiento Plan Actual',
        'Método de Pago',
        'Clases Tomadas (Visitas)',
        'No Shows',
        '% Asistencia',
        'Reservas Próximas',
        'Última Clase Tomada',
        '¿Reservó Clase Muestra?',
        '¿Asistió Clase Muestra?',
        'Valor de Cliente (LTV MXN)'
      ]

      const rows = listaAExportar.map(c => {
        const membresiasList = Array.isArray(c.membresias) ? c.membresias : (c.membresias ? [c.membresias] : [])
        const miMembresiaActiva = membresiasList.find((m: any) => String(m.estatus).toLowerCase() === 'activa')

        const fechaVencimiento = miMembresiaActiva?.fecha_fin || null
        const fechaVencimientoTexto = fechaVencimiento ? formatearFechaLocal(fechaVencimiento) : 'Sin plan activo'

        let estatusVencimientoTexto = '—'
        if (fechaVencimiento) {
          const fVencObj = new Date(fechaVencimiento)
          const dias = Math.ceil((fVencObj.getTime() - ahora.getTime()) / (1000 * 3600 * 24))
          if (dias < 0) estatusVencimientoTexto = '⛔ Expirado'
          else if (dias === 0) estatusVencimientoTexto = '⚠️ Vence hoy'
          else estatusVencimientoTexto = `⚠️ Vence en ${dias}d`
        }

        const paqueteObj = miMembresiaActiva?.paquetes ? (Array.isArray(miMembresiaActiva.paquetes) ? miMembresiaActiva.paquetes[0] : miMembresiaActiva.paquetes) : null
        const nombrePlan = miMembresiaActiva ? (c.plan || c.paquete || paqueteObj?.nombre || miMembresiaActiva?.notas || 'Plan Activo') : 'Sin plan activo'
        
        let canalOrigen = c.origen || c.canal || miMembresiaActiva?.origen || 'Prospecto'
        const planLower = String(nombrePlan).toLowerCase()
        const origenLower = String(canalOrigen).toLowerCase()

        if (planLower.includes('wellhub') || origenLower.includes('wellhub')) canalOrigen = 'Wellhub'
        else if (planLower.includes('totalpass') || origenLower.includes('totalpass')) canalOrigen = 'TotalPass'
        else if (planLower.includes('fitpass') || origenLower.includes('fitpass')) canalOrigen = 'Fitpass'
        else if (c.estatus === 'Prospecto' || (!c.plan && !miMembresiaActiva)) canalOrigen = 'Prospecto'
        else if (!canalOrigen || canalOrigen === 'Prospecto') canalOrigen = 'Navy'

        const fechaAltaStr = (c.created_at || c.fecha_alta_original) 
          ? formatearFechaLocal(c.fecha_alta_original || c.created_at)
          : 'Sin fecha'
          
        let antiguedadStr = 'Hoy'
        const fAltaRaw = c.fecha_alta_original || c.created_at
        if (fAltaRaw) {
          const dias = Math.floor((ahora.getTime() - new Date(fAltaRaw).getTime()) / (1000 * 3600 * 24))
          antiguedadStr = dias <= 0 ? 'Hoy' : `${dias} días`
        }

        const misPagos = pagosAll.filter((p: any) => p.cliente_id === c.id || p.usuario_id === c.id)
        let metodoEncontrado = c.forma_pago || c.metodo_pago

        if (!metodoEncontrado && misPagos.length > 0) {
          for (const p of misPagos) {
            metodoEncontrado = extraerTextoMetodo(p.forma_pago || p.metodo_pago || p.metodo || p.payment_method)
            if (metodoEncontrado) break
          }
        }

        let metodoFinal = 'Sin registro'
        if (['Wellhub', 'TotalPass', 'Fitpass'].includes(canalOrigen)) {
          metodoFinal = canalOrigen
        } else {
          metodoFinal = metodoEncontrado || 'Sin registro'
        }

        const misReservas = reservasAll.filter((r: any) => r.cliente_id === c.id || r.usuario_id === c.id)
        
        const getFechaObjeto = (r: any): Date => {
          if (!r) return new Date(0)
          const clase = mapaClases[r.clase_id] || {}
          const fRaw = r.horario || r.fecha || r.fecha_checkin || clase.horario || clase.fecha_hora || clase.fecha || r.created_at
          return fRaw ? new Date(fRaw) : new Date(0)
        }

        let inicioPeriodo = miMembresiaActiva?.fecha_inicio ? new Date(miMembresiaActiva.fecha_inicio) : null
        let finPeriodo = miMembresiaActiva?.fecha_fin ? new Date(miMembresiaActiva.fecha_fin) : null

        if (!inicioPeriodo || isNaN(inicioPeriodo.getTime())) {
          inicioPeriodo = new Date(ahora.getFullYear(), ahora.getMonth(), 1)
        }
        if (!finPeriodo || isNaN(finPeriodo.getTime())) {
          finPeriodo = new Date(ahora.getFullYear(), ahora.getMonth() + 1, 0, 23, 59, 59)
        }

        const misAsistencias = misReservas.filter((r: any) => {
          const st = String(r.estatus || r.status || '').toLowerCase().trim()
          if (st.includes('cancel') || st.includes('no show') || st.includes('inasistencia')) return false
          
          const fObj = getFechaObjeto(r)
          const fTime = fObj.getTime()
          if (fTime === 0) return false

          const esEstadoAsistio = ['asistió', 'asistio', 'asistida', 'completada', 'checkin'].includes(st)
          const esPasadaValida = fTime <= ahora.getTime()

          const estaEnPeriodo = fTime >= inicioPeriodo!.getTime() && fTime <= finPeriodo!.getTime()

          return (esEstadoAsistio || esPasadaValida) && estaEnPeriodo
        })

        const totalVisitas = misAsistencias.length

        const totalNoShows = misReservas.filter((r: any) => {
          const st = String(r.estatus || r.status || '').toLowerCase()
          return st.includes('no show') || st.includes('no_show') || st.includes('inasistencia')
        }).length

        const reservasValidas = misReservas.filter((r: any) => !String(r.estatus || r.status || '').toLowerCase().includes('cancel'))
        const pctAsistencia = reservasValidas.length > 0 ? `${Math.round((totalVisitas / reservasValidas.length) * 100)}%` : '0%'

        const obtenerDetalleClase = (r: any) => {
          if (!r) return null
          const clase = mapaClases[r.clase_id] || {}

          const nombreClase = r.nombre_clase || clase.nombre_clase || clase.nombre || 'Clase'
          const instructor = r.instructor || clase.instructor || clase.coach || 'Sin instructor'
          
          const sucursalId = r.sucursal_id || clase.sucursal_id || c.sucursal_id
          const nombreLugar = mapaSalas[r.room_id || r.spot_id] || mapaSucursales[sucursalId] || c.sucursales?.nombre || 'Condesa Studio'

          const fechaObj = getFechaObjeto(r)
          let fechaFormateada = ''
          if (fechaObj.getTime() > 0) {
            const fStr = formatearFechaLocal(fechaObj)
            const hStr = fechaObj.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Mexico_City' })
            fechaFormateada = `${fStr} ${hStr}`
          }

          return `${fechaFormateada} - ${nombreClase} · ${instructor} · ${nombreLugar}`
        }

        const reservasFuturas = reservasValidas.filter((r: any) => getFechaObjeto(r).getTime() > ahora.getTime())
        let reservasProximasTexto = 'Sin reservas'
        if (reservasFuturas.length > 0) {
          const ordenadasFuturas = [...reservasFuturas].sort((a: any, b: any) => getFechaObjeto(a).getTime() - getFechaObjeto(b).getTime())
          const txt = obtenerDetalleClase(ordenadasFuturas[0])
          if (txt) reservasProximasTexto = txt
        }

        let ultimaClaseTexto = 'Sin clases tomadas'
        if (misAsistencias.length > 0) {
          const ultAsist = [...misAsistencias].sort((a: any, b: any) => getFechaObjeto(b).getTime() - getFechaObjeto(a).getTime())[0]
          const txt = obtenerDetalleClase(ultAsist)
          if (txt) ultimaClaseTexto = txt
          else {
            const fObj = getFechaObjeto(ultAsist)
            if (fObj.getTime() > 0) ultimaClaseTexto = formatearFechaLocal(fObj)
          }
        }

        const reservaMuestra = misReservas.find((r: any) => 
          r.es_clase_muestra === true || String(r.origen || '').toLowerCase().includes('muestra')
        )
        const reservoMuestra = reservaMuestra || c.reservo_muestra ? 'Sí' : 'No'
        let asistioMuestra = 'No'
        if (reservaMuestra) {
          const st = String(reservaMuestra.estatus || reservaMuestra.status || '').toLowerCase()
          if (['asistio', 'asistió', 'completada', 'checkin', 'confirmada'].some(e => st.includes(e))) {
            asistioMuestra = 'Sí'
          }
        } else if (c.asistio_muestra) {
          asistioMuestra = 'Sí'
        }

        let ltvCalculado = 0
        misPagos.forEach((p: any) => { 
          const val = parseFloat(p.monto ?? p.amount ?? p.total ?? 0)
          if (!isNaN(val)) ltvCalculado += val 
        })
        const ltvFinal = ltvCalculado > 0 ? ltvCalculado : parseFloat(c.valor_cliente || c.ltv || 0)
        const ltvTexto = isNaN(ltvFinal) || ltvFinal === 0 ? '0' : ltvFinal.toFixed(2)

        return [
          c.nombre_completo || `${c.nombre || ''} ${c.apellido || ''}`.trim() || 'Sin nombre',
          c.email || '',
          c.telefono || '',
          c.perdido ? 'Perdido' : (c.estatus || 'Activo'),
          c.sucursales?.nombre || 'Sin sucursal',
          canalOrigen,
          nombrePlan,
          ...(esSeccionPorVencer ? [estatusVencimientoTexto] : []),
          fechaAltaStr,
          antiguedadStr,
          c.nivel_experiencia || 'No especificado',
          fechaVencimientoTexto,
          metodoFinal,
          totalVisitas,
          totalNoShows,
          pctAsistencia,
          reservasProximasTexto,
          ultimaClaseTexto,
          reservoMuestra,
          asistioMuestra,
          ltvTexto
        ]
      })

      const csv = [headers, ...rows].map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
      const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `reporte_clientes_${esSeccionPorVencer ? 'vence_7_dias' : 'filtrados'}_${new Date().toISOString().slice(0,10)}.csv`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)

    } catch (err: any) {
      console.error('Error al exportar:', err)
    } finally {
      setExportando(false)
    }
  }

  const handleRenovar = async (ids: string[]) => {
    // Los seleccionados pueden estar en otras páginas: su fecha se lee de la base
    const { data } = await supabase.from('clientes').select('id, fecha_vencimiento_membresia').in('id', ids)
    await Promise.all((data || []).map((c: any) => {
      const fecha = c.fecha_vencimiento_membresia ? new Date(`${c.fecha_vencimiento_membresia}T12:00:00`) : new Date()
      fecha.setDate(fecha.getDate() + 30)
      return supabase.from('clientes').update({ fecha_vencimiento_membresia: fecha.toISOString().slice(0, 10), estatus: 'Activo' }).eq('id', c.id)
    }))
    fetchClientes()
  }

  const handleMarcarPerdido = async (ids: string[]) => {
    await supabase.from('clientes').update({ perdido: true, estatus: 'Inactivo' }).in('id', ids)
    fetchClientes()
  }

  // --- FUNCIONES PARA ABRIR EL MODAL Y CONFIRMAR ELIMINACIÓN ---
  const handleAbrirModalEliminar = (ids: string[]) => {
    if (!ids || ids.length === 0) return
    setIdsAEliminar(ids)
    setModalEliminarOpen(true)
  }

  const handleConfirmarEliminacion = async () => {
    if (idsAEliminar.length === 0) return
    try {
      setEliminando(true)
      const { error } = await supabase
        .from('clientes')
        .delete()
        .in('id', idsAEliminar)

      if (error) throw error

      setModalEliminarOpen(false)
      setIdsAEliminar([])
      fetchClientes()
    } catch (err: any) {
      console.error('Error al eliminar cliente(s):', err)
      alert(`Hubo un error al intentar eliminar: ${err.message || 'Error desconocido'}`)
    } finally {
      setEliminando(false)
    }
  }

  const handleCambiarPaquete = (ids: string[]) => {
    console.log('Cambiar paquete para:', ids)
  }

  const handleVerCliente = (cliente: any) => {
    setDrawerClienteId(cliente.id)
    setDrawerOpen(true)
  }

  const handleEditarCliente = (cliente: any) => {
    setEditarCliente(cliente)
    setEditarOpen(true)
  }

  const handleEditarDesdeDrawer = (cliente: any) => {
    setDrawerOpen(false)
    setEditarCliente(cliente)
    setEditarOpen(true)
  }


  if (loading) return (
    <div className="flex items-center justify-center h-64 text-gray-400 gap-2">
      <RefreshCw size={16} className="animate-spin"/> Cargando clientes...
    </div>
  )

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Clientes</h1>
          <p className="text-gray-400 text-sm mt-0.5">
            Gestión de clientes y renovación de membresías
            {sucursalActiva && ` · ${sucursalActiva.nombre}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button 
            onClick={handleExportar}
            disabled={exportando}
            className="flex items-center gap-2 border border-gray-200 bg-white text-gray-700 font-bold text-sm px-4 py-2.5 rounded-xl hover:bg-gray-50 transition disabled:opacity-50"
          >
            <Upload size={15}/> {exportando ? 'Exportando...' : `Exportar (${total.toLocaleString('es-MX')})`}
          </button>
          <button onClick={() => setLinkPagoOpen(true)}
            title="Para personas que todavía no son clientes. A un cliente que ya existe, cóbrale desde su ficha → Enviar cobro a su app."
            className="flex items-center gap-2 border border-gray-200 bg-white text-gray-700 font-bold text-sm px-4 py-2.5 rounded-xl hover:bg-gray-50 transition">
            <Link2 size={15}/> Link de pago
          </button>
          <button onClick={() => setNuevoOpen(true)}
            className="flex items-center gap-2 btn-dark font-bold text-sm px-4 py-2.5 rounded-xl transition">
            <Plus size={15}/> Nuevo cliente
          </button>
        </div>
      </div>

      {errorCarga && (
        <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">No se pudieron cargar los clientes: {errorCarga}</p>
      )}

      <ClientesMetricas
        activos={metricas.activos}
        expirados={metricas.expirados}
        pagosFallidos={metricas.pagos_fallidos}
        perdidos={metricas.perdidos}
      />

      <ClientesTabla
        clientes={clientes}
        total={total}
        pctTarjeta={pctTarjeta}
        cargando={actualizando}
        tab={tab}
        onTab={onTab}
        filtros={filtros}
        onFiltro={onFiltro}
        onLimpiar={onLimpiar}
        orden={orden}
        onOrden={onOrden}
        pagina={pagina}
        onPagina={setPagina}
        onRenovar={handleRenovar}
        onMarcarPerdido={handleMarcarPerdido}
        onEliminarDefinitivo={handleAbrirModalEliminar}
        onCambiarPaquete={handleCambiarPaquete}
        onVerCliente={handleVerCliente}
        onEditarCliente={handleEditarCliente}
      />

      {/* Modal de confirmación estilizado */}
      <ModalConfirmarEliminar
        isOpen={modalEliminarOpen}
        cantidad={idsAEliminar.length}
        loading={eliminando}
        onClose={() => setModalEliminarOpen(false)}
        onConfirm={handleConfirmarEliminacion}
      />

      <ModalLinkPago
        isOpen={linkPagoOpen}
        onClose={() => setLinkPagoOpen(false)}
        sucursalInicial={sucursalId || undefined}
      />

      <DrawerNuevoCliente
        isOpen={nuevoOpen}
        onClose={() => setNuevoOpen(false)}
        onSuccess={fetchClientes}
      />

      <DrawerCliente
        clienteId={drawerClienteId}
        isOpen={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        onEditar={handleEditarDesdeDrawer}
      />

      <DrawerEditarCliente
        isOpen={editarOpen}
        cliente={editarCliente}
        onClose={() => { setEditarOpen(false); setEditarCliente(null) }}
        onSuccess={() => {
          fetchClientes()
          setEditarOpen(false)
          setEditarCliente(null)
        }}
      />
    </div>
  )
}