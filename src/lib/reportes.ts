// src/lib/reportes.ts — llamadas a /reportes del backend y armado de los Excel / CSV del módulo de Reportes.
// Los números salen de la base (reporte_*.sql); aquí solo se muestran y se descargan.
import * as XLSX from 'xlsx'
import { backend } from '@/lib/backend'
import { ColumnaExcel, descargarExcelNavy, KpiExcel, TipoDato } from '@/lib/excelNavy'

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

const csvDe = (nombre: string, filas: any[], cols: Col[]) => {
  const csv = XLSX.utils.sheet_to_csv(hojaDe(filas, cols))
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' }))
  a.download = `${nombre}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

const GLOSARIO_TRANSACCIONES: [string, string][] = [
  ['Fecha y hora', 'Cuándo se hizo el cobro, en hora de la Ciudad de México.'],
  ['Cliente', 'Quién pagó. "Sin cliente" = venta de The Galley a público general.'],
  ['Concepto', 'Qué se cobró: el nombre del plan o paquete, o los productos de The Galley.'],
  ['Origen', 'Membresía (se renueva cada periodo), Paquete (un número de clases) o The Galley (cafetería).'],
  ['Método de pago', 'Cómo pagó: tarjeta (app o link), terminal de la sucursal, efectivo, transferencia, etc.'],
  ['Estatus', 'Cobrado = el dinero sí entró. Fallido = la tarjeta no pasó (no entró dinero). Pendiente o Cancelado = no cuenta como ingreso.'],
  ['Cobrado', 'Lo que pagó el cliente, antes de comisiones.'],
  ['Comisión', 'Lo que se queda Stripe por cobrar con tarjeta. Si la columna "Comisión estimada" dice Sí, se calculó con su tarifa estándar (3.6% + $3, más IVA) porque Stripe no la mandó.'],
  ['Neto', 'Lo que de verdad llega a la cuenta: Cobrado − Comisión. Si el cobro falló, el neto es $0.'],
  ['Referencia', 'El número de Stripe o de la terminal, para buscar el cobro si hay una aclaración.'],
  ['Cuenta Stripe', 'A qué cuenta de Stripe (sucursal) entró el dinero.'],
]

export async function descargarTransacciones(r: ReporteTransacciones, filtros: FiltrosTransacciones, sucursalNombre: string, formato: 'xlsx' | 'csv', generadoPor?: string) {
  const nombre = nombreArchivo(`Transacciones - ${sucursalNombre} - ${r.periodo.desde} a ${r.periodo.hasta}`)
  if (formato === 'csv') return csvDe(nombre, r.filas, COLUMNAS_TRANSACCIONES)

  const R = r.resumen
  const c = cambio(R.cobrado, R.ant_cobrado)
  const cols: ColumnaExcel[] = [
    { titulo: 'Fecha y hora', valor: f => f.fecha, tipo: 'fechahora', total: 'conteo' },
    { titulo: 'Cliente', valor: f => f.cliente || 'Sin cliente', ancho: 26 },
    { titulo: 'Correo', valor: f => f.email, ancho: 28 },
    { titulo: 'Sucursal', valor: f => f.sucursal, ancho: 18 },
    { titulo: 'Concepto', valor: f => f.concepto, ancho: 26 },
    { titulo: 'Origen', valor: f => f.origen, ancho: 13 },
    { titulo: 'Método de pago', valor: f => f.metodo, ancho: 15 },
    { titulo: 'Estatus', valor: f => f.estatus, tipo: 'estatus', ancho: 12 },
    { titulo: 'Cobrado', valor: f => f.monto, tipo: 'pesos', total: 'suma' },
    { titulo: 'Comisión', valor: f => f.comision, tipo: 'pesos', total: 'suma', ancho: 12 },
    { titulo: 'Comisión estimada', valor: f => f.comision_estimada ? 'Sí' : 'No', ancho: 11 },
    { titulo: 'Neto', valor: f => f.neto, tipo: 'pesos', total: 'suma' },
    { titulo: 'Motivo del fallo', valor: f => f.motivo, ancho: 24 },
    { titulo: 'Folio', valor: f => f.folio, ancho: 12 },
    { titulo: 'Referencia', valor: f => f.referencia, ancho: 30 },
    { titulo: 'Cuenta Stripe', valor: f => f.cuenta_stripe, ancho: 16 },
  ]
  const gr = (titulo: string, g: Grupo[]) => ({ titulo, formato: 'pesos' as const, columnaCuenta: 'Cobros',
    items: g.map(x => ({ nombre: x.nombre, valor: x.monto, cuenta: x.cobros })) })
  await descargarExcelNavy({
    titulo: 'Reporte de Transacciones',
    descripcion: 'Cada cobro del periodo: membresías, paquetes y ventas de The Galley, con su método de pago, la comisión de Stripe y lo que de verdad llega a la cuenta (neto).',
    periodo: rangoTexto(r.periodo.desde, r.periodo.hasta), sucursal: sucursalNombre, generadoPor,
    filtros: [filtros.origen && `Origen: ${filtros.origen}`, filtros.metodo && `Método: ${filtros.metodo}`,
              filtros.estatus && `Estatus: ${filtros.estatus}`, filtros.q.trim() && `Búsqueda: "${filtros.q.trim()}"`].filter(Boolean).join(' · '),
    glosario: GLOSARIO_TRANSACCIONES,
    notas: [`Se compara contra ${rangoTexto(r.periodo.ant_desde, r.periodo.ant_hasta)} (los mismos días justo antes).`],
    kpis: [
      { titulo: 'Cobros', valor: R.cobros, formato: 'num', pie: 'cobros que sí entraron' },
      { titulo: 'Cobrado', valor: R.cobrado, formato: 'pesos', pie: c == null ? 'sin periodo anterior' : `${c >= 0 ? '▲' : '▼'} ${Math.abs(c)}% vs periodo anterior`, positivo: c == null ? null : c >= 0 },
      { titulo: 'Comisiones', valor: R.comisiones, formato: 'pesos', pie: R.cobrado ? `${(R.comisiones / R.cobrado * 100).toFixed(1)}% de lo cobrado` : '' },
      { titulo: 'Neto', valor: R.neto, formato: 'pesos', pie: 'lo que llega a la cuenta', oscuro: true },
      { titulo: 'Cobros fallidos', valor: r.fallidos.cobros, formato: 'num', pie: `${pesos(r.fallidos.monto)} que no entraron`, positivo: r.fallidos.cobros ? false : null },
      { titulo: 'Ticket promedio', valor: R.ticket_promedio, formato: 'pesos', pie: 'por cobro' },
    ],
    grupos: [gr('Por origen', r.por_origen), gr('Por método de pago', r.por_metodo), gr('Por sucursal', r.por_sucursal)],
    detalle: { columnas: cols, filas: r.filas },
    archivo: nombre,
  })
}

// ═══ Los demás reportes (mismo molde) ══════════════════════════════════════════════════════════
export type Formato = 'pesos' | 'num' | 'pct' | 'estrellas'
export interface Kpi { t: string; v: number | null; f: Formato; ant?: number | null; nota?: string; oscuro?: boolean }
export interface GrupoR { t: string; f: Formato; items: { n: string; v: number; c: number }[] }
export interface Reporte {
  periodo: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }
  kpis: Kpi[]; grupos: GrupoR[]; hojas: { t: string; filas: Record<string, any>[] }[]
  total: number; filas: Record<string, any>[]; por_pagina: number
}
export type TipoCol = 'texto' | 'pesos' | 'num' | 'pct' | 'cambio' | 'fecha' | 'fechahora' | 'chip' | 'cliente' | 'ocupacion' | 'canales' | 'estrellas'
export interface Columna { k: string; t: string; tipo: TipoCol; sub?: string; ancho?: string; fuerte?: boolean }
export interface ColExcel { k: string; t: string; tipo?: 'pesos' | 'fecha' | 'fechahora' | 'num' | 'pct' | 'estrellas' }
export interface FiltroCfg { campo: string; etiqueta: string; opciones?: { v: string; l: string }[]; deGrupo?: number }
export interface ConfigReporte {
  id: string; titulo: string; descripcion: string
  columnas: Columna[]; excel: ColExcel[]; filtros: FiltroCfg[]; buscar: string; vacio: string
  glosario: [string, string][]                      // la hoja "Léeme" del Excel: qué significa cada columna
  totales?: string[]                                // columnas que llevan TOTAL al final del Excel
}
const op = (...xs: string[]) => xs.map(v => ({ v, l: v }))

export const REPORTES_CFG: Record<string, ConfigReporte> = {
  corte: {
    id: 'corte', titulo: 'Corte mensual por sucursal', buscar: 'Sucursal', vacio: 'No hubo cobros en este periodo.',
    descripcion: 'Ingresos de cada sucursal por origen, contra el mismo número de días justo antes.',
    glosario: [
      ['Sucursal', 'Cada sucursal en un renglón.'],
      ['Membresías', 'Lo cobrado por planes que se renuevan cada periodo (mensual, bimestral, etc.).'],
      ['Paquetes', 'Lo cobrado por paquetes de un número de clases.'],
      ['The Galley', 'Lo vendido en la cafetería.'],
      ['Total', 'Membresías + Paquetes + The Galley. Solo cobros que sí entraron.'],
      ['Periodo anterior / Cambio %', 'Lo que cobró la misma sucursal en los mismos días justo antes, y cuánto subió (positivo) o bajó (negativo).'],
      ['Comisiones', 'Lo que se queda Stripe por los cobros con tarjeta (real o estimada con su tarifa).'],
      ['Neto', 'Total − Comisiones: lo que de verdad llega a la cuenta.'],
      ['Cobros / Ticket promedio', 'Cuántos cobros hubo y cuánto se cobró en promedio por cada uno.'],
    ],
    totales: ['membresias', 'paquetes', 'galley', 'total', 'anterior', 'comisiones', 'neto', 'cobros'],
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
    glosario: [
      ['Fecha', 'Día en que se compró el plan.'],
      ['Cliente / Correo / Teléfono', 'Quién lo compró.'],
      ['Plan y Tipo', 'Qué compró. Membresía = se renueva cada periodo. Paquete = un número de clases.'],
      ['Precio', 'Lo que pagó por ese plan.'],
      ['Canal', 'Por dónde se vendió: app, recepción, link de pago, etc.'],
      ['Cobro automático', 'Sí = se le cobrará solo cuando venza (tiene tarjeta guardada y no canceló la renovación).'],
      ['Nuevo o recurrente', 'Nuevo = es su primer plan pagado en Navy. Recurrente = ya había comprado antes.'],
      ['No incluye', 'Cortesías, migraciones ni planes cancelados.'],
    ],
    totales: ['precio'],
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
    glosario: [
      ['Fecha y hora', 'Cuándo se hizo la venta.'],
      ['Cliente', 'A quién se le vendió. "Público general" = sin cliente registrado.'],
      ['Productos', 'Lo que llevó (si son más de 3, solo dice cuántos; el detalle está en la hoja "Por producto").'],
      ['Cajero', 'Quién del staff hizo la venta.'],
      ['Venta', 'Lo que pagó el cliente.'],
      ['Costo de insumos', 'Lo que le costó a Navy preparar esos productos (según el costo capturado en cada producto).'],
      ['Margen', 'Venta − Costo: lo que se gana. Si un producto no tiene costo capturado, su margen sale igual a la venta.'],
      ['Estatus', 'Completada = sí se cobró. Cancelada = no cuenta.'],
    ],
    totales: ['total', 'costo', 'margen'],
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
    glosario: [
      ['Fecha', 'Cuándo pasó el movimiento.'],
      ['Alta', 'Cliente que compró su primer plan en Navy.'],
      ['Regresó', 'Cliente que ya había sido cliente, se fue y volvió a comprar.'],
      ['Baja', 'Cliente cuyo plan venció hace tiempo y no ha vuelto a comprar.'],
      ['Renovó / Venció sin renovar', 'Planes que vencieron en el periodo: si el cliente compró otro o no.'],
      ['Plan', 'El plan con el que pasó el movimiento.'],
      ['Mismos criterios', 'Son las mismas reglas del Dashboard, así que los números cuadran con lo que ves ahí.'],
    ],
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
    glosario: [
      ['Falló el', 'Cuándo intentamos cobrar y la tarjeta no pasó.'],
      ['Cliente / Teléfono / Correo', 'A quién contactar.'],
      ['Concepto', 'Qué se le intentó cobrar.'],
      ['Monto', 'Cuánto se le intentó cobrar.'],
      ['Motivo', 'Lo que respondió el banco (fondos insuficientes, tarjeta vencida, etc.).'],
      ['Intentos', 'Cuántas veces se intentó cobrar.'],
      ['Estado', 'Recuperado = después sí pagó. Por cobrar = todavía no ha pagado: hay que contactarlo.'],
      ['Pagó el', 'Cuándo pagó después del fallo (si ya pagó).'],
    ],
    totales: ['monto'],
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
    descripcion: 'Clases ya dadas (sin Open Gym ni canceladas): lugares, reservas, quién llegó (miembros Navy o plataformas) y no-shows.',
    glosario: [
      ['Fecha y hora', 'Cuándo fue la clase. Solo clases que ya pasaron, sin Open Gym ni canceladas.'],
      ['Clase / Coach / Room', 'Qué clase, quién la dio y en qué salón.'],
      ['Lugares', 'Cuántos lugares tenía la clase.'],
      ['Reservadas', 'Cuántas personas reservaron.'],
      ['Llegaron', 'Cuántas personas sí llegaron (con check-in).'],
      ['No-show', 'Personas que reservaron y no llegaron.'],
      ['Ocupación %', 'Llegaron ÷ Lugares. 100% = clase llena.'],
      ['Navy / Wellhub / TotalPass / Fitpass / Clase muestra', 'De los que llegaron, cuántos eran miembros Navy (con plan) y cuántos vinieron por cada plataforma o a su clase muestra. Suman lo mismo que "Llegaron".'],
      ['Calificación', 'Promedio de estrellas (1 a 5) que le pusieron los clientes en la app a esa clase. Calificaciones = cuántos la calificaron.'],
      ['Ocupación Navy % / Ocupación plataformas %', 'Qué parte de los lugares llenaron los miembros Navy y qué parte las plataformas (Wellhub + TotalPass + Fitpass). Una clase al 70% no es lo mismo si la llenan miembros que si la llenan plataformas.'],
    ],
    totales: ['cupo', 'reservadas', 'llegaron', 'no_show', 'navy', 'wellhub', 'totalpass', 'fitpass', 'muestra', 'plataformas', 'resenas'],
    filtros: [{ campo: 'coach', etiqueta: 'Coach', deGrupo: 0 }],
    columnas: [
      { k: 'fecha', t: 'Fecha', tipo: 'fechahora', ancho: '12%' }, { k: 'clase', t: 'Clase', tipo: 'texto', sub: 'room', fuerte: true, ancho: '20%' },
      { k: 'coach', t: 'Coach', tipo: 'texto' }, { k: 'sucursal', t: 'Sucursal', tipo: 'texto' },
      { k: 'cupo', t: 'Lugares', tipo: 'num' }, { k: 'llegaron', t: 'Llegaron', tipo: 'num' }, { k: 'no_show', t: 'No-show', tipo: 'num' },
      { k: 'ocupacion', t: 'Ocupación', tipo: 'ocupacion', ancho: '13%' },
      { k: 'navy', t: 'Quién llegó', tipo: 'canales', ancho: '17%' },
      { k: 'calificacion', t: 'Calif.', tipo: 'estrellas' },
    ],
    excel: [
      { k: 'fecha', t: 'Fecha y hora', tipo: 'fechahora' }, { k: 'clase', t: 'Clase' }, { k: 'coach', t: 'Coach' }, { k: 'room', t: 'Room' },
      { k: 'sucursal', t: 'Sucursal' }, { k: 'cupo', t: 'Lugares', tipo: 'num' }, { k: 'reservadas', t: 'Reservadas', tipo: 'num' },
      { k: 'llegaron', t: 'Llegaron', tipo: 'num' }, { k: 'no_show', t: 'No-show', tipo: 'num' }, { k: 'ocupacion', t: 'Ocupación %', tipo: 'pct' },
      { k: 'navy', t: 'Navy', tipo: 'num' }, { k: 'wellhub', t: 'Wellhub', tipo: 'num' }, { k: 'totalpass', t: 'TotalPass', tipo: 'num' },
      { k: 'fitpass', t: 'Fitpass', tipo: 'num' }, { k: 'muestra', t: 'Clase muestra', tipo: 'num' }, { k: 'plataformas', t: 'Plataformas (total)', tipo: 'num' },
      { k: 'ocup_navy', t: 'Ocupación Navy %', tipo: 'pct' }, { k: 'ocup_plataformas', t: 'Ocupación plataformas %', tipo: 'pct' },
      { k: 'calificacion', t: 'Calificación ★', tipo: 'estrellas' }, { k: 'resenas', t: 'Calificaciones', tipo: 'num' },
    ],
  },
  calificaciones: {
    id: 'calificaciones', titulo: 'Calificaciones de clases y coaches', buscar: 'Cliente, coach, clase o comentario',
    vacio: 'Nadie calificó clases en este periodo.',
    descripcion: 'Lo que calificaron los clientes en la app después de su clase: estrellas (1 a 5) y comentario, por clase y por coach.',
    glosario: [
      ['Calificó el', 'Cuándo dejó la calificación en la app.'],
      ['Clase del', 'Cuándo fue la clase que calificó.'],
      ['Clase / Coach / Sucursal', 'Qué clase calificó, quién la dio y dónde.'],
      ['Estrellas', 'De 1 (muy mal) a 5 (excelente). La calificación cuenta para la clase y para su coach.'],
      ['Comentario', 'Lo que escribió el cliente (es opcional, no todos escriben).'],
      ['1 o 2 estrellas', 'Calificaciones bajas: vale la pena leerlas y hablar con el coach o el cliente.'],
    ],
    totales: [],
    filtros: [{ campo: 'coach', etiqueta: 'Coach', deGrupo: 0 }, { campo: 'estrellas', etiqueta: 'Estrellas', opciones: op('5 ★', '4 ★', '3 ★', '2 ★', '1 ★') }],
    columnas: [
      { k: 'fecha', t: 'Calificó', tipo: 'fechahora', ancho: '12%' },
      { k: 'cliente', t: 'Cliente', tipo: 'cliente', sub: 'sucursal', ancho: '18%' },
      { k: 'clase', t: 'Clase', tipo: 'texto', sub: 'coach', fuerte: true, ancho: '20%' },
      { k: 'estrellas', t: 'Estrellas', tipo: 'estrellas', ancho: '11%' },
      { k: 'comentario', t: 'Comentario', tipo: 'texto' },
    ],
    excel: [
      { k: 'fecha', t: 'Calificó el', tipo: 'fechahora' }, { k: 'clase_fecha', t: 'Clase del', tipo: 'fechahora' },
      { k: 'clase', t: 'Clase' }, { k: 'coach', t: 'Coach' }, { k: 'sucursal', t: 'Sucursal' }, { k: 'cliente', t: 'Cliente' },
      { k: 'estrellas', t: 'Estrellas', tipo: 'num' }, { k: 'comentario', t: 'Comentario' },
    ],
  },
  plataformas: {
    id: 'plataformas', titulo: 'Visitas Wellhub y TotalPass', buscar: 'Cliente, correo o clase', vacio: 'No hubo visitas de plataformas en este periodo.',
    descripcion: 'Cada visita que llegó por una plataforma, para cuadrar contra lo que pagan.',
    glosario: [
      ['Fecha y hora', 'Cuándo fue la visita (la clase a la que vino).'],
      ['Plataforma', 'Wellhub, TotalPass o Fitpass: quién le paga a Navy por esa visita.'],
      ['Cliente / Correo', 'Quién vino.'],
      ['Clase / Sucursal', 'A qué clase vino y en qué sucursal.'],
      ['Para qué sirve', 'Cuenta las visitas de cada plataforma y compáralas contra su estado de cuenta: deben coincidir.'],
    ],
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
    glosario: [
      ['Fecha y hora', 'Cuándo fue la clase.'],
      ['Coach / Nivel', 'Quién la dio y su nivel (de ahí sale la tarifa).'],
      ['Asistentes', 'Cuántas personas llegaron a la clase.'],
      ['Pago por clase', 'La tarifa de esa clase según el nivel del coach y la duración.'],
      ['Bono', 'Lo extra por clase llena u otras reglas de bonos.'],
      ['Total', 'Pago por clase + Bono.'],
      ['Estado', 'Impartida = se paga. Sin checar o Pendiente = el coach no checó: hay que revisarla en Staff › Checadas antes de pagar. No se paga = no cuenta.'],
      ['No incluye', 'Sueldos fijos del staff: esos están en Staff › Quincena.'],
    ],
    totales: ['monto_clase', 'bono', 'total', 'asistentes'],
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

const TIPO_EXCEL: Record<string, TipoDato> = { pesos: 'pesos', num: 'num', pct: 'num', fecha: 'fecha', fechahora: 'fechahora', estrellas: 'decimal' }
const ES_ESTATUS = new Set(['estatus', 'estado', 'movimiento', 'plataforma', 'nuevo', 'automatica'])

export async function descargarReporte(cfg: ConfigReporte, r: Reporte, f: FiltrosReporte, sucursalNombre: string, formato: 'xlsx' | 'csv', generadoPor?: string) {
  const nombre = nombreArchivo(`${cfg.titulo} - ${sucursalNombre} - ${r.periodo.desde} a ${r.periodo.hasta}`)
  if (formato === 'csv') return csvDe(nombre, r.filas, cfg.excel.map(c => ({ titulo: c.t, valor: (x: any) => valorCsv(x[c.k], c.tipo) })))

  const totales = new Set(cfg.totales || [])
  const columnas: ColumnaExcel[] = cfg.excel.map((c, i) => ({
    titulo: c.t, valor: (x: any) => x[c.k],
    tipo: ES_ESTATUS.has(c.k) ? 'estatus' : c.tipo ? TIPO_EXCEL[c.tipo] : 'texto',
    ancho: c.k === 'comentario' ? 50 : ['cliente', 'productos', 'email', 'concepto', 'paquete', 'clase', 'coach', 'motivo'].includes(c.k) ? 26 : undefined,
    total: totales.has(c.k) ? 'suma' : i === 0 ? 'conteo' : undefined,
  }))
  const kpis: KpiExcel[] = r.kpis.map(k => {
    const c = k.ant != null && k.v != null ? cambio(Number(k.v), Number(k.ant)) : null
    return { titulo: k.t, valor: k.v == null ? null : Number(k.v), formato: k.f, oscuro: k.oscuro,
             pie: c != null ? `${c >= 0 ? '▲' : '▼'} ${Math.abs(c)}% vs periodo anterior` : k.nota, positivo: c == null ? null : c >= 0 }
  })
  const PESOS_EXTRA = new Set(['Venta', 'Costo', 'Margen', 'Total a pagar'])
  // La base regresa las columnas en orden alfabético: este es el orden en que se leen
  const ORDEN = ['Producto', 'Coach', 'Clase', 'Nivel', 'Piezas', 'Clases', 'Asistentes', 'Pendientes de checar', 'Venta', 'Costo', 'Margen', 'Margen %', 'Total a pagar',
                 'Calificaciones', 'Promedio', '1 o 2 estrellas']
  const ordenar = (ks: string[]) => [...ks].sort((a, b) => (ORDEN.indexOf(a) + 1 || 99) - (ORDEN.indexOf(b) + 1 || 99))
  const cuentaDe = (t: string) => /calific/i.test(t) ? 'Calificaciones' : /producto/i.test(t) ? 'Piezas' : /coach|clase/i.test(t) ? 'Clases' : 'Registros'
  await descargarExcelNavy({
    titulo: cfg.titulo, descripcion: cfg.descripcion,
    periodo: rangoTexto(r.periodo.desde, r.periodo.hasta), sucursal: sucursalNombre, generadoPor,
    filtros: [...cfg.filtros.filter(x => f.filtro[x.campo]).map(x => `${x.etiqueta}: ${x.opciones?.find(o => o.v === f.filtro[x.campo])?.l || f.filtro[x.campo]}`),
              f.q.trim() && `Búsqueda: "${f.q.trim()}"`].filter(Boolean).join(' · '),
    glosario: cfg.glosario,
    notas: kpis.some(k => k.pie?.includes('vs periodo anterior')) ? [`Se compara contra ${rangoTexto(r.periodo.ant_desde, r.periodo.ant_hasta)} (los mismos días justo antes).`] : [],
    kpis,
    grupos: r.grupos.map(g => ({ titulo: g.t, formato: g.f, columnaCuenta: cuentaDe(g.t), items: g.items.map(it => ({ nombre: it.n, valor: Number(it.v), cuenta: it.c })) })),
    detalle: { columnas, filas: r.filas },
    extras: r.hojas.filter(h => h.filas.length).map(h => ({
      titulo: h.t, filas: h.filas,
      columnas: ordenar(Object.keys(h.filas[0])).map((k, i) => ({
        titulo: k, valor: (x: any) => x[k], ancho: i === 0 ? 26 : Math.max(14, k.length + 4),
        tipo: (PESOS_EXTRA.has(k) ? 'pesos' : k.endsWith('%') ? 'pct' : k === 'Promedio' ? 'decimal' : typeof h.filas[0][k] === 'number' ? 'num' : 'texto') as TipoDato,
        total: PESOS_EXTRA.has(k) || ['Piezas', 'Clases', 'Asistentes', 'Calificaciones', '1 o 2 estrellas'].includes(k) ? 'suma' as const : i === 0 ? 'conteo' as const : undefined,
      })),
    })),
    archivo: nombre,
  })
}

const valorCsv = (v: any, tipo?: ColExcel['tipo']) => {
  if (v == null || v === '') return ''
  if (tipo === 'fecha') return new Date(String(v).length === 10 ? `${v}T12:00:00` : v).toLocaleDateString('es-MX', { timeZone: TZ })
  if (tipo === 'fechahora') return new Date(v).toLocaleString('es-MX', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
  if (tipo === 'pesos' || tipo === 'num' || tipo === 'pct') return Number(v)
  return v
}