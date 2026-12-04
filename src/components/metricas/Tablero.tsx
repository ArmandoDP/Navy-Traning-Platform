'use client'
// src/components/metricas/Tablero.tsx — lo que comparten las 4 pantallas de tableros:
// pestañas, encabezado (sucursal · fechas · actualizado · periodo), carga de datos y estados vacíos.
import { ReactNode, useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { RefreshCw, MapPin, AlertTriangle } from 'lucide-react'
import { useSucursal } from '@/context/SucursalContext'
import { NEGRO } from '@/components/metricas/ui'
import { Periodo, PERIODOS, NINGUNA, rango, hace } from '@/lib/metricas'

const CLAVE_PERIODO = 'navy_dashboard_periodo'   // el mismo periodo en las 4 pantallas

const PESTANAS: { href: string; label: string; pronto?: boolean }[] = [
  { href: '/dashboard/ejecutivo', label: 'Dashboard' },
  { href: '/dashboard/ejecutivo/crecimiento', label: 'Crecimiento' },
  { href: '/dashboard/ejecutivo/operacion', label: 'Operación' },
  { href: '/dashboard/ejecutivo/finanzas', label: 'Finanzas' },
]

export function Pestanas() {
  const ruta = usePathname()
  return (
    <nav className="mb-5 flex flex-wrap gap-2">
      {PESTANAS.map(p => {
        const activa = ruta === p.href
        if (p.pronto) return (
          <span key={p.href} title="Muy pronto" className="cursor-default rounded-2xl border border-dashed border-gray-200 px-4 py-2 text-sm font-bold text-gray-300">{p.label}</span>
        )
        return (
          <Link key={p.href} href={p.href}
            className={`rounded-2xl border px-4 py-2 text-sm font-bold transition ${activa ? 'border-[#171B24] bg-[#171B24] text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-900 hover:text-gray-900'}`}>
            {p.label}
          </Link>
        )
      })}
    </nav>
  )
}

/** Carga de un tablero: periodo recordado, sucursal de arriba, recarga cada 5 min, "actualizado hace…" */
export function useTablero<T extends { generado: string }>(pedir: (p: Periodo, s: string | null, fresco: boolean) => Promise<T>) {
  const suc = useSucursal()
  const { sucursalId, cargando: cargandoSuc } = suc
  const [periodo, setPeriodo] = useState<Periodo>('30d')
  const [datos, setDatos] = useState<T | null>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')
  const [, setTick] = useState(0)
  const ultimo = useRef(0)
  const pedirRef = useRef(pedir)
  pedirRef.current = pedir

  // Periodo recordado por persona (solo comodidad; si el navegador no deja guardar, no pasa nada)
  useEffect(() => {
    try { const p = localStorage.getItem(CLAVE_PERIODO) as Periodo | null; if (p && PERIODOS.some(x => x.v === p)) setPeriodo(p) } catch {}
  }, [])
  const elegirPeriodo = (p: Periodo) => { setPeriodo(p); try { localStorage.setItem(CLAVE_PERIODO, p) } catch {} }

  const cargar = useCallback(async (fresco = false) => {
    if (cargandoSuc || sucursalId === NINGUNA) return
    const id = ++ultimo.current
    setCargando(true); setError('')
    try {
      const d = await pedirRef.current(periodo, sucursalId, fresco)
      if (id === ultimo.current) setDatos(d)
    } catch (e: any) {
      if (id === ultimo.current) setError(e.message || 'No se pudieron cargar los números.')
    } finally {
      if (id === ultimo.current) setCargando(false)
    }
  }, [periodo, sucursalId, cargandoSuc])

  useEffect(() => { cargar() }, [cargar])
  useEffect(() => {
    const a = setInterval(() => setTick(t => t + 1), 30_000)
    const b = setInterval(() => cargar(), 5 * 60_000)
    return () => { clearInterval(a); clearInterval(b) }
  }, [cargar])

  return {
    ...suc, periodo, elegirPeriodo, datos, cargando, error, cargar,
    sucursalNombre: suc.sucursalActiva?.nombre || 'Todas las sucursales',
  }
}

export function Encabezado({ titulo, fechas, generado, cargando, periodo, elegirPeriodo, sucursalNombre, onRefrescar }: {
  titulo: string
  fechas: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  generado: string; cargando: boolean; periodo: Periodo; elegirPeriodo: (p: Periodo) => void
  sucursalNombre: string; onRefrescar: () => void
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-[28px] font-black tracking-tight text-gray-900">{titulo}</h1>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-gray-500">
          <span className="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-white" style={{ background: NEGRO }}>
            <MapPin size={12} /> {sucursalNombre}
          </span>
          <span>{rango(fechas.desde, fechas.hasta)} · comparado con {rango(fechas.ant_desde, fechas.ant_hasta)}</span>
          <button onClick={onRefrescar} title="Actualizar ahora" className="flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-700">
            <RefreshCw size={12} className={cargando ? 'animate-spin' : ''} /> actualizado {hace(generado)}
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-0.5 rounded-2xl border border-gray-200 bg-white p-1">
        {PERIODOS.map(p => (
          <button key={p.v} onClick={() => elegirPeriodo(p.v)}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${periodo === p.v ? 'bg-[#171B24] text-white' : 'text-gray-500 hover:text-gray-900'}`}>
            {p.l}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Primera carga, sin sucursales o error: lo que se ve antes de tener números */
export function AntesDeDatos({ t, filas = 'dashboard' }: { t: ReturnType<typeof useTablero<any>>; filas?: 'dashboard' | 'crecimiento' }): ReactNode {
  if (!t.cargando && t.sinSucursales) {
    return <Marco><p className="rounded-2xl bg-amber-50 p-5 text-sm text-amber-800">No tienes sucursales asignadas. Pide a Dirección que te asigne una para ver los tableros.</p></Marco>
  }
  if (t.cargando || !t.datos && !t.error) return <Esqueleto filas={filas} />
  return (
    <Marco>
      <div className="flex items-center gap-3 rounded-2xl bg-rose-50 p-5 text-sm text-rose-700">
        <AlertTriangle size={18} /> <span className="flex-1">{t.error || 'No se pudieron cargar los números.'}</span>
        <button onClick={() => t.cargar(true)} className="rounded-xl bg-white px-3 py-1.5 font-bold text-rose-700 shadow-sm">Reintentar</button>
      </div>
    </Marco>
  )
}

export function AvisoError({ error }: { error: string }) {
  if (!error) return null
  return <p className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700"><AlertTriangle size={15} />{error}</p>
}

function Marco({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-[1500px] px-6 py-7"><Pestanas />{children}</div>
}

// La forma del tablero en gris mientras llegan los números (luego entra todo en cascada)
function Esqueleto({ filas }: { filas: 'dashboard' | 'crecimiento' }) {
  const g = 'animate-pulse rounded-[20px] bg-gray-100'
  return (
    <Marco>
      <div className="mb-6 h-9 w-48 animate-pulse rounded-xl bg-gray-100" />
      <div className="mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-5">{[0, 1, 2, 3, 4].map(i => <div key={i} className={`${g} h-[124px]`} />)}</div>
      <div className="mb-4 grid gap-3.5 lg:grid-cols-[2fr_1fr]"><div className={`${g} h-[320px]`} /><div className={`${g} h-[320px]`} /></div>
      <div className={`grid gap-3.5 ${filas === 'dashboard' ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        {(filas === 'dashboard' ? [0, 1, 2] : [0, 1]).map(i => <div key={i} className={`${g} h-[260px]`} />)}
      </div>
    </Marco>
  )
}