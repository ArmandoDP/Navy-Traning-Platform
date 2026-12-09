// src/lib/reportes.ts — llamadas a /reportes del backend y armado de los Excel / CSV del módulo de Reportes.
// Los números salen de la base (reporte_*.sql); aquí solo se muestran y se descargan.
import * as XLSX from 'xlsx'
import { backend } from '@/lib/backend'

const TZ = 'America/Mexico_City'

// ── Periodo ─────────────────────────────────────────────────────────────────────
export const hoyMx = () => new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10)
const sumarDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10)

export const ATAJOS: { v: string; l: string; rango: () => { desde: string; hasta: string } }[] = [
  { v: 'mes', l: 'Este mes', rango: () => ({ desde: `${hoyMx().slice(0, 8)}01`, hasta: hoyMx() }) },
  { v: 'mes_anterior', l: 'Mes anterior', rango: () => {
      const fin = sumarDias(`${hoyMx().slice(0, 8)}01`, -1)
      return { desde: `${fin.slice(0, 8)}01`, hasta: fin } } },
  { v: '30d', l: '30 días', rango: () => ({ desde: sumarDias(hoyMx(), -29), hasta: hoyMx() }) },
  { v: 'anio', l: 'Este año', rango: () => ({ desde: `${hoyMx().slice(0, 4)}-01-01`, hasta: hoyMx() }) },
]

// ── Transacciones ───────────────────────────────────────────────────────────────
export interface Transaccion {
  id: string; tipo: 'pago' | 'venta'; fecha: string
  cliente_id: string | null; cliente: string | null; email: string | null
  sucursal: string | null; concepto: string; origen: 'Membresía' | 'Paquete' | 'The Galley'; metodo: string
  monto: number; comision: number; comision_estimada: boolean; neto: number
  estatus: 'Cobrado' | 'Fallido' | 'Pendiente' | 'Cancelado'
  folio: string; referencia: string; cuenta_stripe: string; motivo: string
}
export interface Grupo { nombre: string; monto: number; cobros: number; comisiones?: number; neto?: number }
export interface ReporteTransacciones {
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  resumen: { cobros: number; cobrado: number; comisiones: number; comisiones_estimadas: number; neto: number
             ticket_promedio: number; ant_cobrado: number; ant_cobros: number }
  fallidos: { cobros: number; monto: number }
  por_origen: Grupo[]; por_metodo: Grupo[]; por_sucursal: Grupo[]
  total: number; filas: Transaccion[]; por_pagina: number
}
export interface FiltrosTransacciones {
  desde: string; hasta: string; sucursalId: string | null
  origen: string; metodo: string; estatus: string; q: string
}

const qs = (o: Record<string, string | number | null | undefined | boolean>) =>
  new URLSearchParams(Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false)
    .map(([k, v]) => [k, String(v)]) as [string, string][]).toString()

export const pedirTransacciones = (f: FiltrosTransacciones, offset = 0, todo = false, fresco = false) =>
  backend<ReporteTransacciones>(`/reportes/transacciones?${qs({
    desde: f.desde, hasta: f.hasta, sucursal_id: f.sucursalId, origen: f.origen, metodo: f.metodo,
    estatus: f.estatus, q: f.q.trim(), offset: offset || null, todo, fresco })}`)

// Memoria del navegador (2 min): regresar a una página, a un filtro o al reporte sale al instante,
// y la página siguiente se pide antes de que la abras.
const MEMORIA_MS = 2 * 60_000
const memoria = new Map<string, { t: number; datos: ReporteTransacciones }>()
const claveDe = (f: FiltrosTransacciones, offset: number) =>
  JSON.stringify([f.desde, f.hasta, f.sucursalId, f.origen, f.metodo, f.estatus, f.q.trim(), offset])

export function transaccionesEnMemoria(f: FiltrosTransacciones, offset: number) {
  const hit = memoria.get(claveDe(f, offset))
  return hit && Date.now() - hit.t < MEMORIA_MS ? hit.datos : null
}
export async function transaccionesRapido(f: FiltrosTransacciones, offset: number, fresco = false) {
  if (!fresco) { const hit = transaccionesEnMemoria(f, offset); if (hit) return hit }
  if (fresco) memoria.clear()
  const datos = await pedirTransacciones(f, offset, false, fresco)
  if (memoria.size > 60) memoria.clear()
  memoria.set(claveDe(f, offset), { t: Date.now(), datos })
  return datos
}

// ── Formatos ────────────────────────────────────────────────────────────────────
export const pesos = (n: number | null | undefined) =>
  `$${Number(n || 0).toLocaleString('es-MX', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`
export const pesosCorto = (n: number | null | undefined) => {
  const v = Number(n || 0)
  if (Math.abs(v) >= 1_000_000) return `$${(v / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`
  if (Math.abs(v) >= 10_000) return `$${(v / 1000).toFixed(1).replace(/\.0$/, '')}k`
  return `$${Math.round(v).toLocaleString('es-MX')}`
}
const aFecha = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00` : s)
export const fechaHoraCorta = (s: string) =>
  aFecha(s).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).replace('.', '')
export const fechaLarga = (s: string) =>
  aFecha(s).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TZ }).replace('.', '')
export const rangoTexto = (desde: string, hasta: string) => desde === hasta ? fechaLarga(desde) : `${fechaLarga(desde)} – ${fechaLarga(hasta)}`
/** % de cambio contra el periodo anterior (null si antes no hubo nada) */
export const cambio = (actual: number, antes: number) => antes > 0 ? Math.round((actual - antes) / antes * 100) : null

// ── Excel y CSV ─────────────────────────────────────────────────────────────────
const FORMATO_PESOS = '"$"#,##0.00'
type Col = { titulo: string; valor: (f: any) => any; ancho?: number; pesos?: boolean }

/** Hoja con encabezados, anchos, formato de pesos y filtros */
function hojaDe(filas: any[], cols: Col[]) {
  const aoa = [cols.map(c => c.titulo), ...filas.map(f => cols.map(c => c.valor(f) ?? ''))]
  const ws = XLSX.utils.aoa_to_sheet(aoa)
  cols.forEach((c, j) => {
    if (!c.pesos) return
    for (let i = 1; i <= filas.length; i++) {
      const cel = ws[XLSX.utils.encode_cell({ r: i, c: j })]
      if (cel && typeof cel.v === 'number') cel.z = FORMATO_PESOS
    }
  })
  ws['!cols'] = cols.map(c => ({ wch: c.ancho || Math.min(48, Math.max(c.titulo.length + 2, 12)) }))
  if (ws['!ref']) ws['!autofilter'] = { ref: ws['!ref'] }
  return ws
}

const COLUMNAS_TRANSACCIONES: Col[] = [
  { titulo: 'Fecha', valor: f => new Date(f.fecha).toLocaleDateString('es-MX', { timeZone: TZ }), ancho: 12 },
  { titulo: 'Hora', valor: f => new Date(f.fecha).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }), ancho: 8 },
  { titulo: 'Cliente', valor: f => f.cliente || 'Sin cliente', ancho: 28 },
  { titulo: 'Correo', valor: f => f.email || '', ancho: 30 },
  { titulo: 'Sucursal', valor: f => f.sucursal || '', ancho: 20 },
  { titulo: 'Concepto', valor: f => f.concepto, ancho: 28 },
  { titulo: 'Origen', valor: f => f.origen, ancho: 13 },
  { titulo: 'Método de pago', valor: f => f.metodo, ancho: 16 },
  { titulo: 'Estatus', valor: f => f.estatus, ancho: 11 },
  { titulo: 'Monto', valor: f => Number(f.monto || 0), ancho: 13, pesos: true },
  { titulo: 'Comisión', valor: f => Number(f.comision || 0), ancho: 12, pesos: true },
  { titulo: 'Comisión estimada', valor: f => f.comision_estimada ? 'Sí' : 'No', ancho: 10 },
  { titulo: 'Neto', valor: f => Number(f.neto || 0), ancho: 13, pesos: true },
  { titulo: 'Motivo del fallo', valor: f => f.motivo, ancho: 24 },
  { titulo: 'Folio', valor: f => f.folio, ancho: 12 },
  { titulo: 'Referencia (Stripe / operación)', valor: f => f.referencia, ancho: 30 },
  { titulo: 'Cuenta Stripe', valor: f => f.cuenta_stripe, ancho: 16 },
]

const nombreArchivo = (base: string) => base.replace(/[\\/:*?"<>|]/g, '-')

export function descargarTransacciones(r: ReporteTransacciones, filtros: FiltrosTransacciones, sucursalNombre: string, formato: 'xlsx' | 'csv') {
  const nombre = nombreArchivo(`Transacciones - ${sucursalNombre} - ${r.periodo.desde} a ${r.periodo.hasta}`)
  const detalle = hojaDe(r.filas, COLUMNAS_TRANSACCIONES)

  if (formato === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(detalle)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
    a.download = `${nombre}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    return
  }

  const R = r.resumen
  const filtrosTxt = [filtros.origen && `Origen: ${filtros.origen}`, filtros.metodo && `Método: ${filtros.metodo}`,
                      filtros.estatus && `Estatus: ${filtros.estatus}`, filtros.q.trim() && `Búsqueda: ${filtros.q.trim()}`]
                     .filter(Boolean).join(' · ') || 'Ninguno'
  const grupo = (titulo: string, g: Grupo[], conNeto = false) => [
    [], [titulo, 'Cobros', 'Monto', ...(conNeto ? ['Comisiones', 'Neto'] : [])],
    ...g.map(x => [x.nombre, x.cobros, x.monto, ...(conNeto ? [x.comisiones ?? 0, x.neto ?? 0] : [])]),
  ]
  const aoa: any[][] = [
    ['Reporte de Transacciones · Navy Training Center'],
    [],
    ['Periodo', rangoTexto(r.periodo.desde, r.periodo.hasta)],
    ['Sucursal', sucursalNombre],
    ['Filtros', filtrosTxt],
    ['Generado', new Date().toLocaleString('es-MX', { timeZone: TZ })],
    [],
    ['Cobros', R.cobros],
    ['Cobrado', R.cobrado],
    ['Comisiones', R.comisiones],
    ['   de ellas estimadas', R.comisiones_estimadas],
    ['Neto', R.neto],
    ['Ticket promedio', R.ticket_promedio],
    ['Cobros fallidos', r.fallidos.cobros],
    ['Monto fallido', r.fallidos.monto],
    ['Cobrado periodo anterior', R.ant_cobrado],
    ...grupo('Por origen', r.por_origen),
    ...grupo('Por método de pago', r.por_metodo),
    ...grupo('Por sucursal', r.por_sucursal, true),
    [],
    ['Comisión estimada = cobros con tarjeta o link sin comisión guardada; se calcula con la tarifa estándar de Stripe México (3.6% + $3, más IVA).'],
  ]
  const resumen = XLSX.utils.aoa_to_sheet(aoa)
  // Pesos en la columna de montos del resumen (todo número mayor a 100 que no sea un conteo)
  const conteos = new Set(['Cobros', 'Cobros fallidos'])
  aoa.forEach((fila, i) => fila.forEach((v, j) => {
    if (typeof v !== 'number' || j === 0) return
    const esConteo = conteos.has(String(fila[0])) || (j === 1 && aoa.some((h, k) => k < i && h[1] === 'Cobros' && h.length > 2))
    const cel = resumen[XLSX.utils.encode_cell({ r: i, c: j })]
    if (cel && !esConteo) cel.z = FORMATO_PESOS
  }))
  resumen['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 16 }]

  const libro = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(libro, resumen, 'Resumen')
  XLSX.utils.book_append_sheet(libro, detalle, 'Detalle')
  XLSX.writeFile(libro, `${nombre}.xlsx`)
}

// ═══ Los demás reportes (mismo molde) ══════════════════════════════════════════════════════════
export type Formato = 'pesos' | 'num' | 'pct'
export interface Kpi { t: string; v: number | null; f: Formato; ant?: number | null; nota?: string; oscuro?: boolean }
export interface GrupoR { t: string; f: Formato; items: { n: string; v: number; c: number }[] }
export interface Reporte {
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  kpis: Kpi[]; grupos: GrupoR[]; hojas: { t: string; filas: Record<string, any>[] }[]
  total: number; filas: Record<string, any>[]; por_pagina: number
}
export type TipoCol = 'texto' | 'pesos' | 'num' | 'pct' | 'cambio' | 'fecha' | 'fechahora' | 'chip' | 'cliente' | 'ocupacion'
export interface Columna { k: string; t: string; tipo: TipoCol; sub?: string; ancho?: string; fuerte?: boolean }
export interface ColExcel { k: string; t: string; tipo?: 'pesos' | 'fecha' | 'fechahora' | 'num' | 'pct' }
export interface FiltroCfg { campo: string; etiqueta: string; opciones?: { v: string; l: string }[]; deGrupo?: number }
export interface ConfigReporte {
  id: string; titulo: string; descripcion: string
  columnas: Columna[]; excel: ColExcel[]; filtros: FiltroCfg[]; buscar: string; vacio: string
}
const op = (...xs: string[]) => xs.map(v => ({ v, l: v }))

export const REPORTES_CFG: Record<string, ConfigReporte> = {
  corte: {
    id: 'corte', titulo: 'Corte mensual por sucursal', buscar: 'Sucursal', vacio: 'No hubo cobros en este periodo.',
    descripcion: 'Ingresos de cada sucursal por origen, contra el mismo número de días justo antes.',
    filtros: [],
    columnas: [
      { k: 'sucursal', t: 'Sucursal', tipo: 'texto', fuerte: true, ancho: '16%' },
      { k: 'membresias', t: 'Membresías', tipo: 'pesos' }, { k: 'paquetes', t: 'Paquetes', tipo: 'pesos' },
      { k: 'galley', t: 'The Galley', tipo: 'pesos' }, { k: 'total', t: 'Total', tipo: 'pesos', fuerte: true },
      { k: 'cambio', t: 'vs antes', tipo: 'cambio' }, { k: 'comisiones', t: 'Comisiones', tipo: 'pesos' },
      { k: 'neto', t: 'Neto', tipo: 'pesos', fuerte: true },
    ],
    excel: [
      { k: 'sucursal', t: 'Sucursal' }, { k: 'membresias', t: 'Membresías', tipo: 'pesos' }, { k: 'paquetes', t: 'Paquetes', tipo: 'pesos' },
      { k: 'galley', t: 'The Galley', tipo: 'pesos' }, { k: 'total', t: 'Total', tipo: 'pesos' }, { k: 'anterior', t: 'Periodo anterior', tipo: 'pesos' },
      { k: 'cambio', t: 'Cambio %', tipo: 'pct' }, { k: 'comisiones', t: 'Comisiones', tipo: 'pesos' }, { k: 'neto', t: 'Neto', tipo: 'pesos' },
      { k: 'cobros', t: 'Cobros', tipo: 'num' }, { k: 'ticket', t: 'Ticket promedio', tipo: 'pesos' },
    ],
  },
  planes: {
    id: 'planes', titulo: 'Membresías y paquetes vendidos', buscar: 'Cliente, correo o paquete', vacio: 'No se vendieron planes en este periodo.',
    descripcion: 'Qué se vendió, cuántos, a qué precio y por qué canal (sin cortesías ni migraciones).',
    filtros: [{ campo: 'tipo', etiqueta: 'Tipo', opciones: op('Membresía', 'Paquete') }, { campo: 'canal', etiqueta: 'Canal', deGrupo: 1 }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fecha', ancho: '10%' }, { k: 'cliente', t: 'Cliente', tipo: 'cliente', sub: 'sucursal', ancho: '22%' },
      { k: 'paquete', t: 'Plan', tipo: 'texto', sub: 'tipo', ancho: '20%' }, { k: 'canal', t: 'Canal', tipo: 'texto' },
      { k: 'automatica', t: 'Cobro automático', tipo: 'texto' }, { k: 'nuevo', t: 'Cliente', tipo: 'chip' },
      { k: 'precio', t: 'Precio', tipo: 'pesos', fuerte: true },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha', tipo: 'fecha' }, { k: 'cliente', t: 'Cliente' }, { k: 'email', t: 'Correo' }, { k: 'telefono', t: 'Teléfono' },
      { k: 'sucursal', t: 'Sucursal' }, { k: 'paquete', t: 'Plan' }, { k: 'tipo', t: 'Tipo' }, { k: 'precio', t: 'Precio', tipo: 'pesos' },
      { k: 'canal', t: 'Canal' }, { k: 'automatica', t: 'Cobro automático' }, { k: 'nuevo', t: 'Nuevo o recurrente' }, { k: 'estatus', t: 'Estatus' },
    ],
  },
  galley: {
    id: 'galley', titulo: 'Ventas The Galley', buscar: 'Cliente, producto o cajero', vacio: 'No hubo ventas en este periodo.',
    descripcion: 'Cada ticket con sus productos, costo de insumos y margen. El Excel trae también la hoja "Por producto".',
    filtros: [{ campo: 'metodo', etiqueta: 'Método', opciones: op('Tarjeta', 'Terminal', 'Efectivo', 'Transferencia', 'Link de pago') },
              { campo: 'estatus', etiqueta: 'Estatus', opciones: op('Completada', 'Cancelada', 'Pendiente') }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fechahora', ancho: '11%' }, { k: 'cliente', t: 'Cliente', tipo: 'cliente', sub: 'sucursal', ancho: '19%' },
      { k: 'productos', t: 'Productos', tipo: 'texto', sub: 'cajero', ancho: '22%' }, { k: 'metodo', t: 'Método', tipo: 'texto' },
      { k: 'total', t: 'Venta', tipo: 'pesos' }, { k: 'costo', t: 'Costo', tipo: 'pesos' },
      { k: 'margen', t: 'Margen', tipo: 'pesos', fuerte: true }, { k: 'estatus', t: 'Estatus', tipo: 'chip' },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha y hora', tipo: 'fechahora' }, { k: 'cliente', t: 'Cliente' }, { k: 'sucursal', t: 'Sucursal' },
      { k: 'productos', t: 'Productos' }, { k: 'cajero', t: 'Cajero' }, { k: 'metodo', t: 'Método' }, { k: 'operacion', t: 'Núm. de operación' },
      { k: 'total', t: 'Venta', tipo: 'pesos' }, { k: 'costo', t: 'Costo de insumos', tipo: 'pesos' }, { k: 'margen', t: 'Margen', tipo: 'pesos' },
      { k: 'estatus', t: 'Estatus' },
    ],
  },
  clientes: {
    id: 'clientes', titulo: 'Movimiento de clientes', buscar: 'Cliente, correo o plan', vacio: 'No hubo movimientos en este periodo.',
    descripcion: 'Altas, regresos, bajas y planes que vencieron (y si renovaron), con los mismos criterios del Dashboard.',
    filtros: [{ campo: 'movimiento', etiqueta: 'Movimiento', opciones: op('Alta', 'Regresó', 'Baja', 'Renovó', 'Venció sin renovar') }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fecha', ancho: '11%' }, { k: 'movimiento', t: 'Movimiento', tipo: 'chip', ancho: '15%' },
      { k: 'cliente', t: 'Cliente', tipo: 'cliente', sub: 'email', ancho: '26%' }, { k: 'telefono', t: 'Teléfono', tipo: 'texto' },
      { k: 'sucursal', t: 'Sucursal', tipo: 'texto' }, { k: 'plan', t: 'Plan', tipo: 'texto' },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha', tipo: 'fecha' }, { k: 'movimiento', t: 'Movimiento' }, { k: 'cliente', t: 'Cliente' }, { k: 'email', t: 'Correo' },
      { k: 'telefono', t: 'Teléfono' }, { k: 'sucursal', t: 'Sucursal' }, { k: 'plan', t: 'Plan' },
    ],
  },
  fallidos: {
    id: 'fallidos', titulo: 'Pagos fallidos y por cobrar', buscar: 'Cliente, teléfono o motivo', vacio: 'No hubo cobros fallidos en este periodo. 🎉',
    descripcion: 'Cobros que fallaron en el periodo y si el cliente ya pagó después.',
    filtros: [{ campo: 'estado', etiqueta: 'Estado', opciones: op('Por cobrar', 'Recuperado') }],
    columnas: [
      { k: 'fecha', t: 'Falló', tipo: 'fechahora', ancho: '11%' }, { k: 'cliente', t: 'Cliente', tipo: 'cliente', sub: 'telefono', ancho: '22%' },
      { k: 'concepto', t: 'Concepto', tipo: 'texto', sub: 'motivo', ancho: '24%' }, { k: 'intentos', t: 'Intentos', tipo: 'num' },
      { k: 'monto', t: 'Monto', tipo: 'pesos', fuerte: true }, { k: 'estado', t: 'Estado', tipo: 'chip' },
      { k: 'recuperado_el', t: 'Pagó el', tipo: 'fecha' },
    ],
    excel: [
      { k: 'fecha', t: 'Falló el', tipo: 'fechahora' }, { k: 'cliente', t: 'Cliente' }, { k: 'telefono', t: 'Teléfono' }, { k: 'email', t: 'Correo' },
      { k: 'sucursal', t: 'Sucursal' }, { k: 'concepto', t: 'Concepto' }, { k: 'monto', t: 'Monto', tipo: 'pesos' }, { k: 'motivo', t: 'Motivo' },
      { k: 'intentos', t: 'Intentos', tipo: 'num' }, { k: 'estado', t: 'Estado' }, { k: 'recuperado_el', t: 'Pagó el', tipo: 'fecha' },
    ],
  },
  clases: {
    id: 'clases', titulo: 'Clases y ocupación', buscar: 'Clase, coach o room', vacio: 'No hubo clases en este periodo.',
    descripcion: 'Clases ya dadas (sin Open Gym ni canceladas): lugares, reservas, quién llegó y no-shows.',
    filtros: [{ campo: 'coach', etiqueta: 'Coach', deGrupo: 0 }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fechahora', ancho: '12%' }, { k: 'clase', t: 'Clase', tipo: 'texto', sub: 'room', fuerte: true, ancho: '20%' },
      { k: 'coach', t: 'Coach', tipo: 'texto' }, { k: 'sucursal', t: 'Sucursal', tipo: 'texto' },
      { k: 'cupo', t: 'Lugares', tipo: 'num' }, { k: 'llegaron', t: 'Llegaron', tipo: 'num' }, { k: 'no_show', t: 'No-show', tipo: 'num' },
      { k: 'ocupacion', t: 'Ocupación', tipo: 'ocupacion', ancho: '14%' },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha y hora', tipo: 'fechahora' }, { k: 'clase', t: 'Clase' }, { k: 'coach', t: 'Coach' }, { k: 'room', t: 'Room' },
      { k: 'sucursal', t: 'Sucursal' }, { k: 'cupo', t: 'Lugares', tipo: 'num' }, { k: 'reservadas', t: 'Reservadas', tipo: 'num' },
      { k: 'llegaron', t: 'Llegaron', tipo: 'num' }, { k: 'no_show', t: 'No-show', tipo: 'num' }, { k: 'ocupacion', t: 'Ocupación %', tipo: 'pct' },
    ],
  },
  plataformas: {
    id: 'plataformas', titulo: 'Visitas Wellhub y TotalPass', buscar: 'Cliente, correo o clase', vacio: 'No hubo visitas de plataformas en este periodo.',
    descripcion: 'Cada visita que llegó por una plataforma, para cuadrar contra lo que pagan.',
    filtros: [{ campo: 'plataforma', etiqueta: 'Plataforma', opciones: op('Wellhub', 'TotalPass', 'Fitpass') }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fechahora', ancho: '13%' }, { k: 'plataforma', t: 'Plataforma', tipo: 'chip', ancho: '13%' },
      { k: 'cliente', t: 'Cliente', tipo: 'cliente', sub: 'email', ancho: '28%' }, { k: 'clase', t: 'Clase', tipo: 'texto' },
      { k: 'sucursal', t: 'Sucursal', tipo: 'texto' },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha y hora', tipo: 'fechahora' }, { k: 'plataforma', t: 'Plataforma' }, { k: 'cliente', t: 'Cliente' },
      { k: 'email', t: 'Correo' }, { k: 'clase', t: 'Clase' }, { k: 'sucursal', t: 'Sucursal' },
    ],
  },
  nomina: {
    id: 'nomina', titulo: 'Nómina de coaches', buscar: 'Coach o clase', vacio: 'No hubo clases de coaches en este periodo.',
    descripcion: 'Lo que se paga a cada coach por clase (checador). Los sueldos fijos del staff están en Staff › Quincena.',
    filtros: [{ campo: 'estado', etiqueta: 'Estado', opciones: [
      { v: 'impartida', l: 'Impartida' }, { v: 'sin_checar', l: 'Sin checar' }, { v: 'pendiente', l: 'Pendiente' }, { v: 'no_pagar', l: 'No se paga' }] }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fechahora', ancho: '12%' }, { k: 'coach', t: 'Coach', tipo: 'texto', sub: 'nivel', fuerte: true, ancho: '18%' },
      { k: 'clase', t: 'Clase', tipo: 'texto', sub: 'sucursal', ancho: '20%' }, { k: 'asistentes', t: 'Asistentes', tipo: 'num' },
      { k: 'monto_clase', t: 'Clase', tipo: 'pesos' }, { k: 'bono', t: 'Bono', tipo: 'pesos' },
      { k: 'total', t: 'Total', tipo: 'pesos', fuerte: true }, { k: 'estado', t: 'Estado', tipo: 'chip' },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha y hora', tipo: 'fechahora' }, { k: 'coach', t: 'Coach' }, { k: 'nivel', t: 'Nivel' }, { k: 'clase', t: 'Clase' },
      { k: 'sucursal', t: 'Sucursal' }, { k: 'asistentes', t: 'Asistentes', tipo: 'num' }, { k: 'monto_clase', t: 'Pago por clase', tipo: 'pesos' },
      { k: 'bono', t: 'Bono', tipo: 'pesos' }, { k: 'total', t: 'Total', tipo: 'pesos' }, { k: 'estado', t: 'Estado' }, { k: 'suplencia', t: 'Suplencia' },
    ],
  },
}

export interface FiltrosReporte { desde: string; hasta: string; sucursalId: string | null; q: string; filtro: Record<string, string> }

export const pedirReporte = (id: string, f: FiltrosReporte, offset = 0, todo = false, fresco = false) =>
  backend<Reporte>(`/reportes/${id}?${qs({
    desde: f.desde, hasta: f.hasta, sucursal_id: f.sucursalId, q: f.q.trim(), offset: offset || null, todo, fresco, ...f.filtro })}`)

const memoriaR = new Map<string, { t: number; datos: Reporte }>()
const claveR = (id: string, f: FiltrosReporte, offset: number) =>
  JSON.stringify([id, f.desde, f.hasta, f.sucursalId, f.q.trim(), Object.entries(f.filtro).filter(([, v]) => v).sort(), offset])
export function reporteEnMemoria(id: string, f: FiltrosReporte, offset: number) {
  const hit = memoriaR.get(claveR(id, f, offset))
  return hit && Date.now() - hit.t < MEMORIA_MS ? hit.datos : null
}
export async function reporteRapido(id: string, f: FiltrosReporte, offset: number, fresco = false) {
  if (!fresco) { const hit = reporteEnMemoria(id, f, offset); if (hit) return hit }
  if (fresco) memoriaR.clear()
  const datos = await pedirReporte(id, f, offset, false, fresco)
  if (memoriaR.size > 80) memoriaR.clear()
  memoriaR.set(claveR(id, f, offset), { t: Date.now(), datos })
  return datos
}

// ── Precargar las demás sucursales ──────────────────────────────────────────────
// Cuando un reporte termina de cargar, se piden en silencio las otras sucursales (y Global), de 2 en 2,
// para que cambiar de sucursal arriba sea inmediato. Se detiene si cambias de filtro o de pantalla.
export async function precargarSucursales(ids: (string | null)[], pedir: (sucursalId: string | null) => Promise<unknown>, sigueVigente: () => boolean) {
  const cola = [...ids]
  const trabajador = async () => {
    while (cola.length && sigueVigente()) {
      const id = cola.shift()!
      try { await pedir(id) } catch { /* si una falla, se pedirá normal al abrirla */ }
    }
  }
  await Promise.all([trabajador(), trabajador()])
}

const valorExcel = (v: any, tipo?: ColExcel['tipo']) => {
  if (v == null || v === '') return ''
  if (tipo === 'fecha') return new Date(String(v).length === 10 ? `${v}T12:00:00` : v).toLocaleDateString('es-MX', { timeZone: TZ })
  if (tipo === 'fechahora') return new Date(v).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
  if (tipo === 'pesos' || tipo === 'num' || tipo === 'pct') return Number(v)
  return v
}
const kpiTexto = (k: Kpi) => k.v == null ? '—' : k.f === 'pct' ? `${k.v}%` : k.f === 'pesos' ? Number(k.v) : Number(k.v)

export function descargarReporte(cfg: ConfigReporte, r: Reporte, f: FiltrosReporte, sucursalNombre: string, formato: 'xlsx' | 'csv') {
  const nombre = nombreArchivo(`${cfg.titulo} - ${sucursalNombre} - ${r.periodo.desde} a ${r.periodo.hasta}`)
  const detalle = hojaDe(r.filas, cfg.excel.map(c => ({ titulo: c.t, valor: (x: any) => valorExcel(x[c.k], c.tipo), pesos: c.tipo === 'pesos',
    ancho: c.tipo === 'fechahora' ? 17 : ['cliente', 'productos', 'email', 'concepto', 'paquete', 'clase', 'coach'].includes(c.k) ? 28 : undefined })))

  if (formato === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(detalle)
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' }))
    a.download = `${nombre}.csv`
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    return
  }

  const filtrosTxt = [...cfg.filtros.filter(x => f.filtro[x.campo]).map(x =>
      `${x.etiqueta}: ${x.opciones?.find(o => o.v === f.filtro[x.campo])?.l || f.filtro[x.campo]}`),
    f.q.trim() && `Búsqueda: ${f.q.trim()}`].filter(Boolean).join(' · ') || 'Ninguno'
  const aoa: any[][] = [
    [`${cfg.titulo} · Navy Training Center`], [cfg.descripcion], [],
    ['Periodo', rangoTexto(r.periodo.desde, r.periodo.hasta)], ['Sucursal', sucursalNombre], ['Filtros', filtrosTxt],
    ['Generado', new Date().toLocaleString('es-MX', { timeZone: TZ })], ['Registros', r.total], [],
  ]
  const pesosEn: [number, number][] = []
  r.kpis.forEach(k => { aoa.push([k.t, kpiTexto(k), k.nota || '']); if (k.f === 'pesos' && k.v != null) pesosEn.push([aoa.length - 1, 1]) })
  r.grupos.forEach(g => {
    aoa.push([], [g.t, g.f === 'pct' ? '%' : g.f === 'pesos' ? 'Monto' : 'Cantidad', g.f === 'num' ? '' : 'Registros'])
    g.items.forEach(it => { aoa.push([it.n, g.f === 'pct' ? `${it.v}%` : Number(it.v), g.f === 'num' ? '' : it.c]); if (g.f === 'pesos') pesosEn.push([aoa.length - 1, 1]) })
  })
  const resumen = XLSX.utils.aoa_to_sheet(aoa)
  pesosEn.forEach(([i, j]) => { const c = resumen[XLSX.utils.encode_cell({ r: i, c: j })]; if (c && typeof c.v === 'number') c.z = FORMATO_PESOS })
  resumen['!cols'] = [{ wch: 30 }, { wch: 18 }, { wch: 40 }]

  const libro = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(libro, resumen, 'Resumen')
  XLSX.utils.book_append_sheet(libro, detalle, 'Detalle')
  r.hojas.forEach(h => {
    if (!h.filas.length) return
    const cols = Object.keys(h.filas[0])
    XLSX.utils.book_append_sheet(libro, hojaDe(h.filas, cols.map(k => ({
      titulo: k, valor: (x: any) => x[k], ancho: k.length > 12 ? k.length + 4 : 16,
      pesos: ['Venta', 'Costo', 'Margen', 'Total a pagar'].includes(k) }))), h.t.slice(0, 31))
  })
  XLSX.writeFile(libro, `${nombre}.xlsx`)
}