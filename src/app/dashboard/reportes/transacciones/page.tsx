'use client'
// src/app/dashboard/reportes/transacciones/page.tsx — Reporte de Transacciones.
// Cada cobro del periodo (membresías, paquetes y The Galley) con método, comisión y neto.
// Periodo y filtros aquí; la sucursal es la de arriba. Se ven 50 por página; el Excel y el CSV llevan todos.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSucursal } from '@/context/SucursalContext'
import { useAuth } from '@/context/AuthContext'
import DrawerCliente from '@/components/clientes/drawer/DrawerCliente'
import {
  FiltrosTransacciones, ReporteTransacciones, cambio, descargarTransacciones,
  fechaHoraCorta, pedirTransacciones, pesos, pesosCorto, precargarSucursales, rangoTexto, transaccionesEnMemoria, transaccionesRapido,
} from '@/lib/reportes'
import { Aviso, BarraFiltros, Barras, Chip, Encabezado, Entrada, Fila, Filtro, Paginacion, Tarjeta, usePeriodo, useUltimo } from '@/components/reportes/ReporteUI'

const op = (...xs: string[]) => xs.map(v => ({ v, l: v }))
const ORIGENES = op('Membresía', 'Paquete', 'The Galley')
const METODOS = op('Tarjeta', 'Terminal', 'Efectivo', 'Link de pago', 'Transferencia', 'Apple Pay', 'Google Pay', 'OXXO')
const ESTATUS = op('Cobrado', 'Fallido', 'Pendiente', 'Cancelado')

export default function TransaccionesPage() {
  const { sucursalId, sucursalActiva, sucursales, puedeGlobal } = useSucursal()
  const sucursalNombre = sucursalActiva?.nombre || 'Todas las sucursales'
  const { staff } = useAuth()
  const quien = staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined
  const P = usePeriodo()
  const [origen, setOrigen] = useState('')
  const [metodo, setMetodo] = useState('')
  const [estatus, setEstatus] = useState('')
  const [offset, setOffset] = useState(0)
  const [datos, setDatos] = useState<ReporteTransacciones | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [descargando, setDescargando] = useState<'' | 'xlsx' | 'csv'>('')
  const [cliente, setCliente] = useState<string | null>(null)
  const ult = useUltimo()

  const filtros: FiltrosTransacciones = useMemo(() => ({ desde: P.desde, hasta: P.hasta, sucursalId, origen, metodo, estatus, q: P.q }),
    [P.desde, P.hasta, sucursalId, origen, metodo, estatus, P.q])
  useEffect(() => { setOffset(0) }, [filtros])

  const cargar = useCallback(async (fresco = false) => {
    if (P.fechasMal) return
    const n = ult.nuevo()
    setError('')
    const enMemoria = !fresco && transaccionesEnMemoria(filtros, offset)
    if (enMemoria) { setDatos(enMemoria); setCargando(false) } else setCargando(true)
    try {
      const r = enMemoria || await transaccionesRapido(filtros, offset, fresco)
      if (!ult.vigente(n)) return
      setDatos(r)
      const sig = offset + (r.por_pagina || 50)
      if (sig < r.total) transaccionesRapido(filtros, sig).catch(() => {})   // la siguiente página, en silencio
      // Las demás sucursales (y Global), para que cambiar arriba sea inmediato
      if (offset === 0) {
        const otras = [...(puedeGlobal ? [null] : []), ...sucursales.map(s => s.id)].filter(x => x !== filtros.sucursalId)
        setTimeout(() => precargarSucursales(otras, s => transaccionesRapido({ ...filtros, sucursalId: s }, 0), () => ult.vigente(n)), 400)
      }
    } catch (e: any) {
      if (ult.vigente(n)) setError(e.message || 'No se pudo generar el reporte.')
    } finally {
      if (ult.vigente(n)) setCargando(false)
    }
  }, [filtros, offset, P.fechasMal, sucursales, puedeGlobal]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargar() }, [cargar])

  const descargar = async (formato: 'xlsx' | 'csv') => {
    if (descargando || P.fechasMal) return
    setDescargando(formato)
    try { await descargarTransacciones(await pedirTransacciones(filtros, 0, true), filtros, sucursalNombre, formato, quien) }
    catch (e: any) { setError(e.message || 'No se pudo descargar.') }
    finally { setDescargando('') }
  }

  const R = datos?.resumen
  const varCobrado = R ? cambio(R.cobrado, R.ant_cobrado) : null
  const varCobros = R ? cambio(R.cobros, R.ant_cobros) : null
  const hayFiltros = !!(origen || metodo || estatus || P.q)
  const flecha = (c: number | null) => c == null ? undefined : `${c >= 0 ? '↑' : '↓'} ${Math.abs(c)}% vs periodo anterior`

  return (
    <div className="mx-auto max-w-[1180px] space-y-[18px]">
      <Encabezado titulo="Transacciones" descripcion="Cada cobro del periodo: membresías, paquetes y The Galley" sucursal={sucursalNombre}
        cargando={cargando} onActualizar={() => cargar(true)} onDescargar={descargar} descargando={descargando} puedeDescargar={!!datos?.total} />

      <BarraFiltros id="transacciones" atajo={P.atajo} desde={P.desde} hasta={P.hasta} onAtajo={P.elegirAtajo} onDesde={P.setDesde} onHasta={P.setHasta}
        texto={P.texto} onTexto={P.setTexto} buscar="Cliente, correo o folio">
        <Filtro etiqueta="Origen" valor={origen} opciones={ORIGENES} onChange={setOrigen} />
        <Filtro etiqueta="Método" valor={metodo} opciones={METODOS} onChange={setMetodo} />
        <Filtro etiqueta="Estatus" valor={estatus} opciones={ESTATUS} onChange={setEstatus} />
      </BarraFiltros>

      <Aviso texto={P.fechasMal || error} onReintentar={error ? () => cargar(true) : undefined} />

      <div className={`grid grid-cols-2 gap-3.5 lg:grid-cols-4 transition-opacity ${cargando && datos ? 'opacity-60' : ''}`}>
        {!R ? [0, 1, 2, 3].map(i => <div key={i} className="h-[112px] animate-pulse rounded-[18px] bg-gray-100" />) : <>
          <Tarjeta i={0} titulo="Cobros" valor={R.cobros.toLocaleString('es-MX')} pie={flecha(varCobros)} positivo={varCobros == null ? null : varCobros >= 0} />
          <Tarjeta i={1} titulo="Cobrado" valor={pesosCorto(R.cobrado)} pie={flecha(varCobrado)} positivo={varCobrado == null ? null : varCobrado >= 0} />
          <Tarjeta i={2} titulo="Comisiones" valor={pesosCorto(R.comisiones)}
            pie={(R.cobrado ? `${(R.comisiones / R.cobrado * 100).toFixed(1)}% de lo cobrado` : '') + (R.comisiones_estimadas > 0 ? ` · ${pesosCorto(R.comisiones_estimadas)} estimadas` : '')} />
          <Tarjeta i={3} titulo="Neto" valor={pesosCorto(R.neto)} oscuro
            pie={datos!.fallidos.cobros ? `${datos!.fallidos.cobros} cobros fallidos por ${pesosCorto(datos!.fallidos.monto)}` : 'Sin cobros fallidos'} />
        </>}
      </div>

      {datos && R && R.cobrado > 0 && (
        <div className="grid gap-3.5 lg:grid-cols-2">
          <Barras i={0} titulo="Por origen" formato="pesos" items={datos.por_origen.map(g => ({ n: g.nombre, v: g.monto, c: g.cobros }))} />
          <Barras i={1} titulo="Por método de pago" formato="pesos" items={datos.por_metodo.map(g => ({ n: g.nombre, v: g.monto, c: g.cobros }))} />
        </div>
      )}

      <Entrada i={8} className={`overflow-hidden rounded-[18px] border border-gray-200 bg-white transition-opacity ${cargando && datos ? 'opacity-60' : ''}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-[13px]">
            <thead>
              <tr className="bg-gray-50 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
                <th scope="col" className="w-[12%] px-3.5 py-2.5">Fecha</th>
                <th scope="col" className="w-[20%] px-3.5 py-2.5">Cliente</th>
                <th scope="col" className="w-[19%] px-3.5 py-2.5">Concepto</th>
                <th scope="col" className="w-[11%] px-3.5 py-2.5">Método</th>
                <th scope="col" className="w-[10%] px-3.5 py-2.5 text-right">Monto</th>
                <th scope="col" className="w-[9%] px-3.5 py-2.5 text-right">Comisión</th>
                <th scope="col" className="w-[10%] px-3.5 py-2.5 text-right">Neto</th>
                <th scope="col" className="w-[9%] px-3.5 py-2.5">Estatus</th>
              </tr>
            </thead>
            <tbody key={`${offset}-${datos?.total ?? 0}`}>
              {!datos && cargando && Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-t border-gray-100"><td colSpan={8} className="px-3.5 py-3"><div className="h-4 animate-pulse rounded bg-gray-100" /></td></tr>
              ))}
              {datos && !datos.filas.length && (
                <tr><td colSpan={8} className="px-4 py-14 text-center text-sm text-gray-400">
                  {hayFiltros ? 'Ningún cobro coincide con esos filtros.' : 'No hubo cobros en este periodo.'}
                </td></tr>
              )}
              {datos?.filas.map((f, i) => (
                <Fila key={`${f.tipo}-${f.id}`} i={i}>
                  <td className="whitespace-nowrap px-3.5 py-2.5 text-gray-600">{fechaHoraCorta(f.fecha)}</td>
                  <td className="px-3.5 py-2.5">
                    {f.cliente_id
                      ? <button onClick={() => setCliente(f.cliente_id)} className="block max-w-full truncate text-left font-bold text-gray-900 hover:underline">{f.cliente || 'Sin nombre'}</button>
                      : <span className="block font-bold text-gray-400">Sin cliente</span>}
                    <span className="block truncate text-xs text-gray-500">{f.sucursal || '—'}</span>
                  </td>
                  <td className="px-3.5 py-2.5">
                    <span className="block truncate">{f.concepto}</span>
                    <span className="block text-xs text-gray-500">{f.origen}</span>
                  </td>
                  <td className="px-3.5 py-2.5">{f.metodo}</td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums">{pesos(f.monto)}</td>
                  <td className="px-3.5 py-2.5 text-right tabular-nums text-gray-500" title={f.comision_estimada ? 'Estimada con la tarifa de Stripe' : undefined}>
                    {f.comision ? `${pesos(f.comision)}${f.comision_estimada ? '*' : ''}` : '—'}
                  </td>
                  <td className="px-3.5 py-2.5 text-right font-bold tabular-nums">{f.estatus === 'Cobrado' ? pesos(f.neto) : '—'}</td>
                  <td className="px-3.5 py-2.5"><span title={f.motivo || undefined}><Chip texto={f.estatus} /></span></td>
                </Fila>
              ))}
            </tbody>
            {datos && R && datos.filas.length > 0 && (
              <tfoot>
                <tr className="border-t border-gray-200 bg-gray-50 font-extrabold">
                  <td className="px-3.5 py-3">Cobrado</td>
                  <td className="px-3.5 py-3">{R.cobros.toLocaleString('es-MX')} cobros</td>
                  <td colSpan={2} className="px-3.5 py-3 text-xs font-semibold text-gray-500">{rangoTexto(datos.periodo.desde, datos.periodo.hasta)}</td>
                  <td className="px-3.5 py-3 text-right tabular-nums">{pesos(R.cobrado)}</td>
                  <td className="px-3.5 py-3 text-right tabular-nums">{pesos(R.comisiones)}</td>
                  <td className="px-3.5 py-3 text-right tabular-nums">{pesos(R.neto)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Entrada>

      {datos && <Paginacion offset={offset} porPagina={datos.por_pagina || 50} total={datos.total} onCambio={setOffset}
        nota={R && R.comisiones_estimadas > 0 ? '* comisión estimada con la tarifa de Stripe' : undefined} />}

      {cliente && <DrawerCliente clienteId={cliente} isOpen={!!cliente} onClose={() => setCliente(null)} onEditar={() => {}} />}
    </div>
  )
}