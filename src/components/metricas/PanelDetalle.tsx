'use client'
// src/components/metricas/PanelDetalle.tsx — la lista que hay detrás de cada número de los tableros.
// Un solo panel para todas las listas: cada lista solo define qué se ve en cada renglón (CONFIG abajo).
// Usa la misma definición que el número (backend /metricas/detalle): el 23 de la tarjeta = los 23 de aquí.
import { useEffect, useMemo, useState, ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Search, Download, ChevronRight, AlertCircle } from 'lucide-react'
import * as XLSX from 'xlsx'
import { ColumnaExcel, descargarExcelNavy, TipoDato, HojaExcel } from '@/lib/excelNavy'
import DrawerCliente from '@/components/clientes/drawer/DrawerCliente'
import DrawerDetalleClase from '@/components/clases/DrawerDetalleClase'
import {
  pedirDetalle, PedidoDetalle, Periodo, Lista, dineroExacto, fechaCorta, fechaHora, iniciales,
  COLOR_CANAL, NOMBRE_CANAL, rango,
} from '@/lib/metricas'

const NEGRO = '#171B24'
const MAX_FILAS = 300   // se muestran 300; el Excel lleva todas

type F = Record<string, any>
type Badge = { texto: string; color: string } | null
interface Config {
  titulo: string
  descripcion: string
  nombre?: (f: F) => string
  linea1: (f: F) => ReactNode
  linea2?: (f: F) => ReactNode
  badge?: (f: F) => Badge
  derecha?: (f: F) => ReactNode
  filtros?: { label: string; fn: (f: F) => boolean }[]
  abrir?: 'cliente' | 'clase'
  excel: (f: F) => Record<string, any>
  pie?: (filas: F[]) => ReactNode
}

const ROJO = '#dc2626', AMBAR = '#d97706', VERDE = '#16a34a', GRIS = '#6b7280'
const sep = (...xs: (string | null | undefined | false)[]) => xs.filter(Boolean).join(' · ')
const dias = (n?: number | null) => n == null ? '' : n === 0 ? 'hoy' : n === 1 ? 'mañana' : `en ${n} días`

const CONFIG: Record<Lista, Config> = {
  miembros: {
    titulo: 'Miembros activos', descripcion: 'Clientes con una membresía vigente (sin plataformas ni staff).',
    linea1: f => sep(f.sucursal, f.plan),
    linea2: f => sep(f.vence ? `Vence el ${fechaCorta(f.vence)}` : 'Sin fecha de vencimiento', f.automatica && 'cobro automático'),
    badge: f => f.estatus === 'Pausada' ? { texto: 'En pausa', color: AMBAR } : null,
    filtros: [
      { label: 'Cobro automático', fn: f => !!f.automatica },
      { label: 'Sin cobro automático', fn: f => !f.automatica },
      { label: 'En pausa', fn: f => f.estatus === 'Pausada' },
    ],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, Vence: f.vence || '', 'Cobro automático': f.automatica ? 'Sí' : 'No', Estatus: f.estatus }),
  },
  nuevos: {
    titulo: 'Clientes nuevos', descripcion: 'Compraron su primer plan en el periodo.',
    linea1: f => sep(f.sucursal, f.plan), linea2: f => sep(`Compró el ${fechaCorta(f.fecha)}`, f.origen && `llegó por ${f.origen}`),
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, Fecha: f.fecha, Origen: f.origen }),
  },
  regresaron: {
    titulo: 'Regresaron', descripcion: 'Volvieron a comprar después de 30 días o más sin plan.',
    linea1: f => sep(f.sucursal, f.plan), linea2: f => `Regresó el ${fechaCorta(f.fecha)}`,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, Fecha: f.fecha }),
  },
  bajas: {
    titulo: 'Se fueron', descripcion: 'Su plan venció y no renovaron en los 7 días siguientes.',
    linea1: f => sep(f.sucursal, f.plan),
    linea2: f => sep(`Venció el ${fechaCorta(f.vencio)}`, f.meses != null && `estuvo ${f.meses} ${Number(f.meses) === 1 ? 'mes' : 'meses'}`, f.telefono),
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, 'Venció': f.vencio, 'Meses como cliente': f.meses, Teléfono: f.telefono, Correo: f.email }),
  },
  riesgo: {
    titulo: 'Clientes en riesgo', descripcion: 'Vienen menos de lo normal o llevan días sin venir. Llámalos antes de que se vayan.',
    linea1: f => sep(f.sucursal, f.plan),
    linea2: f => sep(`${f.antes} → ${f.ahora} por semana`,
      f.dias_sin_venir == null ? 'no ha venido' : `${f.dias_sin_venir} días sin venir`,
      f.vence_en != null && `vence ${dias(f.vence_en)}`),
    badge: f => ({ texto: f.nivel, color: f.nivel === 'Alto' ? ROJO : AMBAR }),
    filtros: [{ label: 'Riesgo alto', fn: f => f.nivel === 'Alto' }, { label: 'Medio', fn: f => f.nivel !== 'Alto' }],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, 'Visitas por semana (antes)': f.antes, 'Visitas por semana (últimas 2)': f.ahora,
                   'Días sin venir': f.dias_sin_venir, 'Vence en (días)': f.vence_en, Riesgo: f.nivel, Teléfono: f.telefono }),
  },
  vencen: {
    titulo: 'Membresías que vencen', descripcion: 'Su plan vence pronto y no tienen cobro automático ni otro plan ya comprado. Avísales para que renueven.',
    filtros: [{ label: 'Esta semana', fn: f => f.dias <= 7 }, { label: 'Más adelante', fn: f => f.dias > 7 }],
    linea1: f => sep(f.sucursal, f.plan),
    linea2: f => sep(`Vence ${dias(f.dias)} (${fechaCorta(f.vence)})`, f.telefono),
    badge: f => f.dias <= 2 ? { texto: f.dias === 0 ? 'Hoy' : dias(f.dias), color: ROJO } : null,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, Vence: f.vence, 'Días': f.dias, Teléfono: f.telefono, Correo: f.email }),
  },
  clases_vacias: {
    titulo: 'Clases de hoy y mañana vacías', descripcion: 'Tienen menos del 30% de los lugares reservados.',
    nombre: f => f.nombre,
    linea1: f => sep(fechaHora(f.horario), f.sucursal, f.room),
    linea2: f => f.coach ? `Coach ${f.coach}` : 'Sin coach asignado',
    derecha: f => <span className="tabular-nums"><b className="text-gray-900">{f.reservadas}</b><span className="text-gray-400">/{f.cupo}</span></span>,
    filtros: [
      { label: 'Hoy', fn: f => new Date(f.horario).toDateString() === new Date().toDateString() },
      { label: 'Mañana', fn: f => new Date(f.horario).toDateString() !== new Date().toDateString() },
    ],
    abrir: 'clase',
    excel: f => ({ Clase: f.nombre, Fecha: fechaHora(f.horario), Sucursal: f.sucursal, Room: f.room, Reservadas: f.reservadas, Lugares: f.cupo, Coach: f.coach }),
  },
  pagos_fallidos: {
    titulo: 'Pagos fallidos', descripcion: 'Cobros que no pasaron en los últimos 7 días.',
    linea1: f => sep(f.sucursal, f.concepto),
    linea2: f => sep(f.motivo || 'Sin motivo', f.intentos && `${f.intentos} ${f.intentos === 1 ? 'intento' : 'intentos'}`, fechaHora(f.fecha)),
    derecha: f => <b className="tabular-nums text-rose-600">{dineroExacto(f.monto)}</b>,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Concepto: f.concepto, Monto: Number(f.monto), Motivo: f.motivo, Intentos: f.intentos, Fecha: fechaHora(f.fecha) }),
    pie: filas => <>En riesgo: <b className="text-gray-900">{dineroExacto(filas.reduce((s, f) => s + Number(f.monto || 0), 0))}</b></>,
  },
  muestras: {
    titulo: 'Clases muestra', descripcion: 'Quién vino a su clase muestra y quién compró en los 30 días siguientes.',
    linea1: f => sep(f.sucursal, `Muestra el ${fechaCorta(f.fecha)}`),
    linea2: f => f.compro_en_dias != null
      ? sep(`Compró ${f.paquete || 'un plan'} ${f.compro_en_dias === 0 ? 'el mismo día' : `a los ${f.compro_en_dias} días`}`, f.sigue && 'sigue activo')
      : f.llego ? 'Llegó y todavía no compra' : 'No llegó',
    badge: f => f.compro_en_dias != null ? { texto: 'Compró', color: VERDE } : f.llego ? { texto: 'Llegó', color: GRIS } : { texto: 'No llegó', color: ROJO },
    filtros: [
      { label: 'Llegaron', fn: f => !!f.llego },
      { label: 'Compraron', fn: f => !!f.llego && f.compro_en_dias != null },
      { label: 'Llegaron y no compraron', fn: f => !!f.llego && f.compro_en_dias == null },
      { label: 'No llegaron', fn: f => !f.llego },
      { label: 'Siguen activos', fn: f => !!f.llego && f.compro_en_dias != null && !!f.sigue },
    ],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, 'Fecha muestra': f.fecha, Llegó: f.llego ? 'Sí' : 'No', Compró: f.paquete || '',
                   'Días a compra': f.compro_en_dias ?? '', 'Sigue activo': f.sigue ? 'Sí' : 'No' }),
  },
  visitas: {
    titulo: 'Visitas', descripcion: 'Quién llegó a una clase en el periodo (check-in o asistencia marcada).',
    nombre: f => f.nombre || 'Sin nombre',
    linea1: f => sep(f.clase, f.sucursal), linea2: f => fechaHora(f.horario),
    badge: f => ({ texto: NOMBRE_CANAL[f.canal] || f.canal, color: COLOR_CANAL[f.canal] || GRIS }),
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Canal: f.canal, Clase: f.clase, Sucursal: f.sucursal, Fecha: fechaHora(f.horario) }),
  },
  ingresos: {
    titulo: 'Ingresos', descripcion: 'Cada pago que forma el total: membresías, paquetes y The Galley.',
    nombre: f => f.nombre || 'Público general',
    linea1: f => sep(f.concepto, f.sucursal), linea2: f => sep(f.metodo, fechaHora(f.fecha)),
    badge: f => f.tipo === 'The Galley' ? { texto: 'The Galley', color: '#F97316' } : null,
    derecha: f => <b className="tabular-nums text-gray-900">{dineroExacto(f.monto)}</b>,
    filtros: [{ label: 'Membresías y paquetes', fn: f => f.tipo !== 'The Galley' }, { label: 'The Galley', fn: f => f.tipo === 'The Galley' }],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Tipo: f.tipo, Concepto: f.concepto, Sucursal: f.sucursal, Método: f.metodo, Canal: f.canal, Monto: Number(f.monto), Fecha: fechaHora(f.fecha) }),
    pie: filas => <>Total: <b className="text-gray-900">{dineroExacto(filas.reduce((s, f) => s + Number(f.monto || 0), 0))}</b></>,
  },
  cohorte: {
    titulo: 'Entraron ese mes', descripcion: 'Compraron su primer plan ese mes. ¿Siguen hoy con plan?',
    linea1: f => sep(f.sucursal, f.plan), linea2: f => sep(`Entró el ${fechaCorta(f.fecha)}`, !f.sigue && f.telefono),
    badge: f => f.sigue ? { texto: 'Sigue', color: VERDE } : { texto: 'Ya no', color: ROJO },
    filtros: [{ label: 'Siguen', fn: f => !!f.sigue }, { label: 'Ya no', fn: f => !f.sigue }],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, 'Entró': f.fecha, 'Sigue con plan': f.sigue ? 'Sí' : 'No', Teléfono: f.telefono }),
  },
  renovaciones: {
    titulo: 'Planes que terminaron', descripcion: 'Planes que vencieron en el periodo y si siguieron con otro en los 7 días siguientes.',
    linea1: f => sep(f.sucursal, f.plan), linea2: f => sep(`Venció el ${fechaCorta(f.vencio)}`, !f.renovo && f.telefono),
    badge: f => f.renovo ? { texto: 'Renovó', color: VERDE } : { texto: 'No renovó', color: ROJO },
    filtros: [{ label: 'Renovaron', fn: f => !!f.renovo }, { label: 'No renovaron', fn: f => !f.renovo }],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, 'Venció': f.vencio, 'Renovó': f.renovo ? 'Sí' : 'No', Teléfono: f.telefono }),
  },
  paquete: {
    titulo: 'Quién lo compró', descripcion: 'Compras de este paquete en el periodo (sin cortesías ni migraciones).',
    linea1: f => sep(f.sucursal, f.plan), linea2: f => sep(`Compró el ${fechaCorta(f.fecha)}`, f.origen && `por ${f.origen}`),
    derecha: f => <b className="tabular-nums text-gray-900">{dineroExacto(f.monto)}</b>,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Paquete: f.plan, Fecha: f.fecha, Monto: Number(f.monto || 0), Origen: f.origen, Estatus: f.estatus }),
    pie: filas => <>Total: <b className="text-gray-900">{dineroExacto(filas.reduce((s, f) => s + Number(f.monto || 0), 0))}</b></>,
  },
  // ── Operación ──
  clases: {
    titulo: 'Clases del periodo', descripcion: 'Clases ya dadas (sin Open Gym ni canceladas): cuántos llegaron de los lugares que había.',
    nombre: f => f.nombre,
    linea1: f => sep(fechaHora(f.horario), f.sucursal, f.room),
    linea2: f => sep(f.coach ? `Coach ${f.coach}` : 'Sin coach', f.no_show ? `${f.no_show} no llegaron` : null),
    derecha: f => <span className="tabular-nums"><b className="text-gray-900">{f.llegaron}</b><span className="text-gray-400">/{f.cupo} · {f.ocupacion ?? 0}%</span></span>,
    filtros: [
      { label: 'Llenas', fn: f => Number(f.ocupacion) >= 90 },
      { label: 'Casi vacías', fn: f => Number(f.ocupacion) < 30 },
      { label: 'Con no-show', fn: f => Number(f.no_show) > 0 },
    ],
    abrir: 'clase',
    excel: f => ({ Clase: f.nombre, Fecha: fechaHora(f.horario), Sucursal: f.sucursal, Room: f.room, Coach: f.coach,
                   Llegaron: f.llegaron, Lugares: f.cupo, 'Ocupación %': f.ocupacion, 'No-show': f.no_show }),
    pie: filas => {
      const l = filas.reduce((s, f) => s + Number(f.llegaron || 0), 0), c = filas.reduce((s, f) => s + Number(f.cupo || 0), 0)
      return <>Ocupación: <b className="text-gray-900">{c ? Math.round((l / c) * 100) : 0}%</b></>
    },
  },
  coach: {
    titulo: 'Clases del coach', descripcion: 'Sus clases del periodo, cuántos llegaron y lo que se le paga por cada una.',
    nombre: f => f.nombre,
    linea1: f => sep(fechaHora(f.horario), f.sucursal, f.room),
    linea2: f => sep(`${f.llegaron} de ${f.cupo} llegaron`, f.pago != null && `pago ${dineroExacto(f.pago)}`),
    badge: f => f.estado_pago === 'impartida' ? { texto: 'Checó', color: VERDE }
      : f.estado_pago === 'no_pagar' ? { texto: 'No se paga', color: GRIS }
      : f.estado_pago ? { texto: 'Sin checar', color: ROJO } : null,
    filtros: [
      { label: 'Checó', fn: f => f.estado_pago === 'impartida' },
      { label: 'Sin checar', fn: f => ['sin_checar', 'pendiente'].includes(f.estado_pago) },
    ],
    abrir: 'clase',
    excel: f => ({ Clase: f.nombre, Fecha: fechaHora(f.horario), Sucursal: f.sucursal, Llegaron: f.llegaron, Lugares: f.cupo,
                   'Ocupación %': f.ocupacion, Pago: Number(f.pago || 0), Estado: f.estado_pago }),
    pie: filas => <>Pago: <b className="text-gray-900">{dineroExacto(filas.reduce((s, f) => s + (f.estado_pago === 'no_pagar' ? 0 : Number(f.pago || 0)), 0))}</b></>,
  },
  no_show: {
    titulo: 'No llegaron', descripcion: 'Reservaron y no llegaron a su clase (No Show).',
    nombre: f => f.nombre || 'Sin nombre',
    linea1: f => sep(f.clase, f.sucursal), linea2: f => sep(fechaHora(f.horario), f.telefono),
    badge: f => f.canal && f.canal !== 'App' && f.canal !== 'CRM' ? { texto: f.canal, color: COLOR_CANAL[f.canal] || GRIS } : null,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Clase: f.clase, Sucursal: f.sucursal, Fecha: fechaHora(f.horario), Canal: f.canal, Teléfono: f.telefono }),
  },
  sin_checar: {
    titulo: 'Clases sin checar', descripcion: 'El coach no checó entrada (o checó tarde): no se pagan hasta que alguien las resuelva en Staff → Checadas.',
    nombre: f => f.nombre,
    linea1: f => sep(fechaHora(f.horario), f.sucursal), linea2: f => sep(f.coach ? `Coach ${f.coach}` : 'Sin coach', f.motivo),
    badge: f => f.estado === 'pendiente' ? { texto: 'Por revisar', color: AMBAR } : { texto: 'No checó', color: ROJO },
    abrir: 'clase',
    excel: f => ({ Clase: f.nombre, Fecha: fechaHora(f.horario), Sucursal: f.sucursal, Coach: f.coach, Estado: f.estado, Motivo: f.motivo }),
  },
  // ── Finanzas ──
  pagos_metodo: {
    titulo: 'Pagos', descripcion: 'Cada pago con esta forma de pago: planes y The Galley.',
    nombre: f => f.nombre || 'Público general',
    linea1: f => sep(f.concepto, f.sucursal), linea2: f => sep(fechaHora(f.fecha), Number(f.comision) > 0 && `comisión ${dineroExacto(f.comision)}`),
    badge: f => f.tipo === 'The Galley' ? { texto: 'The Galley', color: '#F97316' } : null,
    derecha: f => <b className="tabular-nums text-gray-900">{dineroExacto(f.monto)}</b>,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Tipo: f.tipo, Concepto: f.concepto, Sucursal: f.sucursal, Monto: Number(f.monto || 0), 'Comisión': Number(f.comision || 0), Fecha: fechaHora(f.fecha) }),
    pie: filas => <>Total: <b className="text-gray-900">{dineroExacto(filas.reduce((s, f) => s + Number(f.monto || 0), 0))}</b></>,
  },
  galley_pendientes: {
    titulo: 'Cobros a tarjeta sin confirmar', descripcion: 'Ventas de The Galley cobradas a la tarjeta del cliente donde no se supo si el cobro pasó. Revisa en Pagos del cliente o en Stripe antes de volver a cobrar.',
    nombre: f => f.nombre || 'Sin cliente',
    linea1: f => sep(f.sucursal, fechaHora(f.fecha)),
    derecha: f => <b className="tabular-nums text-amber-700">{dineroExacto(f.monto)}</b>,
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Monto: Number(f.monto || 0), Fecha: fechaHora(f.fecha) }),
  },
  proximos_cobros: {
    titulo: 'Planes que terminan en 30 días', descripcion: 'Lo que debería entrar: con cobro automático se cobra solo; los demás tienen que renovar.',
    linea1: f => sep(f.sucursal, f.plan),
    linea2: f => sep(`Termina ${dias(f.dias)} (${fechaCorta(f.vence)})`, !f.automatica && f.telefono),
    badge: f => f.automatica ? { texto: 'Automático', color: VERDE } : { texto: 'Tiene que renovar', color: AMBAR },
    derecha: f => <b className="tabular-nums text-gray-900">{dineroExacto(f.monto)}</b>,
    filtros: [{ label: 'Cobro automático', fn: f => !!f.automatica }, { label: 'Tienen que renovar', fn: f => !f.automatica }],
    abrir: 'cliente',
    excel: f => ({ Cliente: f.nombre, Sucursal: f.sucursal, Plan: f.plan, Termina: f.vence, 'Días': f.dias, Monto: Number(f.monto || 0),
                   'Cobro automático': f.automatica ? 'Sí' : 'No', Teléfono: f.telefono }),
    pie: filas => <>Total: <b className="text-gray-900">{dineroExacto(filas.reduce((s, f) => s + Number(f.monto || 0), 0))}</b></>,
  },
}

interface Props {
  pedido: PedidoDetalle | null
  periodo: Periodo
  sucursalId: string | null
  sucursalNombre: string
  onClose: () => void
}

/** Columnas del Excel a partir de los renglones ya traducidos (cfg.excel): adivina pesos, %, fechas y estatus. */
function columnasDeFilas(datos: Record<string, any>[]): ColumnaExcel[] {
  const claves = Object.keys(datos[0] || {})
  const muestra = (k: string) => datos.find(d => d[k] != null && d[k] !== '')?.[k]
  const tipoDe = (k: string): TipoDato => {
    const v = muestra(k)
    if (typeof v === 'number') return /monto|precio|total|pago|venta|costo|margen|ingres|cobr|valor|neto|comisi|tarifa|bono/i.test(k) ? 'pesos' : /%/.test(k) ? 'pct' : 'num'
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T|$)/.test(v)) return v.length > 10 ? 'fechahora' : 'fecha'
    if (/estatus|estado|canal|plataforma|resultado/i.test(k)) return 'estatus'
    return 'texto'
  }
  return claves.map((k, i) => {
    const tipo = tipoDe(k)
    return { titulo: k, valor: (d: any) => d[k], tipo, ancho: /nombre|cliente|correo|email|clase|concepto|paquete|plan/i.test(k) ? 26 : undefined,
             total: tipo === 'pesos' ? 'suma' as const : i === 0 ? 'conteo' as const : undefined }
  })
}

/** Una lista de los tableros (en riesgo, vencen, pagos fallidos…) como hoja de Excel, con las mismas columnas que su
 *  descarga individual. Para el "Descargar Excel" de cada tablero. Si la lista viene vacía o falla, regresa null. */
export async function hojaDeLista(pedido: PedidoDetalle, periodo: Periodo, sucursalId: string | null, titulo?: string): Promise<HojaExcel | null> {
  const cfg = CONFIG[pedido.lista]
  try {
    const r = await pedirDetalle(pedido, periodo, sucursalId)
    const datos = (r.filas || []).map(cfg.excel)
    if (!datos.length) return null
    return { titulo: titulo || cfg.titulo, nota: cfg.descripcion, columnas: columnasDeFilas(datos), filas: datos }
  } catch {
    return null
  }
}

export default function PanelDetalle({ pedido, periodo, sucursalId, sucursalNombre, onClose }: Props) {
  const router = useRouter()
  const [filas, setFilas] = useState<F[] | null>(null)
  const [rangoTxt, setRangoTxt] = useState('')
  const [error, setError] = useState('')
  const [filtro, setFiltro] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const [cliente, setCliente] = useState<string | null>(null)
  const [clase, setClase] = useState<string | null>(null)
  const base = pedido ? CONFIG[pedido.lista] : null
  const cfg = base && pedido?.titulo ? { ...base, titulo: pedido.titulo } : base

  useEffect(() => {
    if (!pedido) return
    setFilas(null); setError(''); setBusca(''); setFiltro(pedido.filtro || null)
    let vivo = true
    pedirDetalle(pedido, periodo, sucursalId)
      .then(r => { if (vivo) { setFilas(r.filas || []); setRangoTxt(rango(r.desde, r.hasta)) } })
      .catch(e => { if (vivo) setError(e.message || 'No se pudo cargar la lista.') })
    return () => { vivo = false }
  }, [pedido, periodo, sucursalId])

  // Cerrar con Escape
  useEffect(() => {
    if (!pedido) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !cliente && !clase) onClose() }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [pedido, cliente, clase, onClose])

  const visibles = useMemo(() => {
    if (!filas || !cfg) return []
    const f = base?.filtros?.find(x => x.label === filtro)
    const q = busca.trim().toLowerCase()
    return filas.filter(r => (!f || f.fn(r)) && (!q || JSON.stringify(r).toLowerCase().includes(q)))
  }, [filas, base, filtro, busca])

  // Excel con diseño de Navy (Léeme + Resumen + Detalle); CSV: solo el detalle, para cargarlo en otro sistema
  const nombreArchivo = () => `${cfg!.titulo}${filtro ? ` - ${filtro}` : ''} - ${sucursalNombre} - ${rangoTxt}`.replace(/[\\/:*?"<>|]/g, '-')
  const [descargando, setDescargando] = useState(false)
  const descargar = async (formato: 'xlsx' | 'csv') => {
    if (!cfg || !visibles.length || descargando) return
    const datos = visibles.map(cfg.excel)
    if (formato === 'csv') {
      const csv = XLSX.utils.sheet_to_csv(XLSX.utils.json_to_sheet(datos))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }))
      a.download = `${nombreArchivo()}.csv`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
      return
    }
    setDescargando(true)
    try {
      const claves = Object.keys(datos[0] || {})
      const columnas = columnasDeFilas(datos)
      const total = columnas.find(c => c.tipo === 'pesos')
      await descargarExcelNavy({
        titulo: cfg.titulo, descripcion: cfg.descripcion,
        periodo: rangoTxt, sucursal: sucursalNombre,
        filtros: [filtro && `Filtro: ${filtro}`, busca.trim() && `Búsqueda: "${busca.trim()}"`].filter(Boolean).join(' · '),
        glosario: [[cfg.titulo, cfg.descripcion], ['Columnas', `Cada renglón es un registro de la lista: ${claves.join(', ')}.`]],
        notas: ['Es la misma lista que abriste en el tablero del CRM, con los mismos filtros.'],
        kpis: [
          { titulo: 'Registros', valor: datos.length, formato: 'num', pie: filtro || 'en esta lista' },
          ...(total ? [{ titulo: `${total.titulo} (total)`, valor: datos.reduce((s, d) => s + (Number(d[total.titulo]) || 0), 0), formato: 'pesos' as const, oscuro: true }] : []),
        ],
        grupos: [],
        detalle: { columnas, filas: datos },
        archivo: nombreArchivo(),
      })
    } finally {
      setDescargando(false)
    }
  }
  const abrir = (f: F) => {
    if (cfg?.abrir === 'clase' && f.clase_id) setClase(f.clase_id)
    else if (cfg?.abrir === 'cliente' && f.cliente_id) setCliente(f.cliente_id)
  }

  return (
    <>
      <AnimatePresence>
        {pedido && cfg && (
          <>
            <motion.div key="fondo" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}
              className="fixed inset-0 z-40 bg-gray-900/35 backdrop-blur-[2px]" />
            <motion.aside key="panel" initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 40, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="fixed bottom-3 right-3 top-3 z-50 flex w-[min(640px,calc(100vw-24px))] flex-col overflow-hidden rounded-[24px] bg-white shadow-2xl">

              <header className="shrink-0 px-6 pb-5 pt-5 text-white" style={{ background: NEGRO }}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-[11px] font-extrabold uppercase tracking-wide text-white/50">{sucursalNombre}{rangoTxt && ` · ${rangoTxt}`}</p>
                    <h2 className="mt-1 text-[24px] font-black leading-tight">
                      {cfg.titulo}{filas && <span className="text-white/50"> · {filas.length.toLocaleString('es-MX')}</span>}
                    </h2>
                    <p className="mt-1 text-[12.5px] text-white/60">{cfg.descripcion}</p>
                  </div>
                  <button onClick={onClose} aria-label="Cerrar" className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white/60 transition hover:bg-white/10 hover:text-white"><X size={18} /></button>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {cfg.filtros && filas && [{ label: 'Todos', n: filas.length }, ...cfg.filtros.map(x => ({ label: x.label, n: filas.filter(x.fn).length }))].map(x => {
                    const on = (x.label === 'Todos' && !filtro) || x.label === filtro
                    return (
                      <button key={x.label} onClick={() => setFiltro(x.label === 'Todos' ? null : x.label)}
                        className={`rounded-xl px-3 py-1.5 text-xs font-extrabold transition ${on ? 'bg-white text-gray-900' : 'bg-white/10 text-white hover:bg-white/15'}`}>
                        {x.label} · {x.n}
                      </button>
                    )
                  })}
                  <div className="ml-auto flex gap-1">
                    <button onClick={() => descargar('xlsx')} disabled={!visibles.length}
                      className="flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-extrabold transition hover:bg-white/15 disabled:opacity-40">
                      <Download size={13} /> {descargando ? 'Preparando…' : 'Excel'}
                    </button>
                    <button onClick={() => descargar('csv')} disabled={!visibles.length} title="Para cargarlo en otro sistema"
                      className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-extrabold transition hover:bg-white/15 disabled:opacity-40">
                      CSV
                    </button>
                  </div>
                </div>
              </header>

              {filas && filas.length > 8 && (
                <div className="shrink-0 border-b border-gray-100 px-5 py-3">
                  <label className="flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2">
                    <Search size={15} className="text-gray-400" />
                    <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nombre, plan, sucursal…"
                      className="w-full bg-transparent text-sm outline-none placeholder:text-gray-400" />
                  </label>
                </div>
              )}

              <div className="flex-1 overflow-y-auto px-4 py-2">
                {error ? (
                  <div className="m-4 flex items-center gap-2 rounded-2xl bg-rose-50 p-4 text-sm text-rose-700"><AlertCircle size={16} />{error}</div>
                ) : !filas ? (
                  <div className="space-y-3 p-2" aria-hidden>
                    {Array.from({ length: 7 }).map((_, i) => (
                      <div key={i} className="flex items-center gap-3">
                        <div className="h-10 w-10 animate-pulse rounded-[13px] bg-gray-100" />
                        <div className="flex-1 space-y-2"><div className="h-3 w-1/3 animate-pulse rounded bg-gray-100" /><div className="h-3 w-2/3 animate-pulse rounded bg-gray-100" /></div>
                      </div>
                    ))}
                  </div>
                ) : !visibles.length ? (
                  <p className="py-16 text-center text-sm text-gray-400">{filas.length ? 'Nadie coincide con ese filtro.' : 'No hay nadie en esta lista. 🎉'}</p>
                ) : (
                  <ul>
                    {visibles.slice(0, MAX_FILAS).map((f, i) => {
                      const nombre = cfg.nombre ? cfg.nombre(f) : (f.nombre || 'Sin nombre')
                      const badge = cfg.badge?.(f)
                      const tocable = (cfg.abrir === 'cliente' && f.cliente_id) || (cfg.abrir === 'clase' && f.clase_id)
                      return (
                        <motion.li key={`${f.cliente_id || f.clase_id || f.pago_id || f.id || ''}-${i}`}
                          initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.02 }}>
                          <button onClick={() => tocable && abrir(f)} disabled={!tocable}
                            className="group flex w-full items-center gap-3 border-b border-gray-100 px-2 py-3 text-left transition enabled:hover:bg-gray-50">
                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[13px] bg-gray-100 text-[13px] font-black text-gray-700">{iniciales(nombre)}</span>
                            <span className="min-w-0 flex-1">
                              <span className="flex items-center gap-2">
                                <span className="truncate text-[14px] font-extrabold text-gray-900">{nombre}</span>
                                {badge && <span className="flex shrink-0 items-center gap-1 text-[11px] font-extrabold" style={{ color: badge.color }}>
                                  <span className="h-1.5 w-1.5 rounded-full" style={{ background: badge.color }} />{badge.texto}</span>}
                              </span>
                              <span className="mt-0.5 block truncate text-[12px] text-gray-500">{cfg.linea1(f)}</span>
                              {cfg.linea2 && <span className="mt-0.5 block truncate text-[12px] font-semibold text-gray-700">{cfg.linea2(f)}</span>}
                            </span>
                            {cfg.derecha && <span className="shrink-0 text-sm">{cfg.derecha(f)}</span>}
                            {tocable && <span className="flex shrink-0 items-center gap-0.5 rounded-xl border border-gray-200 px-2.5 py-1.5 text-xs font-extrabold text-gray-700 transition group-hover:border-gray-900 group-hover:text-gray-900">
                              {cfg.abrir === 'clase' ? 'Ver clase' : 'Ver perfil'}<ChevronRight size={13} /></span>}
                          </button>
                        </motion.li>
                      )
                    })}
                  </ul>
                )}
              </div>

              {filas && visibles.length > 0 && (
                <footer className="flex shrink-0 items-center justify-between border-t border-gray-100 px-6 py-3 text-xs text-gray-500">
                  <span>{visibles.length > MAX_FILAS ? `Mostrando ${MAX_FILAS} de ${visibles.length.toLocaleString('es-MX')} · el Excel lleva todos` : `${visibles.length.toLocaleString('es-MX')} en la lista`}</span>
                  {cfg.pie && <span>{cfg.pie(visibles)}</span>}
                </footer>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Perfil del cliente y detalle de clase: los mismos drawers de Clientes y Clases */}
      {cliente && (
        <DrawerCliente clienteId={cliente} isOpen={!!cliente} onClose={() => setCliente(null)}
          onEditar={() => router.push('/dashboard/clientes')} />
      )}
      {clase && (
        <DrawerDetalleClase isOpen={!!clase} claseId={clase} onClose={() => setClase(null)} onSuccess={() => {}} />
      )}
    </>
  )
}