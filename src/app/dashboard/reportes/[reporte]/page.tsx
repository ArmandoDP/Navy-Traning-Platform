'use client'
// src/app/dashboard/reportes/ver/[reporte]/page.tsx — los reportes del catálogo (todos menos Transacciones, que tiene su carpeta).
// Una sola pantalla para todos: lo que cambia por reporte (columnas, filtros, Excel) vive en REPORTES_CFG de lib/reportes.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useSucursal } from '@/context/SucursalContext'
import { useAuth } from '@/context/AuthContext'
import DrawerCliente from '@/components/clientes/drawer/DrawerCliente'
import {
  REPORTES_CFG, Reporte, Columna, FiltrosReporte, Kpi, cambio, descargarReporte, pedirReporte, precargarSucursales,
  reporteEnMemoria, reporteRapido, pesos, pesosCorto, fechaHoraCorta, fechaLarga, rangoTexto,
} from '@/lib/reportes'
import { Aviso, BarraFiltros, Barras, Chip, Encabezado, Entrada, Fila, Filtro, Paginacion, Tarjeta, usePeriodo, useUltimo } from '@/components/reportes/ReporteUI'

// Calificación: entera → "5.0"; promedio → 2 decimales ("4.94"), para que se noten las diferencias entre coaches
const calif = (v: number) => Number.isInteger(v) ? v.toFixed(1) : (Math.round(v * 100) / 100).toFixed(2)

const valorKpi = (k: Kpi) => k.v == null ? '—' : k.f === 'pesos' ? pesosCorto(k.v) : k.f === 'pct' ? `${k.v}%`
  : k.f === 'estrellas' ? `${calif(Number(k.v))} ★` : Number(k.v).toLocaleString('es-MX')

export default function ReportePage() {
  const { reporte: id } = useParams<{ reporte: string }>()
  const cfg = REPORTES_CFG[id]
  const { sucursalId, sucursalActiva, sucursales, puedeGlobal } = useSucursal()
  const { staff } = useAuth()
  const sucursalNombre = sucursalActiva?.nombre || 'Todas las sucursales'
  const quien = staff ? `${staff.nombre} ${staff.primer_apellido || ''}`.trim() : undefined
  const P = usePeriodo()
  const [filtro, setFiltro] = useState<Record<string, string>>({})
  const [offset, setOffset] = useState(0)
  const [datos, setDatos] = useState<Reporte | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [descargando, setDescargando] = useState<'' | 'xlsx' | 'csv'>('')
  const [cliente, setCliente] = useState<string | null>(null)
  const ult = useUltimo()

  const f: FiltrosReporte = useMemo(() => ({ desde: P.desde, hasta: P.hasta, sucursalId, q: P.q, filtro }),
    [P.desde, P.hasta, sucursalId, P.q, filtro])
  useEffect(() => { setOffset(0) }, [f])

  const cargar = useCallback(async (fresco = false) => {
    if (!cfg || P.fechasMal) return
    const n = ult.nuevo()
    setError('')
    const enMemoria = !fresco && reporteEnMemoria(id, f, offset)
    if (enMemoria) { setDatos(enMemoria); setCargando(false) } else setCargando(true)
    try {
      const r = enMemoria || await reporteRapido(id, f, offset, fresco)
      if (!ult.vigente(n)) return
      setDatos(r)
      const sig = offset + (r.por_pagina || 50)
      if (sig < r.total) reporteRapido(id, f, sig).catch(() => {})   // la siguiente página, en silencio
      // Las demás sucursales (y Global), para que cambiar arriba sea inmediato
      if (offset === 0) {
        const otras = [...(puedeGlobal ? [null] : []), ...sucursales.map(s => s.id)].filter(x => x !== f.sucursalId)
        setTimeout(() => precargarSucursales(otras, s => reporteRapido(id, { ...f, sucursalId: s }, 0), () => ult.vigente(n)), 400)
      }
    } catch (e: any) {
      if (ult.vigente(n)) setError(e.message || 'No se pudo generar el reporte.')
    } finally {
      if (ult.vigente(n)) setCargando(false)
    }
  }, [id, cfg, f, offset, P.fechasMal, sucursales, puedeGlobal]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { cargar() }, [cargar])

  const descargar = async (formato: 'xlsx' | 'csv') => {
    if (!cfg || descargando || P.fechasMal) return
    setDescargando(formato)
    try { await descargarReporte(cfg, await pedirReporte(id, f, 0, true), f, sucursalNombre, formato, quien) }
    catch (e: any) { setError(e.message || 'No se pudo descargar.') }
    finally { setDescargando('') }
  }

  if (!cfg) return (
    <div className="mx-auto max-w-[1180px] py-16 text-center">
      <p className="text-lg font-extrabold text-gray-900">Ese reporte no existe</p>
      <Link href="/dashboard/reportes" className="mt-2 inline-block text-sm font-bold text-gray-500 hover:text-gray-900">← Volver a Reportes</Link>
    </div>
  )
  if (id === 'nomina' && staff && staff.rol !== 'direccion') return (
    <div className="mx-auto max-w-[1180px] py-16 text-center">
      <p className="text-lg font-extrabold text-gray-900">Este reporte es solo para Dirección</p>
      <Link href="/dashboard/reportes" className="mt-2 inline-block text-sm font-bold text-gray-500 hover:text-gray-900">← Volver a Reportes</Link>
    </div>
  )

  const opcionesDe = (x: (typeof cfg.filtros)[number]) =>
    x.opciones || (datos?.grupos[x.deGrupo ?? 0]?.items || []).map(it => ({ v: it.n, l: it.n }))
  const hayFiltros = !!(P.q || Object.values(filtro).some(Boolean))

  return (
    <div className="mx-auto max-w-[1180px] space-y-[18px]">
      <Encabezado titulo={cfg.titulo} descripcion={cfg.descripcion} sucursal={sucursalNombre} cargando={cargando}
        onActualizar={() => cargar(true)} onDescargar={descargar} descargando={descargando} puedeDescargar={!!datos?.total} />

      <BarraFiltros id={id} atajo={P.atajo} desde={P.desde} hasta={P.hasta} onAtajo={P.elegirAtajo} onDesde={P.setDesde} onHasta={P.setHasta}
        texto={P.texto} onTexto={P.setTexto} buscar={cfg.buscar}>
        {cfg.filtros.map(x => (
          <Filtro key={x.campo} etiqueta={x.etiqueta} valor={filtro[x.campo] || ''} opciones={opcionesDe(x)}
            onChange={v => setFiltro(p => ({ ...p, [x.campo]: v }))} />
        ))}
      </BarraFiltros>

      <Aviso texto={P.fechasMal || error} onReintentar={error ? () => cargar(true) : undefined} />

      {/* Números */}
      <div className={`grid grid-cols-2 gap-3.5 lg:grid-cols-4 transition-opacity ${cargando && datos ? 'opacity-60' : ''}`}>
        {(datos?.kpis || [0, 1, 2, 3].map(() => null)).map((k, i) => {
          if (!k) return <div key={i} className="h-[112px] animate-pulse rounded-[18px] bg-gray-100" />
          const c = k.ant != null && k.v != null ? cambio(Number(k.v), Number(k.ant)) : null
          return <Tarjeta key={k.t} i={i} titulo={k.t} valor={valorKpi(k)} oscuro={k.oscuro}
            pie={c != null ? `${c >= 0 ? '↑' : '↓'} ${Math.abs(c)}% vs periodo anterior` : k.nota}
            positivo={c != null ? c >= 0 : null} />
        })}
      </div>

      {/* Desgloses */}
      {datos && datos.grupos.length > 0 && (
        <div className={`grid gap-3.5 ${datos.grupos.length > 1 ? 'lg:grid-cols-2' : ''}`}>
          {datos.grupos.map((g, i) => <Barras key={`${id}-${g.t}`} i={i} titulo={g.t} items={g.items} formato={g.f} />)}
        </div>
      )}

      {/* Detalle */}
      <Entrada i={8} className={`overflow-hidden rounded-[18px] border border-gray-200 bg-white transition-opacity ${cargando && datos ? 'opacity-60' : ''}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[880px] text-[13px]">
            <thead>
              <tr className="bg-gray-50 text-left text-[11px] font-bold uppercase tracking-wide text-gray-500">
                {cfg.columnas.map(c => (
                  <th key={c.k} scope="col" style={c.ancho ? { width: c.ancho } : undefined}
                    className={`px-3.5 py-2.5 ${alinear(c) ? 'text-right' : ''}`}>{c.t}</th>
                ))}
              </tr>
            </thead>
            <tbody key={`${offset}-${datos?.total ?? 0}`}>
              {!datos && cargando && Array.from({ length: 8 }).map((_, i) => (
                <tr key={i} className="border-t border-gray-100"><td colSpan={cfg.columnas.length} className="px-3.5 py-3"><div className="h-4 animate-pulse rounded bg-gray-100" /></td></tr>
              ))}
              {datos && !datos.filas.length && (
                <tr><td colSpan={cfg.columnas.length} className="px-4 py-14 text-center text-sm text-gray-400">
                  {hayFiltros ? 'Nada coincide con esos filtros.' : cfg.vacio}
                </td></tr>
              )}
              {datos?.filas.map((fila, i) => (
                <Fila key={i} i={i}>
                  {cfg.columnas.map(c => <td key={c.k} className={`px-3.5 py-2.5 ${alinear(c) ? 'text-right tabular-nums' : ''} ${c.fuerte ? 'font-bold' : ''}`}>
                    {celda(c, fila, setCliente)}
                  </td>)}
                </Fila>
              ))}
            </tbody>
          </table>
        </div>
      </Entrada>

      {datos && <Paginacion offset={offset} porPagina={datos.por_pagina || 50} total={datos.total} onCambio={setOffset}
        nota={rangoTexto(datos.periodo.desde, datos.periodo.hasta)} />}

      {cliente && <DrawerCliente clienteId={cliente} isOpen={!!cliente} onClose={() => setCliente(null)} onEditar={() => {}} />}
    </div>
  )
}

// "Quién llegó": barrita por canal (sobre los lugares de la clase) y cuántos de cada uno
const CANALES_CLASE: [string, string, string][] = [
  ['navy', 'Navy', '#171B24'], ['wellhub', 'Wellhub', '#E5197A'], ['totalpass', 'TotalPass', '#2563EB'],
  ['fitpass', 'Fitpass', '#F97316'], ['muestra', 'Muestra', '#8B5CF6'],
]
function QuienLlego({ f }: { f: Record<string, any> }) {
  const lugares = Math.max(1, Number(f.cupo) || 0, Number(f.llegaron) || 0)
  const hay = CANALES_CLASE.filter(([k]) => Number(f[k]) > 0)
  if (!hay.length) return <span className="text-gray-300">—</span>
  return (
    <span className="block" title={hay.map(([k, n]) => `${n}: ${f[k]}`).join(' · ')}>
      <span className="flex h-1.5 w-full max-w-[150px] gap-px overflow-hidden rounded-full bg-gray-100">
        {hay.map(([k, , color]) => <span key={k} className="block h-full" style={{ width: `${(Number(f[k]) / lugares) * 100}%`, background: color }} />)}
      </span>
      <span className="mt-1 block truncate text-[11px] text-gray-500">
        {hay.map(([k, n, color], i) => (
          <span key={k}>{i > 0 && ' · '}<i className="mr-0.5 inline-block h-1.5 w-1.5 rounded-full align-middle" style={{ background: color }} />{n} <b className="text-gray-800">{f[k]}</b></span>
        ))}
      </span>
    </span>
  )
}

const alinear = (c: Columna) => ['pesos', 'num', 'pct', 'cambio'].includes(c.tipo)

// Estrellas: se rellenan según el valor exacto (4.94 = casi 5 llenas, 4.5 = cuatro y media), con el número
function Estrellas({ v, n }: { v: number | null | undefined; n?: number }) {
  if (v == null || !Number(v)) return <span className="text-gray-300">—</span>
  const val = Math.min(5, Math.max(0, Number(v)))
  return (
    <span className="inline-flex items-center whitespace-nowrap" title={n != null ? `${calif(val)} de 5 · ${n} ${n === 1 ? 'calificación' : 'calificaciones'}` : `${calif(val)} de 5`}>
      <span className="relative inline-block leading-none tracking-[-1px]">
        <span className="text-gray-200">★★★★★</span>
        <span className="absolute inset-y-0 left-0 overflow-hidden whitespace-nowrap text-amber-400" style={{ width: `${(val / 5) * 100}%` }}>★★★★★</span>
      </span>
      <span className="ml-1 text-xs font-bold tabular-nums text-gray-700">{calif(val)}</span>
      {n != null && n > 0 && <span className="ml-0.5 text-[11px] text-gray-400">({n})</span>}
    </span>
  )
}

function celda(c: Columna, f: Record<string, any>, abrirCliente: (id: string) => void) {
  const v = f[c.k]
  const sub = c.sub && f[c.sub] ? <span className="block truncate text-xs font-normal text-gray-500">{f[c.sub]}</span> : null
  switch (c.tipo) {
    case 'pesos': return v == null ? '—' : pesos(v)
    case 'num': return v == null ? '—' : Number(v).toLocaleString('es-MX')
    case 'pct': return v == null ? '—' : `${v}%`
    case 'cambio': return v == null ? <span className="text-gray-400">—</span>
      : <span className={`font-bold ${v >= 0 ? 'text-green-700' : 'text-red-700'}`}>{v >= 0 ? '↑' : '↓'} {Math.abs(v)}%</span>
    case 'fecha': return v ? <span className="whitespace-nowrap text-gray-600">{fechaLarga(String(v))}</span> : <span className="text-gray-300">—</span>
    case 'fechahora': return v ? <span className="whitespace-nowrap text-gray-600">{fechaHoraCorta(String(v))}</span> : '—'
    case 'chip': return v ? <Chip texto={String(v)} /> : null
    case 'ocupacion': {
      const p = Number(v || 0)
      return (
        <span className="flex items-center gap-2">
          <span className="h-1.5 w-16 overflow-hidden rounded-full bg-gray-100">
            <span className="block h-1.5 rounded-full" style={{ width: `${Math.min(100, p)}%`, background: p >= 90 ? '#15803d' : p < 30 ? '#b45309' : '#171B24' }} />
          </span>
          <span className="tabular-nums text-gray-700">{v == null ? '—' : `${p}%`}</span>
        </span>
      )
    }
    case 'canales': return <QuienLlego f={f} />
    case 'estrellas': return <Estrellas v={v} n={c.k === 'calificacion' ? f.resenas : undefined} />
    case 'cliente': return (
      <>
        {f.cliente_id
          ? <button onClick={() => abrirCliente(f.cliente_id)} className="block max-w-full truncate text-left font-bold text-gray-900 hover:underline">{v || 'Sin nombre'}</button>
          : <span className="block truncate font-bold text-gray-700">{v || 'Sin cliente'}</span>}
        {sub}
      </>
    )
    default: return <><span className="block truncate">{v ?? '—'}</span>{sub}</>
  }
}