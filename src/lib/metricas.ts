// src/lib/metricas.ts — llamadas a /metricas del backend y formatos de números y fechas para los tableros.
// Todos los números salen del backend (metricas.sql): aquí NO se calcula nada, solo se muestra.
import { backend } from '@/lib/backend'

// Un periodo de los botones, o fechas a mano: 'r:2026-11-01:2026-11-30'
export type PeriodoFijo = 'hoy' | '7d' | '30d' | 'mes' | 'mes_anterior' | '3m' | 'anio'
export type Periodo = PeriodoFijo | `r:${string}`

export const esRango = (p: Periodo) => p.startsWith('r:')
export const aRango = (desde: string, hasta: string): Periodo => `r:${desde}:${hasta}`
export const deRango = (p: Periodo) => { const [, desde = '', hasta = ''] = p.split(':'); return { desde, hasta } }
/** Lo que se manda al backend: ?periodo=mes  o  ?desde=…&hasta=… */
const periodoQs = (p: Periodo): Record<string, string> => esRango(p) ? deRango(p) : { periodo: p }

export const PERIODOS: { v: PeriodoFijo; l: string }[] = [
  { v: 'hoy', l: 'Hoy' },
  { v: '7d', l: '7 días' },
  { v: '30d', l: '30 días' },
  { v: 'mes', l: 'Este mes' },
  { v: 'mes_anterior', l: 'Mes anterior' },
  { v: '3m', l: '3 meses' },
  { v: 'anio', l: 'Este año' },
]

// Id "imposible" que pone SucursalContext a quien no tiene sucursales: con él no se pide nada
export const NINGUNA = '00000000-0000-0000-0000-000000000000'

export type Semaforo = 'verde' | 'amarillo' | 'rojo' | null
export type Variacion =
  | { tipo: 'pct'; valor: number }
  | { tipo: 'cantidad'; valor: number }
  | { tipo: 'puntos'; valor: number }
  | { tipo: 'nuevo' }
  | { tipo: 'sin_dato' }

export interface Resumen {
  ingresos: number; ingresos_membresias: number; ingresos_galley: number; ingresos_ant: number
  miembros: number; miembros_ant: number; nuevos: number; regresaron: number; bajas: number
  churn: number | null; ocupacion: number | null; ocupacion_ant: number | null; no_show: number | null
  nomina: number; nomina_coaches: number; nomina_fijos: number; nomina_incompleta: boolean; nomina_pct: number | null
  muestras: number; muestras_llegaron: number; muestras_compraron: number; conversion: number | null
  semaforo: Record<'churn' | 'ocupacion' | 'conversion' | 'nomina_pct' | 'no_show', Semaforo>
  variacion: { ingresos: Variacion; miembros: Variacion; ocupacion: Variacion }
}

export interface Dashboard {
  generado: string
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string; agrupado: 'day' | 'week' | 'month' }
  resumen: Resumen
  serie: { inicio: string; ingresos: number; nomina: number }[]
  canales: { canal: string; visitas: number }[]
  clientes: { en_pausa: number; automatica_pct: number | null; retencion_90: number | null; semaforo_retencion: Semaforo }
  por_atender: { riesgo: number; vencen: number; clases_vacias: number; pagos_fallidos: number }
  muestras_dias: number | null
  muestras_siguen: number
  sucursales: (Resumen & { id: string; nombre: string; color: string | null })[]
}

export interface Crecimiento {
  generado: string
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  resumen: Resumen
  nuevos_ant: number
  conversion_ant: number | null
  retencion: { mes: string; entraron: number; siguen: number; pct: number | null; semaforo: Semaforo }
  renovacion: { vencieron: number; renovaron: number; pct: number | null; variacion: Variacion }
  semaforos: { churn: Semaforo; conversion: Semaforo }
  variaciones: { nuevos: Variacion; conversion: Variacion }
  cohortes: { mes: string; entraron: number; celdas: { n: number; siguen: number; pct: number | null }[] }[]
  antiguedad_bajas: { grupo: string; orden: number; bajas: number }[]
  muestras_sucursales: { sucursal_id: string | null; sucursal: string | null; color: string | null; muestras: number; llegaron: number;
                         compraron: number; conversion: number | null; dias: number | null; semaforo: Semaforo }[]
  paquetes: { paquete_id: string | null; paquete: string; vendidos: number; ingreso: number; vencieron: number | null; renovaron: number | null }[]
}

export interface Operacion {
  generado: string
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  kpis: {
    ocupacion: number | null; ocupacion_ant: number | null; semaforo_ocupacion: Semaforo; var_ocupacion: Variacion
    no_show: number | null; semaforo_no_show: Semaforo; var_no_show: Variacion
    clases: number; canceladas: number; llenas: number; vacias: number
    costo_clase: number | null; costo_asistente: number | null
    checaron: number | null; clases_coach: number; sin_checar: number; semaforo_checaron: Semaforo
  }
  mapa: { dia: number; hora: number; clases: number; ocupacion: number }[]           // dia: 1 = lunes … 7 = domingo
  rooms: { sucursal: string; room: string; cupo: number; clases: number; ocupacion: number | null; canales: Record<string, number> }[]
  clases_nombre: { nombre: string; clases: number; promedio: number; ocupacion: number | null; no_show: number | null }[]
  flojos: { dia: number; hora: string; nombre: string; sucursal: string; veces: number; ocupacion: number }[]
  coaches: { coach_id: string; nombre: string; nivel: string | null; clases: number; promedio: number; ocupacion: number | null;
             costo_asistente: number | null; checo: number | null; rating: number | null }[]
}

export interface Finanzas {
  generado: string
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string; agrupado: 'day' | 'week' | 'month' }
  kpis: {
    ingresos: number; var_ingresos: Variacion; membresias: number; galley: number
    nomina: number; nomina_pct: number | null; semaforo_nomina: Semaforo; nomina_incompleta: boolean
    comisiones: number; costo_galley: number
    resultado: number; var_resultado: Variacion; margen: number | null; semaforo_margen: Semaforo
    ticket: number | null; pagos: number
    proximos_30: number; proximos_auto: number
  }
  serie: { inicio: string; ingresos: number; nomina: number }[]
  origen: { nombre: string; monto: number }[]
  metodos: { metodo: string; pagos: number; monto: number; comision: number }[]
  sucursales: { id: string; nombre: string; color: string | null; ingresos: number; nomina: number; comisiones: number;
                costo_galley: number; resultado: number; margen: number | null; semaforo: Semaforo; incompleta: boolean }[]
  galley: { ventas: number; tickets: number; costo: number; margen: number | null; pendientes: number; pendientes_monto: number;
            top: { producto: string; piezas: number; monto: number }[] }
  fallidos: { fallaron: number; monto: number; recuperados: number; recuperado_monto: number }
  proximos: { inicio: string; automatico: number; vencen: number }[]
}

export type Lista =
  | 'miembros' | 'nuevos' | 'regresaron' | 'bajas' | 'riesgo' | 'vencen'
  | 'clases_vacias' | 'pagos_fallidos' | 'muestras' | 'visitas' | 'ingresos'
  | 'cohorte' | 'renovaciones' | 'paquete'
  | 'clases' | 'no_show' | 'coach' | 'sin_checar'
  | 'pagos_metodo' | 'galley_pendientes' | 'proximos_cobros'

export interface PedidoDetalle {
  lista: Lista
  extra?: string           // muestras: agendadas | llegaron | compraron · visitas: canal
  desde?: string           // fechas propias (p. ej. pagos fallidos: últimos 7 días)
  hasta?: string
  filtro?: string          // filtro que se abre ya marcado en el panel
  titulo?: string          // título propio (p. ej. el nombre del paquete)
}

const qs = (o: Record<string, string | null | undefined>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '') as [string, string][]).toString()

export const pedirDashboard = (periodo: Periodo, sucursalId: string | null, fresco = false) =>
  backend<Dashboard>(`/metricas/dashboard?${qs({ ...periodoQs(periodo), sucursal_id: sucursalId, fresco: fresco ? 'true' : null })}`)

export const pedirCrecimiento = (periodo: Periodo, sucursalId: string | null, fresco = false) =>
  backend<Crecimiento>(`/metricas/crecimiento?${qs({ ...periodoQs(periodo), sucursal_id: sucursalId, fresco: fresco ? 'true' : null })}`)

export const pedirOperacion = (periodo: Periodo, sucursalId: string | null, fresco = false) =>
  backend<Operacion>(`/metricas/operacion?${qs({ ...periodoQs(periodo), sucursal_id: sucursalId, fresco: fresco ? 'true' : null })}`)

export const pedirFinanzas = (periodo: Periodo, sucursalId: string | null, fresco = false) =>
  backend<Finanzas>(`/metricas/finanzas?${qs({ ...periodoQs(periodo), sucursal_id: sucursalId, fresco: fresco ? 'true' : null })}`)

export const pedirDetalle = (p: PedidoDetalle, periodo: Periodo, sucursalId: string | null) =>
  backend<{ titulo: string; total: number; filas: any[]; desde: string; hasta: string }>(
    `/metricas/detalle/${p.lista}?${qs({ ...periodoQs(periodo), sucursal_id: sucursalId, extra: p.extra,
                                       ...(p.desde && p.hasta ? { desde: p.desde, hasta: p.hasta } : {}) })}`)

// ── Formatos ─────────────────────────────────────────────────────────────────────────────────
const TZ = 'America/Mexico_City'

export const dinero = (n: number | null | undefined) => {
  const v = Number(n || 0)
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  if (Math.abs(v) >= 10_000) return `$${Math.round(v / 1000).toLocaleString('es-MX')}k`
  return `$${Math.round(v).toLocaleString('es-MX')}`
}
export const dineroExacto = (n: number | null | undefined) =>
  `$${Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`
export const numero = (n: number | null | undefined) => Number(n || 0).toLocaleString('es-MX')
export const pct = (n: number | null | undefined) => (n == null ? '—' : `${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 1 })}%`)

// Fechas "YYYY-MM-DD" (sin hora) se leen a mediodía para que no se recorran por zona horaria
const aFecha = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00` : s)

export const fechaCorta = (s?: string | null) =>
  s ? aFecha(s).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: TZ }).replace('.', '') : '—'

export const fechaHora = (s?: string | null) =>
  s ? aFecha(s).toLocaleString('es-MX', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: TZ }).replace(/\./g, '') : '—'

export const hora = (s?: string | null) =>
  s ? aFecha(s).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', timeZone: TZ }) : '—'

/** "1 – 30 nov" · "28 oct – 3 nov" · "2 dic" */
export function rango(desde: string, hasta: string) {
  const a = aFecha(desde), b = aFecha(hasta)
  const mes = (d: Date) => d.toLocaleDateString('es-MX', { month: 'short', timeZone: TZ }).replace('.', '')
  if (desde === hasta) return `${b.getDate()} ${mes(b)}`
  if (a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return `${a.getDate()} – ${b.getDate()} ${mes(b)}`
  const anio = a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ''
  return `${a.getDate()} ${mes(a)}${anio} – ${b.getDate()} ${mes(b)}${anio ? ` ${b.getFullYear()}` : ''}`
}

export function hace(iso?: string) {
  if (!iso) return ''
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000))
  return min < 1 ? 'hace un momento' : min === 1 ? 'hace 1 min' : min < 60 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`
}

/** "2026-08-01" → "Ago" (o "Ago 2025" si no es de este año) */
export function mesCorto(s: string) {
  const d = aFecha(s)
  const m = d.toLocaleDateString('es-MX', { month: 'short', timeZone: TZ }).replace('.', '')
  const M = m.charAt(0).toUpperCase() + m.slice(1)
  return d.getFullYear() === new Date().getFullYear() ? M : `${M} ${d.getFullYear()}`
}
/** "2026-08-01" → "agosto" */
export const mesLargo = (s: string) => aFecha(s).toLocaleDateString('es-MX', { month: 'long', timeZone: TZ })

export const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export const iniciales = (nombre?: string | null) =>
  (nombre || '?').trim().split(/\s+/).slice(0, 2).map(p => p[0]?.toUpperCase() || '').join('') || '?'

// Colores de marca por canal (los mismos del detalle de clase)
export const COLOR_CANAL: Record<string, string> = {
  'Navy': '#171B24', 'Wellhub': '#E5197A', 'TotalPass': '#2563EB', 'Fitpass': '#F97316', 'Clase muestra': '#8B5CF6',
}
export const NOMBRE_CANAL: Record<string, string> = { 'Navy': 'Miembros Navy' }