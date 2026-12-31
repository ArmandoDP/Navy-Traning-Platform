'use client'
// src/components/reportes/calificaciones/comun.tsx — datos y piezas compartidas de la pantalla de Calificaciones
// (panel general y detalle del coach): llamadas al backend, estrellas exactas, tarjetas de baja y de comentario.
import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Check, MessageCircle, RotateCcw, User } from 'lucide-react'
import { backend } from '@/lib/backend'

export const NEGRO = '#171B24'

// ── Tipos ─────────────────────────────────────────────────────────────────────
export interface Calif {
  id: string; rating: number; comentario: string | null; fecha: string
  cliente_id: string | null; cliente: string; telefono?: string | null
  staff_id?: string | null; coach?: string | null
  clase: string | null; tipo?: string | null; clase_fecha?: string | null; sucursal: string | null
  atendida_at?: string | null; atendio?: string | null; nota?: string | null
}
export interface CoachFila {
  id: string; nombre: string; foto: string | null; sucursal: string | null
  promedio: number; total: number; comentarios: number; bajas: number; dist: number[]; pos: number | null
}
export interface Panel {
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  resumen: { promedio: number | null; total: number; coaches: number; comentarios: number; bajas: number
             bajas_sin_atender: number; dist: number[]; ant_promedio: number | null; ant_total: number }
  coaches: CoachFila[]; bajas: Calif[]; comentarios: Calif[]
  tipos: TipoProm[]                                   // promedio de Navy por tipo de clase
  coach_tipo: { staff_id: string; tipo: string; promedio: number; total: number; bajas: number }[]
}
export interface TipoProm { tipo: string; promedio: number; total: number }
export interface DetalleCoach {
  coach: { id: string; nombre: string; foto: string | null; sucursal: string | null; clases: string | null } | null
  resumen: { promedio: number | null; total: number; comentarios: number; bajas: number; bajas_sin_atender: number
             dist: number[]; navy: number | null; pos: number | null; de: number }
  por_clase: { clase: string; promedio: number; total: number; bajas: number; navy: number | null }[]   // por tipo de clase
  tendencia: { semana: string; promedio: number; total: number }[]
  resenas: Calif[]
}
export interface FiltroPanel { desde: string; hasta: string; sucursalId: string | null }

// ── Backend ───────────────────────────────────────────────────────────────────
const qs = (f: FiltroPanel, fresco = false) => new URLSearchParams(Object.entries({
  desde: f.desde, hasta: f.hasta, sucursal_id: f.sucursalId || '', fresco: fresco ? 'true' : '',
}).filter(([, v]) => v)).toString()

export const pedirPanel = (f: FiltroPanel, fresco = false) =>
  backend<Panel>(`/reportes/calificaciones/panel?${qs(f, fresco)}`)
export const pedirCoach = (id: string, f: FiltroPanel, fresco = false) =>
  backend<DetalleCoach>(`/reportes/calificaciones/coach/${id}?${qs(f, fresco)}`)
export const atender = (id: string, nota: string, deshacer = false) =>
  backend<{ ok: boolean; atendida_at: string | null; atendio: string | null; nota: string | null }>(
    `/reportes/calificaciones/${id}/atender`, { method: 'POST', body: { nota, deshacer } })

// ── Formatos ──────────────────────────────────────────────────────────────────
/** Promedio de calificación, siempre con 2 decimales ("4.94", "5.00") */
export const calif = (v: number | null | undefined) => v == null ? '—' : (Math.round(Number(v) * 100) / 100).toFixed(2)

/** Barras de calificación: arrancan en 4.5 (casi todo está entre 4.8 y 5; desde 0 se verían todas iguales) */
export const ESCALA_MIN = 4.5
export const anchoCalif = (v: number | null | undefined) =>
  v == null ? 0 : Math.max(3, Math.min(100, ((Number(v) - ESCALA_MIN) / (5 - ESCALA_MIN)) * 100))

export function haceCuanto(iso: string) {
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000)
  if (min < 1) return 'ahora'
  if (min < 60) return `hace ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `hace ${h} h`
  const d = Math.round(h / 24)
  if (d === 1) return 'ayer'
  if (d < 7) return `hace ${d} días`
  return new Date(iso).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' }).replace('.', '')
}
export const claseTexto = (c: Calif) => {
  if (!c.clase) return c.sucursal || ''
  const hora = c.clase_fecha ? new Date(c.clase_fecha).toLocaleString('es-MX', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Mexico_City' }).replace('.', '') : ''
  return [c.clase, hora, c.sucursal].filter(Boolean).join(' · ')
}
export const waLink = (tel?: string | null) => {
  const d = (tel || '').replace(/\D/g, '').slice(-10)
  return d.length === 10 ? `https://wa.me/52${d}` : null
}
export const iniciales = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase()

// ── Piezas ────────────────────────────────────────────────────────────────────
/** Estrellas rellenas según el valor exacto (4.94 = casi 5 llenas) */
export function Estrellas({ v, size = 14 }: { v: number | null | undefined; size?: number }) {
  const val = Math.min(5, Math.max(0, Number(v) || 0))
  return (
    <span className="relative inline-block whitespace-nowrap leading-none tracking-[-1px]" style={{ fontSize: size }} aria-label={`${calif(val)} de 5`}>
      <span className="text-gray-200">★★★★★</span>
      <span className="absolute inset-y-0 left-0 overflow-hidden text-amber-400" style={{ width: `${(val / 5) * 100}%` }}>★★★★★</span>
    </span>
  )
}

export function Avatar({ nombre, foto, size = 40, claro }: { nombre: string; foto?: string | null; size?: number; claro?: boolean }) {
  if (foto) return <img src={foto} alt="" className="shrink-0 rounded-xl object-cover" style={{ width: size, height: size }} />
  return (
    <span className={`grid shrink-0 place-items-center rounded-xl font-extrabold ${claro ? 'bg-white/10 text-white' : 'text-white'}`}
      style={{ width: size, height: size, fontSize: size * 0.34, background: claro ? undefined : NEGRO }}>
      {iniciales(nombre) || '?'}
    </span>
  )
}

/** Barrita apilada 5★ / 4★ / 3★ / bajas */
export function MiniDist({ dist }: { dist: number[] }) {
  const total = dist.reduce((a, b) => a + Number(b), 0) || 1
  const partes: [number, string][] = [[dist[4], NEGRO], [dist[3], '#9CA3AF'], [dist[2], '#FBBF24'], [dist[1] + dist[0], '#DC2626']]
  return (
    <span className="flex h-2 gap-px overflow-hidden rounded-full bg-gray-100">
      {partes.filter(([n]) => n > 0).map(([n, c], i) => <span key={i} className="block h-full" style={{ width: `${(n / total) * 100}%`, background: c }} />)}
    </span>
  )
}

/** Barras de 5★ a 1★ (clic para filtrar, si se pasa onElegir) */
export function Distribucion({ dist, oscuro, activo, onElegir }: {
  dist: number[]; oscuro?: boolean; activo?: number | null; onElegir?: (e: number | null) => void
}) {
  const total = dist.reduce((a, b) => a + Number(b), 0)
  return (
    <div className="space-y-1">
      {[5, 4, 3, 2, 1].map((e, j) => {
        const n = Number(dist[e - 1] || 0)
        const pct = total ? (n / total) * 100 : 0
        const color = e <= 2 ? '#F87171' : e === 3 ? '#FBBF24' : oscuro ? '#fff' : NEGRO
        const apagado = activo != null && activo !== e
        const Tag = onElegir ? 'button' : 'div'
        return (
          <Tag key={e} {...(onElegir ? { onClick: () => onElegir(activo === e ? null : e), type: 'button' as const } : {})}
            className={`flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1 text-[13px] transition ${onElegir ? (oscuro ? 'hover:bg-white/5' : 'hover:bg-gray-50') : ''} ${apagado ? 'opacity-35' : ''}`}>
            <span className={`w-6 shrink-0 text-left font-bold ${oscuro ? 'text-white/70' : 'text-gray-500'}`}>{e}★</span>
            <span className={`h-2 flex-1 overflow-hidden rounded-full ${oscuro ? 'bg-white/10' : 'bg-gray-100'}`}>
              <motion.span className="block h-2 rounded-full" style={{ background: color }}
                initial={{ width: 0 }} animate={{ width: `${n ? Math.max(pct, 1.2) : 0}%` }}
                transition={{ duration: 0.6, delay: 0.1 + j * 0.05, ease: [0.22, 1, 0.36, 1] }} />
            </span>
            <span className={`w-[92px] shrink-0 text-right tabular-nums ${oscuro ? 'text-white/75' : 'text-gray-500'}`}>
              {n.toLocaleString('es-MX')} · {pct < 10 && pct > 0 ? pct.toFixed(1) : Math.round(pct)}%
            </span>
          </Tag>
        )
      })}
    </div>
  )
}

/** Calificación baja (1 o 2★) con WhatsApp, ficha del cliente y "Marcar atendida" (con nota opcional) */
export function TarjetaBaja({ c, mostrarCoach = true, onCliente, onCambio, compacta }: {
  c: Calif; mostrarCoach?: boolean; compacta?: boolean
  onCliente?: (id: string) => void; onCambio?: (c: Calif) => void
}) {
  const [abierta, setAbierta] = useState(false)
  const [nota, setNota] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const wa = waLink(c.telefono)
  const atendida = !!c.atendida_at

  const guardar = async (deshacer = false) => {
    setGuardando(true); setError('')
    try {
      const r = await atender(c.id, nota, deshacer)
      onCambio?.({ ...c, atendida_at: r.atendida_at, atendio: r.atendio, nota: r.nota })
      setAbierta(false); setNota('')
    } catch (e: any) { setError(e.message || 'No se pudo guardar.') }
    finally { setGuardando(false) }
  }

  return (
    <div className={`rounded-2xl border p-4 transition-colors ${atendida ? 'border-gray-200 bg-white' : 'border-red-200 bg-red-50/60'} ${compacta ? '' : ''}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-extrabold text-red-800">{c.rating} ★</span>
            {c.cliente_id && onCliente
              ? <button onClick={() => onCliente(c.cliente_id!)} className="truncate text-[13px] font-extrabold text-gray-900 hover:underline">{c.cliente}</button>
              : <span className="truncate text-[13px] font-extrabold text-gray-900">{c.cliente}</span>}
            {mostrarCoach && c.coach && <span className="truncate text-xs text-gray-500">→ {c.coach}</span>}
          </div>
          <p className="mt-0.5 truncate text-xs text-gray-500">{claseTexto(c)}</p>
        </div>
        <span className="shrink-0 text-xs text-gray-400">{haceCuanto(c.fecha)}</span>
      </div>

      {c.comentario
        ? <p className="mt-2 text-[13px] leading-relaxed text-gray-700">“{c.comentario}”</p>
        : <p className="mt-2 text-[13px] italic text-gray-400">Sin comentario</p>}

      {atendida ? (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-xl bg-green-50 px-3 py-2 text-xs text-green-800">
          <span className="flex items-start gap-1.5">
            <Check size={14} className="mt-px shrink-0" />
            <span>Atendida{c.atendio ? ` por ${c.atendio}` : ''} · {haceCuanto(c.atendida_at!)}{c.nota && <span className="block text-green-700/80">“{c.nota}”</span>}</span>
          </span>
          <button onClick={() => guardar(true)} disabled={guardando} title="Regresar a pendiente"
            className="flex shrink-0 items-center gap-1 font-bold text-green-800/70 hover:text-green-900 disabled:opacity-50">
            <RotateCcw size={12} /> Deshacer
          </button>
        </div>
      ) : (
        <>
          <AnimatePresence initial={false}>
            {abierta && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <textarea value={nota} onChange={e => setNota(e.target.value)} rows={2} maxLength={500} autoFocus
                  placeholder="¿Qué se hizo? (opcional) · ej. Le escribimos y le dimos una clase de cortesía"
                  className="mt-3 w-full resize-none rounded-xl border border-gray-200 bg-white px-3 py-2 text-[13px] outline-none focus:border-gray-900" />
              </motion.div>
            )}
          </AnimatePresence>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {wa && <a href={wa} target="_blank" rel="noreferrer"
              className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-bold text-gray-700 transition hover:border-gray-400">
              <MessageCircle size={13} /> WhatsApp</a>}
            {c.cliente_id && onCliente && <button onClick={() => onCliente(c.cliente_id!)}
              className="flex items-center gap-1.5 rounded-xl border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-bold text-gray-700 transition hover:border-gray-400">
              <User size={13} /> Ver cliente</button>}
            <div className="ml-auto flex gap-2">
              {abierta && <button onClick={() => { setAbierta(false); setNota('') }} className="rounded-xl px-2.5 py-1.5 text-xs font-bold text-gray-500 hover:text-gray-900">Cancelar</button>}
              <button onClick={() => abierta ? guardar() : setAbierta(true)} disabled={guardando}
                className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold text-white transition hover:brightness-125 disabled:opacity-50" style={{ background: NEGRO }}>
                <Check size={13} /> {guardando ? 'Guardando…' : abierta ? 'Guardar' : 'Marcar atendida'}
              </button>
            </div>
          </div>
        </>
      )}
      {error && <p className="mt-2 text-xs font-bold text-red-700">{error}</p>}
    </div>
  )
}

/** Comentario de un cliente */
export function TarjetaComentario({ c, mostrarCoach = true, onCoach }: { c: Calif; mostrarCoach?: boolean; onCoach?: (id: string) => void }) {
  return (
    <div className="border-t border-gray-100 py-3 first:border-t-0">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <Estrellas v={c.rating} size={12} />
          <span className="truncate text-[13px] font-bold text-gray-900">{c.cliente}</span>
          {mostrarCoach && c.coach && (c.staff_id && onCoach
            ? <button onClick={() => onCoach(c.staff_id!)} className="truncate text-xs text-gray-500 hover:text-gray-900 hover:underline">→ {c.coach}</button>
            : <span className="truncate text-xs text-gray-500">→ {c.coach}</span>)}
        </div>
        <span className="shrink-0 text-xs text-gray-400">{haceCuanto(c.fecha)}</span>
      </div>
      <p className="mt-1 text-[13px] leading-relaxed text-gray-700">“{c.comentario}”</p>
      {!mostrarCoach && c.clase && <p className="mt-0.5 text-[11px] text-gray-400">{claseTexto(c)}</p>}
    </div>
  )
}