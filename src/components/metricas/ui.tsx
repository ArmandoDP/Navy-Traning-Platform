'use client'
// src/components/metricas/ui.tsx — piezas compartidas de los tableros (Dashboard, Crecimiento, Operación, Finanzas).
// Regla: todo número que tenga una lista detrás se puede tocar (se subraya al pasar el mouse y abre el panel).
import { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { ChevronRight } from 'lucide-react'
import type { Semaforo, Variacion } from '@/lib/metricas'

export const NEGRO = '#171B24'
const COLOR_SEM: Record<string, string> = { verde: '#16a34a', amarillo: '#f59e0b', rojo: '#dc2626' }
const TEXTO_SEM: Record<string, string> = { verde: 'En meta', amarillo: 'Vigilar', rojo: 'Fuera de meta' }

/** Tarjeta blanca con título y "Ver …" opcional */
export function Caja({ titulo, accion, onAccion, children, className = '' }: {
  titulo: string; accion?: string; onAccion?: () => void; children: ReactNode; className?: string
}) {
  return (
    <section className={`rounded-[20px] border border-gray-200 bg-white p-5 ${className}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h3 className="text-[15px] font-black text-gray-900">{titulo}</h3>
        {accion && (onAccion
          ? <button onClick={onAccion} className="flex items-center gap-0.5 text-xs font-bold text-gray-500 transition hover:text-gray-900">{accion}<ChevronRight size={14} /></button>
          : <span className="text-xs font-semibold text-gray-400">{accion}</span>)}
      </div>
      {children}
    </section>
  )
}

/** Uno de los números grandes de arriba. Si trae onClick, se puede tocar para ver la lista. */
export function Kpi({ titulo, valor, detalle, oscuro, onClick, orden = 0 }: {
  titulo: string; valor: ReactNode; detalle?: ReactNode; oscuro?: boolean; onClick?: () => void; orden?: number
}) {
  const Tag: any = onClick ? motion.button : motion.div
  return (
    <Tag onClick={onClick}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 24, delay: orden * 0.05 }}
      className={`group rounded-[20px] border p-5 text-left transition ${oscuro ? 'border-[#171B24] bg-[#171B24] text-white' : 'border-gray-200 bg-white'} ${onClick ? 'cursor-pointer hover:-translate-y-0.5 hover:shadow-lg' : ''}`}>
      <p className={`flex items-center justify-between text-[11px] font-extrabold uppercase tracking-wide ${oscuro ? 'text-white/55' : 'text-gray-500'}`}>
        {titulo}
        {onClick && <ChevronRight size={14} className="opacity-0 transition group-hover:opacity-100" />}
      </p>
      <p className={`mt-2 text-[30px] font-black leading-none tracking-tight tabular-nums ${onClick ? 'decoration-2 underline-offset-4 group-hover:underline' : ''}`}>{valor}</p>
      {detalle && <div className={`mt-2 text-xs ${oscuro ? 'text-white/60' : 'text-gray-500'}`}>{detalle}</div>}
    </Tag>
  )
}

/** ▲ 8% / ▼ 3 pts / Nuevo. `bueno` = si subir es bueno (ingresos) o malo (churn). */
export function Delta({ v, bueno = 'subir', oscuro }: { v?: Variacion; bueno?: 'subir' | 'bajar'; oscuro?: boolean }) {
  if (!v || v.tipo === 'sin_dato') return null
  if (v.tipo === 'nuevo') return <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[11px] font-extrabold text-indigo-700">Nuevo</span>
  const valor = v.valor
  if (valor === 0) return <span className="font-bold text-gray-400">= igual</span>
  const sube = valor > 0
  const positivo = bueno === 'subir' ? sube : !sube
  const color = positivo ? (oscuro ? 'text-emerald-400' : 'text-emerald-600') : (oscuro ? 'text-rose-400' : 'text-rose-600')
  const n = Math.abs(valor).toLocaleString('es-MX', { maximumFractionDigits: 1 })
  const txt = v.tipo === 'pct' ? `${n}%` : v.tipo === 'puntos' ? `${n} pts` : n
  return <span className={`font-extrabold ${color}`}>{sube ? '▲' : '▼'} {txt}</span>
}

/** Puntito del semáforo con su texto al pasar el mouse (nunca solo color: va junto al número). */
export function Punto({ s }: { s: Semaforo }) {
  if (!s) return null
  return <span title={TEXTO_SEM[s]} aria-label={TEXTO_SEM[s]} className="mr-1.5 inline-block h-2 w-2 shrink-0 rounded-full align-middle" style={{ background: COLOR_SEM[s] }} />
}

export function LeyendaSemaforo() {
  return (
    <span className="flex items-center gap-3 text-[11px] font-semibold text-gray-400">
      {(['verde', 'amarillo', 'rojo'] as const).map(s => <span key={s} className="flex items-center"><Punto s={s} />{TEXTO_SEM[s]}</span>)}
    </span>
  )
}

/** Un número que se puede tocar dentro de una tarjeta (abre la lista que hay detrás). */
export function Tocable({ onClick, children, className = '' }: { onClick?: () => void; children: ReactNode; className?: string }) {
  if (!onClick) return <span className={className}>{children}</span>
  return (
    <button onClick={onClick} className={`group text-left transition ${className}`}>
      <span className="decoration-2 underline-offset-4 group-hover:underline">{children}</span>
    </button>
  )
}

/** Barra horizontal con nombre a la izquierda y número a la derecha (canales, embudo). */
export function BarraFila({ nombre, valor, pct, color = NEGRO, onClick }: {
  nombre: string; valor: ReactNode; pct: number; color?: string; onClick?: () => void
}) {
  const Tag: any = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`group flex w-full items-center gap-3 rounded-lg py-1.5 text-left text-[13px] ${onClick ? 'cursor-pointer' : ''}`}>
      <span className={`w-28 shrink-0 truncate text-gray-700 ${onClick ? 'decoration-2 underline-offset-4 group-hover:underline' : ''}`}>{nombre}</span>
      <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100">
        <motion.span className="block h-full rounded-full" style={{ background: color }}
          initial={{ width: 0 }} animate={{ width: `${Math.max(pct > 0 ? 1.5 : 0, Math.min(100, pct))}%` }} transition={{ duration: 0.6, ease: 'easeOut' }} />
      </span>
      <b className="w-16 shrink-0 text-right tabular-nums text-gray-900">{valor}</b>
    </Tag>
  )
}

/** Cuadrito con número dentro de una tarjeta (Clientes: nuevos, regresaron…) */
export function Mini({ titulo, valor, color, onClick }: { titulo: string; valor: ReactNode; color?: string; onClick?: () => void }) {
  const Tag: any = onClick ? 'button' : 'div'
  return (
    <Tag onClick={onClick} className={`group rounded-2xl bg-gray-50 p-3.5 text-left transition ${onClick ? 'hover:bg-gray-100' : ''}`}>
      <p className="text-[11px] font-bold text-gray-500">{titulo}</p>
      <p className={`mt-1 text-[22px] font-black tabular-nums ${onClick ? 'decoration-2 underline-offset-4 group-hover:underline' : ''}`} style={color ? { color } : undefined}>{valor}</p>
    </Tag>
  )
}
