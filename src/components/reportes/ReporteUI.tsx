'use client'
// src/components/reportes/ReporteUI.tsx — piezas compartidas de los reportes, con las animaciones del CRM
// (entrada en cascada, números que entran deslizando, barras que crecen, pastilla del periodo que se desliza).
import { ReactNode, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { CalendarDays, ChevronLeft, ChevronRight, Download, RefreshCw, RotateCw, Search, Sparkles, AlertTriangle } from 'lucide-react'
import { ATAJOS, hoyMx, pesosCorto } from '@/lib/reportes'

export const NEGRO = '#171B24'
export const RESORTE = { type: 'spring', stiffness: 420, damping: 34 } as const
const SUAVE = { duration: 0.35, ease: [0.22, 1, 0.36, 1] } as const

export const CHIP: Record<string, string> = {
  Cobrado: 'bg-green-100 text-green-800', Completada: 'bg-green-100 text-green-800', Impartida: 'bg-green-100 text-green-800',
  Recuperado: 'bg-green-100 text-green-800', Alta: 'bg-green-100 text-green-800', 'Renovó': 'bg-green-100 text-green-800',
  'Regresó': 'bg-sky-100 text-sky-800', Nuevo: 'bg-violet-100 text-violet-800', Recurrente: 'bg-gray-100 text-gray-700',
  Fallido: 'bg-red-100 text-red-800', Baja: 'bg-red-100 text-red-800', 'Por cobrar': 'bg-red-100 text-red-800',
  'Venció sin renovar': 'bg-amber-100 text-amber-800', 'Sin checar': 'bg-amber-100 text-amber-800', Pendiente: 'bg-amber-100 text-amber-800',
  Cancelado: 'bg-gray-100 text-gray-600', Cancelada: 'bg-gray-100 text-gray-600', 'No se paga': 'bg-gray-100 text-gray-600',
  Wellhub: 'bg-pink-100 text-pink-800', TotalPass: 'bg-blue-100 text-blue-800', Fitpass: 'bg-orange-100 text-orange-800',
}
export const Chip = ({ texto }: { texto: string }) =>
  <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-bold ${CHIP[texto] || 'bg-gray-100 text-gray-700'}`}>{texto}</span>

/** Entrada en cascada: cada bloque aparece un poco después del anterior */
export function Entrada({ i = 0, children, className }: { i?: number; children: ReactNode; className?: string }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      transition={{ ...SUAVE, delay: Math.min(i, 8) * 0.05 }}>
      {children}
    </motion.div>
  )
}

export function Encabezado({ titulo, descripcion, sucursal, cargando, onActualizar, onDescargar, descargando, puedeDescargar }: {
  titulo: string; descripcion: string; sucursal: string; cargando: boolean; onActualizar: () => void
  onDescargar: (f: 'xlsx' | 'csv') => void; descargando: '' | 'xlsx' | 'csv'; puedeDescargar: boolean
}) {
  return (
    <Entrada className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <Link href="/dashboard/reportes" prefetch={false} className="text-[13px] font-bold text-gray-500 transition hover:text-gray-900">← Reportes</Link>
        <h1 className="mt-1.5 text-[28px] font-black tracking-tight text-gray-900">{titulo}</h1>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-500">
          {descripcion} · {sucursal}
          <button onClick={onActualizar} title="Volver a calcular con lo más reciente"
            className="flex items-center gap-1 rounded-lg px-1.5 py-0.5 text-xs text-gray-400 transition hover:bg-gray-100 hover:text-gray-700">
            <RotateCw size={12} className={cargando ? 'animate-spin' : ''} /> Actualizar
          </button>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button disabled title="Llega en la fase 3: un resumen en palabras de este reporte"
          className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-[13px] font-bold text-gray-400">
          <Sparkles size={16} /> Explícame este reporte · pronto
        </button>
        <motion.button whileTap={{ scale: 0.97 }} onClick={() => onDescargar('csv')} disabled={!!descargando || !puedeDescargar}
          className="rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-[13px] font-bold text-gray-700 transition hover:border-gray-400 disabled:opacity-40">
          {descargando === 'csv' ? 'Preparando…' : 'CSV'}
        </motion.button>
        <motion.button whileTap={{ scale: 0.97 }} onClick={() => onDescargar('xlsx')} disabled={!!descargando || !puedeDescargar}
          className="flex items-center gap-2 rounded-xl px-4 py-2.5 text-[13px] font-bold text-white transition hover:brightness-125 disabled:opacity-40" style={{ background: NEGRO }}>
          {descargando === 'xlsx' ? <RefreshCw size={16} className="animate-spin" /> : <Download size={16} />}
          {descargando === 'xlsx' ? 'Preparando…' : 'Descargar Excel'}
        </motion.button>
      </div>
    </Entrada>
  )
}

/** Periodo: atajos con pastilla que se desliza + fechas a mano. Los filtros del reporte van en children. */
export function BarraFiltros({ id, atajo, desde, hasta, onAtajo, onDesde, onHasta, texto, onTexto, buscar, children }: {
  id: string; atajo: string | null; desde: string; hasta: string
  onAtajo: (v: string) => void; onDesde: (v: string) => void; onHasta: (v: string) => void
  texto: string; onTexto: (v: string) => void; buscar: string; children?: ReactNode
}) {
  return (
    <Entrada i={1} className="flex flex-wrap items-center gap-2 rounded-[18px] border border-gray-200 bg-white p-3">
      <div className="flex gap-0.5">
        {ATAJOS.map(a => (
          <button key={a.v} onClick={() => onAtajo(a.v)}
            className={`relative rounded-xl px-3 py-2 text-[13px] font-bold transition-colors ${atajo === a.v ? 'text-white' : 'text-gray-500 hover:text-gray-900'}`}>
            {atajo === a.v && <motion.span layoutId={`periodo-${id}`} className="absolute inset-0 rounded-xl" style={{ background: NEGRO }} transition={RESORTE} />}
            <span className="relative">{a.l}</span>
          </button>
        ))}
      </div>
      <label className={`flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-[13px] transition-colors ${atajo ? 'border-gray-200' : 'border-gray-900'}`}>
        <CalendarDays size={14} className="text-gray-400" />
        <span className="sr-only">Desde</span>
        <input type="date" value={desde} max={hoyMx()} onChange={e => onDesde(e.target.value)} className="bg-transparent text-[13px] font-semibold text-gray-800 outline-none" />
        <span className="text-gray-400">a</span>
        <span className="sr-only">Hasta</span>
        <input type="date" value={hasta} max={hoyMx()} onChange={e => onHasta(e.target.value)} className="bg-transparent text-[13px] font-semibold text-gray-800 outline-none" />
      </label>
      {children}
      <label className="ml-auto flex min-w-[220px] items-center gap-2 rounded-xl bg-gray-100 px-3 py-2 transition focus-within:bg-white focus-within:ring-1 focus-within:ring-gray-900">
        <Search size={14} className="text-gray-400" />
        <span className="sr-only">Buscar</span>
        <input value={texto} onChange={e => onTexto(e.target.value)} placeholder={buscar} className="w-full bg-transparent text-[13px] outline-none placeholder:text-gray-400" />
      </label>
    </Entrada>
  )
}

export function Filtro({ etiqueta, valor, opciones, onChange }: { etiqueta: string; valor: string; opciones: { v: string; l: string }[]; onChange: (v: string) => void }) {
  return (
    <label className={`relative flex items-center rounded-xl border text-[13px] transition-colors ${valor ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-700 hover:border-gray-400'}`}>
      <span className="sr-only">{etiqueta}</span>
      <select value={valor} onChange={e => onChange(e.target.value)} className="max-w-[220px] cursor-pointer appearance-none truncate bg-transparent py-2 pl-3 pr-7 font-semibold outline-none">
        <option value="" className="text-gray-900">{etiqueta}: todos</option>
        {opciones.map(o => <option key={o.v} value={o.v} className="text-gray-900">{etiqueta}: {o.l}</option>)}
      </select>
      <span className="pointer-events-none absolute right-2.5 text-[10px]">▾</span>
    </label>
  )
}

export function Aviso({ texto, onReintentar }: { texto: string; onReintentar?: () => void }) {
  return (
    <AnimatePresence>
      {texto && (
        <motion.p initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
          className="flex items-center gap-2 overflow-hidden rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <AlertTriangle size={15} /> {texto}
          {onReintentar && <button onClick={onReintentar} className="ml-auto font-bold underline">Reintentar</button>}
        </motion.p>
      )}
    </AnimatePresence>
  )
}

/** Tarjeta de número: el valor entra deslizando cada vez que cambia */
export function Tarjeta({ i, titulo, valor, pie, positivo, oscuro }: { i: number; titulo: string; valor: string; pie?: string; positivo?: boolean | null; oscuro?: boolean }) {
  return (
    <Entrada i={i + 2}>
      <motion.div whileHover={{ y: -2 }} transition={RESORTE}
        className={`h-full rounded-[18px] p-4 ${oscuro ? 'text-white' : 'border border-gray-200 bg-white'}`} style={oscuro ? { background: NEGRO } : undefined}>
        <p className={`text-xs ${oscuro ? 'text-white/60' : 'text-gray-500'}`}>{titulo}</p>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.p key={valor} initial={{ y: 8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: -8, opacity: 0 }} transition={SUAVE}
            className={`mt-1 text-[28px] font-extrabold tabular-nums tracking-tight ${oscuro ? '' : 'text-gray-900'}`}>{valor}</motion.p>
        </AnimatePresence>
        <p className={`mt-0.5 truncate text-xs ${positivo == null ? (oscuro ? 'text-white/60' : 'text-gray-500') : positivo ? 'font-bold text-green-700' : 'font-bold text-red-700'}`}>{pie || ' '}</p>
      </motion.div>
    </Entrada>
  )
}

/** Barras horizontales que crecen al aparecer */
export function Barras({ i, titulo, items, formato }: { i: number; titulo: string; items: { n: string; v: number; c?: number }[]; formato: 'pesos' | 'num' | 'pct' | 'estrellas' }) {
  const max = Math.max(...items.map(x => Number(x.v) || 0), 1)
  const tonos = ['#171B24', '#374151', '#4B5563', '#6B7280', '#9CA3AF', '#D1D5DB']
  const fmt = (v: number) => formato === 'pesos' ? pesosCorto(v) : formato === 'pct' ? `${v ?? 0}%`
    : formato === 'estrellas' ? `${Number(v || 0).toFixed(1)} ★` : Number(v || 0).toLocaleString('es-MX')
  return (
    <Entrada i={i + 6} className="flex flex-col gap-2.5 rounded-[18px] border border-gray-200 bg-white p-4">
      <h2 className="text-sm font-extrabold text-gray-900">{titulo}</h2>
      {!items.length && <p className="py-4 text-center text-xs text-gray-400">Sin datos en este periodo</p>}
      {items.map((g, j) => (
        <div key={g.n} className="space-y-1">
          <div className="flex justify-between gap-3 text-[13px]">
            <span className="truncate text-gray-700">{g.n}{g.c != null && formato !== 'num' && <span className="text-gray-400"> · {Number(g.c).toLocaleString('es-MX')}</span>}</span>
            <span className="shrink-0 font-bold tabular-nums">{fmt(g.v)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-100">
            <motion.div className="h-2 rounded-full" style={{ background: tonos[Math.min(j, tonos.length - 1)] }}
              initial={{ width: 0 }} animate={{ width: `${Math.max(1.5, (formato === 'pct' ? Math.min(100, g.v || 0) : formato === 'estrellas' ? (g.v || 0) / 5 * 100 : (g.v || 0) / max * 100))}%` }}
              transition={{ ...SUAVE, duration: 0.6, delay: 0.15 + j * 0.04 }} />
          </div>
        </div>
      ))}
    </Entrada>
  )
}

/** Fila de tabla que aparece en cascada (se vuelve a animar al cambiar de página) */
export function Fila({ i, children }: { i: number; children: ReactNode }) {
  return (
    <motion.tr initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: Math.min(i, 18) * 0.015 }}
      className="border-t border-gray-100 align-middle transition-colors hover:bg-gray-50/70">
      {children}
    </motion.tr>
  )
}

export function Paginacion({ offset, porPagina, total, onCambio, nota }: { offset: number; porPagina: number; total: number; onCambio: (o: number) => void; nota?: string }) {
  if (!total) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
      <span>{offset + 1}–{Math.min(offset + porPagina, total)} de {total.toLocaleString('es-MX')} · el Excel lleva todos{nota ? ` · ${nota}` : ''}</span>
      <div className="flex gap-1">
        <motion.button whileTap={{ scale: 0.95 }} onClick={() => onCambio(Math.max(0, offset - porPagina))} disabled={offset === 0}
          className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 font-bold text-gray-700 transition hover:border-gray-400 disabled:opacity-40">
          <ChevronLeft size={14} /> Anterior
        </motion.button>
        <motion.button whileTap={{ scale: 0.95 }} onClick={() => onCambio(offset + porPagina)} disabled={offset + porPagina >= total}
          className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 font-bold text-gray-700 transition hover:border-gray-400 disabled:opacity-40">
          Siguiente <ChevronRight size={14} />
        </motion.button>
      </div>
    </div>
  )
}

/** Periodo con atajos, fechas a mano y validación; el buscador espera a que dejes de escribir */
export function usePeriodo() {
  const inicial = ATAJOS[0].rango()
  const [atajo, setAtajo] = useState<string | null>('mes')
  const [desde, setDesde] = useState(inicial.desde)
  const [hasta, setHasta] = useState(inicial.hasta)
  const [texto, setTexto] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => { const t = setTimeout(() => setQ(texto), 350); return () => clearTimeout(t) }, [texto])
  const elegirAtajo = (v: string) => { const r = ATAJOS.find(a => a.v === v)!.rango(); setAtajo(v); setDesde(r.desde); setHasta(r.hasta) }
  const fechasMal = !desde || !hasta ? 'Elige las dos fechas' : hasta < desde ? 'La fecha final es antes de la inicial'
    : (Date.parse(hasta) - Date.parse(desde)) / 86400000 > 731 ? 'Máximo 2 años' : ''
  return {
    atajo, desde, hasta, texto, q, fechasMal, elegirAtajo, setTexto,
    setDesde: (v: string) => { setAtajo(null); setDesde(v) },
    setHasta: (v: string) => { setAtajo(null); setHasta(v) },
  }
}

/** Ignora respuestas viejas si cambiaste de filtro mientras cargaba */
export function useUltimo() {
  const r = useRef(0)
  return { nuevo: () => ++r.current, vigente: (id: number) => id === r.current }
}