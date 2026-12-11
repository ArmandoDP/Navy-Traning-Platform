// src/lib/excelNavy.ts — Excel con diseño de Navy para todas las descargas del CRM.
// Tres hojas: "Léeme" (qué es y qué significa cada columna), "Resumen" (números grandes y desgloses con barras)
// y "Detalle" (encabezado fijo, filtros, filas alternadas, estatus con color y TOTAL con fórmula).
// ExcelJS se carga SOLO al descargar: no hace más lenta ninguna pantalla.
import type { Workbook, Worksheet, Cell } from 'exceljs'

const TZ = 'America/Mexico_City'
const NEGRO = 'FF171B24'
const BLANCO = 'FFFFFFFF'
const GRIS_FONDO = 'FFF9FAFB'
const GRIS_LINEA = 'FFE5E7EB'
const GRIS_TEXTO = 'FF6B7280'
const VERDE = 'FF15803D'
const ROJO = 'FFB91C1C'
const FMT_PESOS = '"$"#,##0.00'
const FMT_PESOS_CORTO = '"$"#,##0'
const FMT_NUM = '#,##0'
const FMT_FECHA = 'dd/mm/yyyy'
const FMT_FECHAHORA = 'dd/mm/yyyy hh:mm'
const LOGO = '/images/navy-icon-white.png'

// ── Tipos ───────────────────────────────────────────────────────────────────────
export type TipoDato = 'texto' | 'pesos' | 'num' | 'decimal' | 'pct' | 'fecha' | 'fechahora' | 'estatus'
export interface ColumnaExcel {
  titulo: string
  valor: (fila: any) => any
  tipo?: TipoDato
  ancho?: number
  total?: 'suma' | 'conteo'       // fila de TOTAL al final (se recalcula sola al filtrar)
}
export interface KpiExcel { titulo: string; valor: number | null; formato: 'pesos' | 'num' | 'pct' | 'estrellas'; pie?: string; positivo?: boolean | null; oscuro?: boolean }
export interface GrupoExcel { titulo: string; formato: 'pesos' | 'num' | 'pct' | 'estrellas'; columnaCuenta?: string; items: { nombre: string; valor: number; cuenta?: number }[] }
export interface LibroNavy {
  titulo: string
  descripcion: string
  periodo: string
  sucursal: string
  filtros?: string
  generadoPor?: string
  glosario: [string, string][]
  notas?: string[]
  kpis: KpiExcel[]
  grupos: GrupoExcel[]
  detalle: HojaExcel
  extras?: HojaExcel[]
  archivo: string
}

// ── Colores por estatus (los mismos chips del CRM) ──────────────────────────────
const ESTATUS: Record<string, [string, string]> = {
  verde: ['FFDCFCE7', 'FF166534'], rojo: ['FFFEE2E2', 'FF991B1B'], ambar: ['FFFEF3C7', 'FF92400E'],
  azul: ['FFE0F2FE', 'FF075985'], violeta: ['FFEDE9FE', 'FF5B21B6'], gris: ['FFF3F4F6', 'FF4B5563'],
  rosa: ['FFFCE7F3', 'FF9D174D'],
}
const COLOR_ESTATUS: Record<string, keyof typeof ESTATUS> = {
  Cobrado: 'verde', Completada: 'verde', Impartida: 'verde', Recuperado: 'verde', Alta: 'verde', 'Renovó': 'verde',
  'Regresó': 'azul', Nuevo: 'violeta', Recurrente: 'gris', 'Sí': 'verde', No: 'gris',
  Fallido: 'rojo', Baja: 'rojo', 'Por cobrar': 'rojo',
  'Venció sin renovar': 'ambar', 'Sin checar': 'ambar', Pendiente: 'ambar',
  Cancelado: 'gris', Cancelada: 'gris', 'No se paga': 'gris',
  Wellhub: 'rosa', TotalPass: 'azul', Fitpass: 'ambar',
}
/** Una hoja de datos. Opcional: nota debajo del título, semáforo de colores (calor) y barras dentro de la celda. */
export interface HojaExcel {
  titulo?: string                 // nombre de la pestaña (la del detalle se llama "Detalle" si no se pone)
  columnas: ColumnaExcel[]
  filas: any[]
  nota?: string                   // una línea que explica cómo leer la hoja
  calor?: boolean                 // % de 0 a 100 pintados: rojo = bajo · amarillo = medio · verde = alto
  barras?: string[]               // títulos de columnas % (0 a 100) con barrita dentro de la celda
}
export const LEYENDA_ESTATUS = 'Verde = todo bien (cobrado, completada, recuperado). Rojo = atención (fallido, por cobrar, baja). Amarillo = pendiente de revisar. Gris = cancelado o sin efecto.'

// ── Utilidades ──────────────────────────────────────────────────────────────────
/** Fecha/hora de CDMX como fecha real de Excel (se puede ordenar y filtrar) */
function fechaExcel(v: any): Date | '' {
  if (!v) return ''
  const s = String(v)
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
  const d = new Date(s)
  if (isNaN(d.getTime())) return ''
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(d).map(x => [x.type, x.value]))
  return new Date(Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour % 24, +p.minute))
}
const letra = (n: number) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) } return s }
const borde = (c: Cell, color = GRIS_LINEA) => { c.border = { top: { style: 'thin', color: { argb: color } }, bottom: { style: 'thin', color: { argb: color } }, left: { style: 'thin', color: { argb: color } }, right: { style: 'thin', color: { argb: color } } } }
const relleno = (c: Cell, argb: string) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb } } }

async function cargarLogo(): Promise<{ base64: string; ancho: number; alto: number } | null> {
  if (typeof window === 'undefined') return null
  try {
    const blob = await (await fetch(LOGO)).blob()
    const base64: string = await new Promise((ok, mal) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = mal; r.readAsDataURL(blob) })
    const img = new Image(); img.src = base64; await img.decode()
    return { base64, ancho: img.naturalWidth || 1, alto: img.naturalHeight || 1 }
  } catch { return null }
}

/** Franja negra de arriba con el logo, el título y una línea de contexto. Ocupa las filas 1–3. */
function franja(wb: Workbook, ws: Worksheet, columnas: number, titulo: string, sub: string, logoId: number | null, logo: { ancho: number; alto: number } | null) {
  for (let r = 1; r <= 3; r++) {
    ws.getRow(r).height = r === 2 ? 26 : r === 1 ? 12 : 20
    for (let c = 1; c <= Math.max(columnas, 10); c++) relleno(ws.getCell(r, c), NEGRO)   // mínimo 10: que quepa el título en hojas angostas
  }
  const t = ws.getCell(2, 2); t.value = titulo; t.font = { name: 'Calibri', size: 18, bold: true, color: { argb: BLANCO } }; t.alignment = { vertical: 'middle' }
  const s = ws.getCell(3, 2); s.value = sub; s.font = { name: 'Calibri', size: 10, color: { argb: 'FFBFC3CC' } }; s.alignment = { vertical: 'top' }
  if (logoId != null && logo) {
    const alto = 38, ancho = Math.round(alto * logo.ancho / logo.alto)
    ws.addImage(logoId, { tl: { col: 0.25, row: 0.45 }, ext: { width: Math.min(ancho, 110), height: alto } })
  }
}

/** Línea gris debajo de la franja (fila 4): cómo leer la hoja */
function notaHoja(ws: Worksheet, texto?: string) {
  if (!texto) return
  const c = ws.getCell(4, 1)
  c.value = texto
  c.font = { italic: true, size: 10, color: { argb: GRIS_TEXTO } }
  ws.getRow(4).height = 18
}

function encabezadoTabla(ws: Worksheet, fila: number, titulos: string[], desde = 1) {
  const row = ws.getRow(fila)
  row.height = titulos.some(t => t.length > 12) ? 32 : 22     // los títulos largos caben en dos líneas
  titulos.forEach((t, i) => {
    const c = row.getCell(desde + i)
    c.value = t
    c.font = { bold: true, color: { argb: BLANCO }, size: 11 }
    relleno(c, NEGRO)
    c.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'center', wrapText: true }
    borde(c, NEGRO)
  })
}

function formatoDe(c: Cell, tipo: TipoDato | undefined) {
  if (tipo === 'pesos') { c.numFmt = FMT_PESOS; c.alignment = { horizontal: 'right' } }
  else if (tipo === 'num') { c.numFmt = FMT_NUM; c.alignment = { horizontal: 'right' } }
  else if (tipo === 'decimal') { c.numFmt = '#,##0.0'; c.alignment = { horizontal: 'right' } }
  else if (tipo === 'pct') { c.numFmt = '0.0"%"'; c.alignment = { horizontal: 'right' } }
  else if (tipo === 'fecha') { c.numFmt = FMT_FECHA; c.alignment = { horizontal: 'left' } }
  else if (tipo === 'fechahora') { c.numFmt = FMT_FECHAHORA; c.alignment = { horizontal: 'left' } }
}

function valorCelda(v: any, tipo?: TipoDato) {
  if (v == null || v === '') return null
  if (tipo === 'fecha' || tipo === 'fechahora') return fechaExcel(v) || null
  if (tipo === 'pesos' || tipo === 'num' || tipo === 'decimal' || tipo === 'pct') { const n = Number(v); return isNaN(n) ? null : n }
  return typeof v === 'string' ? v : String(v)
}

/** Tabla de datos con encabezado fijo, filtros, filas alternadas, estatus con color y TOTAL. */
function tablaDatos(ws: Worksheet, filaInicio: number, columnas: ColumnaExcel[], filas: any[], hoja?: HojaExcel) {
  encabezadoTabla(ws, filaInicio, columnas.map(c => c.titulo))
  columnas.forEach((c, i) => {
    const ancho = c.ancho || (c.tipo === 'fechahora' ? 17 : c.tipo === 'fecha' ? 12 : c.tipo === 'pesos' ? 14 : 16)
    ws.getColumn(i + 1).width = i === 0 && columnas.some(x => x.total) ? Math.max(ancho, 24) : ancho   // cabe "TOTAL · 1,234 registros"
  })

  filas.forEach((f, i) => {
    const row = ws.getRow(filaInicio + 1 + i)
    columnas.forEach((c, j) => {
      const cel = row.getCell(j + 1)
      cel.value = valorCelda(c.valor(f), c.tipo) as any
      formatoDe(cel, c.tipo)
      borde(cel)
      if (i % 2 === 1) relleno(cel, GRIS_FONDO)
      if (c.tipo === 'estatus' && typeof cel.value === 'string') {
        const col = ESTATUS[COLOR_ESTATUS[cel.value] || 'gris']
        relleno(cel, col[0]); cel.font = { bold: true, color: { argb: col[1] } }; cel.alignment = { horizontal: 'center' }
      }
    })
  })

  // TOTAL con SUBTOTAL(): si filtran, el total se recalcula solo con lo que se ve
  const ultima = filaInicio + filas.length
  if (filas.length && columnas.some(c => c.total)) {
    const row = ws.getRow(ultima + 1)
    row.height = 20
    columnas.forEach((c, j) => {
      const cel = row.getCell(j + 1)
      const rango = `${letra(j + 1)}${filaInicio + 1}:${letra(j + 1)}${ultima}`
      if (j === 0) cel.value = { formula: `"TOTAL · "&TEXT(SUBTOTAL(103,${rango}),"#,##0")&" registros"` } as any
      else if (c.total === 'suma') { cel.value = { formula: `SUBTOTAL(109,${rango})` } as any; formatoDe(cel, c.tipo) }
      else if (c.total === 'conteo') { cel.value = { formula: `SUBTOTAL(103,${rango})` } as any; cel.numFmt = '#,##0" registros"' }
      cel.font = { bold: true, size: 11 }
      relleno(cel, 'FFF3F4F6')
      cel.border = { top: { style: 'medium', color: { argb: NEGRO } }, bottom: { style: 'thin', color: { argb: GRIS_LINEA } } }
    })
  }
  // Semáforo de colores en los % (de un vistazo: qué se llena y qué no)
  if (hoja?.calor && filas.length) {
    columnas.forEach((c, j) => {
      if (c.tipo !== 'pct') return
      ws.addConditionalFormatting({ ref: `${letra(j + 1)}${filaInicio + 1}:${letra(j + 1)}${ultima}`, rules: [{
        type: 'colorScale', priority: 1,
        cfvo: [{ type: 'num', value: 20 }, { type: 'num', value: 50 }, { type: 'num', value: 85 }],   // rojo ≤ 20 · amarillo 50 · verde ≥ 85
        color: [{ argb: 'FFFECACA' }, { argb: 'FFFEF3C7' }, { argb: 'FFBBF7D0' }] } as any] })
    })
  }
  // Barrita gris dentro de la celda (se lee el número encima)
  if (hoja?.barras?.length && filas.length) {
    columnas.forEach((c, j) => {
      if (!hoja.barras!.includes(c.titulo)) return
      ws.addConditionalFormatting({ ref: `${letra(j + 1)}${filaInicio + 1}:${letra(j + 1)}${ultima}`, rules: [{
        type: 'dataBar', priority: 2, minLength: 0, maxLength: 100, gradient: false,
        cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 100 }], color: { argb: 'FFC7CBD3' } } as any] })
    })
  }
  ws.autoFilter = { from: { row: filaInicio, column: 1 }, to: { row: Math.max(ultima, filaInicio), column: columnas.length } }
  ws.views = [{ state: 'frozen', ySplit: filaInicio, xSplit: 0, showGridLines: false }]
  ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } }
  ws.pageSetup.printTitlesRow = `${filaInicio}:${filaInicio}`
  ws.headerFooter = { oddFooter: '&L&8Navy Training Center&R&8Página &P de &N' }
}

// ── El libro ────────────────────────────────────────────────────────────────────
export async function armarLibroNavy(def: LibroNavy, conLogo = true): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Navy Training Center CRM'
  wb.created = new Date()
  const logo = conLogo ? await cargarLogo() : null
  const logoId = logo ? wb.addImage({ base64: logo.base64, extension: 'png' }) : null
  const generado = new Date().toLocaleString('es-MX', { timeZone: TZ, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  const contexto = `${def.periodo} · ${def.sucursal} · Generado ${generado}${def.generadoPor ? ` por ${def.generadoPor}` : ''}`

  // ═══ Hoja 1: Léeme ═══
  const le = wb.addWorksheet('Léeme', { properties: { tabColor: { argb: NEGRO } } })
  le.getColumn(1).width = 28; le.getColumn(2).width = 95
  franja(wb, le, 2, def.titulo, `Navy Training Center · ${contexto}`, logoId, logo)
  let r = 5
  const fila = (k: string, v: string, negritas = true) => {
    const a = le.getCell(r, 1), b = le.getCell(r, 2)
    a.value = k; b.value = v
    a.font = { bold: negritas, size: 11 }; relleno(a, GRIS_FONDO)
    b.alignment = { wrapText: true, vertical: 'top' }; a.alignment = { vertical: 'top' }
    borde(a); borde(b)
    le.getRow(r).height = Math.max(18, Math.ceil(v.length / 95) * 15)
    r++
  }
  const subtitulo = (t: string) => {
    r++
    const c = le.getCell(r, 1); c.value = t; c.font = { bold: true, size: 13 }
    le.getRow(r).height = 22; r++
  }
  subtitulo('Qué es este reporte')
  fila('¿Qué es?', def.descripcion)
  fila('Periodo', def.periodo)
  fila('Sucursal', def.sucursal)
  fila('Filtros aplicados', def.filtros || 'Ninguno: incluye todo')
  fila('Generado', `${generado}${def.generadoPor ? ` por ${def.generadoPor}` : ''}`)
  subtitulo('Qué significa cada columna')
  def.glosario.forEach(([k, v]) => fila(k, v))
  subtitulo('Cómo leerlo')
  fila('Hojas', `"Resumen" tiene los números grandes y los desgloses. "${def.detalle.titulo || 'Detalle'}" tiene cada registro, uno por renglón.` +
               (def.extras?.length ? ` También: ${def.extras.map(e => `"${e.titulo}"`).join(', ')}.` : ''))
  fila('Colores', LEYENDA_ESTATUS)
  if (def.extras?.some(x => x.calor)) fila('Semáforo', 'En las hojas con colores: verde = alto (se llena), amarillo = medio, rojo = bajo (casi vacío). Celda en blanco = no hubo clases.')
  fila('Filtrar', `En la hoja "${def.detalle.titulo || 'Detalle'}", usa las flechitas ▾ del encabezado. El renglón TOTAL de abajo se recalcula solo con lo que dejes visible.`)
  ;(def.notas || []).forEach(n => fila('Nota', n))
  le.views = [{ showGridLines: false }]
  le.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 } }

  // ═══ Hoja 2: Resumen ═══
  const re = wb.addWorksheet('Resumen', { properties: { tabColor: { argb: NEGRO } } })
  const nK = Math.max(def.kpis.length, 4)
  for (let c = 1; c <= nK; c++) re.getColumn(c).width = 26
  franja(wb, re, nK, def.titulo, contexto, logoId, logo)
  re.getRow(5).height = 18; re.getRow(6).height = 34; re.getRow(7).height = 18
  def.kpis.forEach((k, i) => {
    const col = i + 1
    const [a, b, c] = [re.getCell(5, col), re.getCell(6, col), re.getCell(7, col)]
    a.value = k.titulo.toUpperCase()
    b.value = k.valor == null ? '—' : k.formato === 'pct' ? k.valor / 100 : k.valor
    c.value = k.pie || ''
    const fondo = k.oscuro ? NEGRO : GRIS_FONDO
    ;[a, b, c].forEach(x => { relleno(x, fondo); x.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true } })
    a.font = { size: 9, bold: true, color: { argb: k.oscuro ? 'FFBFC3CC' : GRIS_TEXTO } }
    b.font = { size: 20, bold: true, color: { argb: k.oscuro ? BLANCO : 'FF111827' } }
    b.numFmt = k.formato === 'pesos' ? FMT_PESOS_CORTO : k.formato === 'pct' ? '0.0%' : k.formato === 'estrellas' ? '0.0" ★"' : FMT_NUM
    c.font = { size: 9, bold: k.positivo != null, color: { argb: k.positivo == null ? (k.oscuro ? 'FFBFC3CC' : GRIS_TEXTO) : k.positivo ? VERDE : ROJO } }
    a.border = { top: { style: 'thick', color: { argb: NEGRO } } }
  })
  r = 10
  def.grupos.forEach(g => {
    if (!g.items.length) return
    const tituloValor = g.formato === 'pesos' ? 'Monto' : g.formato === 'pct' ? 'Porcentaje' : g.formato === 'estrellas' ? 'Promedio ★' : 'Cantidad'
    const escala = g.formato === 'pct' ? 100 : g.formato === 'estrellas' ? 5 : 0      // barra sobre 100% o sobre 5 estrellas
    const conCuenta = g.formato !== 'num' && g.items.some(x => x.cuenta != null)
    const titulos = [g.titulo, ...(conCuenta ? [g.columnaCuenta || 'Registros'] : []), tituloValor, escala ? 'Gráfica' : '% del total']
    encabezadoTabla(re, r, titulos)
    const total = g.items.reduce((s, x) => s + (Number(x.valor) || 0), 0) || 1
    const desde = r + 1
    g.items.forEach((it, i) => {
      r++
      const vals: any[] = [it.nombre, ...(conCuenta ? [it.cuenta ?? null] : []), g.formato === 'pct' ? Number(it.valor) / 100 : Number(it.valor),
                           escala ? Number(it.valor) / escala : Number(it.valor) / total]
      vals.forEach((v, j) => {
        const c = re.getCell(r, j + 1); c.value = v; borde(c)
        if (i % 2 === 1) relleno(c, GRIS_FONDO)
        if (j === 0) c.alignment = { horizontal: 'left' }
        else if (conCuenta && j === 1) c.numFmt = FMT_NUM
        else if (j === titulos.length - 2) c.numFmt = g.formato === 'pesos' ? FMT_PESOS : g.formato === 'pct' ? '0.0%' : g.formato === 'estrellas' ? '0.0' : FMT_NUM
        else if (j === titulos.length - 1) c.numFmt = g.formato === 'estrellas' ? ';;;' : '0.0%'      // en estrellas solo se ve la barra
      })
    })
    // Barra dentro de la celda del % (se ve de un vistazo qué pesa más)
    const colPct = letra(titulos.length)
    re.addConditionalFormatting({ ref: `${colPct}${desde}:${colPct}${r}`, rules: [{
      type: 'dataBar', priority: 1, minLength: 0, maxLength: 100, gradient: false,
      cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 1 }], color: { argb: 'FFC7CBD3' } } as any] })
    r += 3
  })
  re.views = [{ showGridLines: false }]
  re.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 }

  // ═══ Hoja 3: Detalle ═══
  const de = wb.addWorksheet((def.detalle.titulo || 'Detalle').slice(0, 31), { properties: { tabColor: { argb: 'FF6B7280' } } })
  franja(wb, de, def.detalle.columnas.length, def.titulo, `${contexto} · ${def.detalle.filas.length.toLocaleString('es-MX')} registros`, logoId, logo)
  notaHoja(de, def.detalle.nota)
  tablaDatos(de, 5, def.detalle.columnas, def.detalle.filas, def.detalle)

  // ═══ Hojas extra (Por producto, Por coach…) ═══
  for (const x of def.extras || []) {
    if (!x.filas.length) continue
    const nombre = x.titulo || 'Hoja'
    const ws = wb.addWorksheet(nombre.slice(0, 31), { properties: { tabColor: { argb: 'FF6B7280' } } })
    franja(wb, ws, x.columnas.length, `${def.titulo} · ${nombre}`, contexto, logoId, logo)
    notaHoja(ws, x.nota)
    tablaDatos(ws, 5, x.columnas, x.filas, x)
  }
  return wb
}

export async function descargarExcelNavy(def: LibroNavy) {
  const wb = await armarLibroNavy(def)
  const buf = await wb.xlsx.writeBuffer()
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }))
  a.download = `${def.archivo.replace(/[\\/:*?"<>|]/g, '-')}.xlsx`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}