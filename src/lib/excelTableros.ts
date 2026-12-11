// src/lib/excelTableros.ts — "Descargar Excel" de los 4 tableros (Dashboard, Crecimiento, Operación, Finanzas).
// Cada tablero = un libro con diseño de Navy: Léeme, Resumen (los 5 números) y una hoja por tarjeta,
// más las listas importantes (en riesgo, vencen, pagos fallidos…) igual que su descarga individual.
// Usa los datos que la pantalla ya cargó; solo las listas se piden al backend (al mismo tiempo).
import { descargarExcelNavy, LibroNavy, HojaExcel, KpiExcel } from '@/lib/excelNavy'
import { hojaDeLista } from '@/components/metricas/PanelDetalle'
import {
  Dashboard, Crecimiento, Operacion, Finanzas, Variacion, Periodo, PedidoDetalle,
  dinero, rango, mesLargo, NOMBRE_CANAL, DIAS_SEMANA,
} from '@/lib/metricas'

export interface Contexto { sucursal: string; sucursalId: string | null; periodo: Periodo; generadoPor?: string }

const CANALES = ['Navy', 'Wellhub', 'TotalPass', 'Fitpass', 'Clase muestra']
const h12 = (h: number) => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
const hoyISO = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' })
const haceDias = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' }) }
const pctDe = (a: number, b: number) => b ? Math.round((a / b) * 1000) / 10 : null

/** "+3.2 pts vs periodo anterior" y si es bueno (verde) o malo (rojo) */
export function cambio(v: Variacion | null | undefined, bueno: 'subir' | 'bajar' = 'subir'): { pie: string; positivo: boolean | null } {
  if (!v || !('valor' in v) || v.valor == null)
    return { pie: v?.tipo === 'nuevo' ? 'nuevo: no había en el periodo anterior' : 'sin periodo anterior para comparar', positivo: null }
  const signo = v.valor > 0 ? '+' : ''
  const n = Number(v.valor).toLocaleString('es-MX', { maximumFractionDigits: 1 })
  const txt = v.tipo === 'puntos' ? `${signo}${n} pts` : v.tipo === 'pct' ? `${signo}${n}%` : `${signo}${n}`
  return { pie: `${txt} vs periodo anterior`, positivo: v.valor === 0 ? null : (v.valor > 0) === (bueno === 'subir') }
}
const cambioTexto = (v: Variacion | null | undefined) => {
  const c = cambio(v)
  return c.positivo == null && !('valor' in (v || {})) ? (v?.tipo === 'nuevo' ? 'Nuevo' : '—') : c.pie.replace(' vs periodo anterior', '')
}

/** Las listas en paralelo; las vacías no se agregan */
async function listas(ctx: Contexto, pedidos: [PedidoDetalle, string, boolean][]): Promise<HojaExcel[]> {
  const hojas = await Promise.all(pedidos.filter(p => p[2]).map(([p, t]) => hojaDeLista(p, ctx.periodo, ctx.sucursalId, t)))
  return hojas.filter((h): h is HojaExcel => !!h)
}

const base = (titulo: string, que: string, P: { desde: string; hasta: string; ant_desde: string; ant_hasta: string }, ctx: Contexto) => ({
  titulo, descripcion: que,
  periodo: `${rango(P.desde, P.hasta)} (comparado con ${rango(P.ant_desde, P.ant_hasta)})`,
  sucursal: ctx.sucursal, generadoPor: ctx.generadoPor,
  archivo: `Navy · ${titulo} · ${ctx.sucursal} · ${rango(P.desde, P.hasta)}`,
  notas: ['Es lo mismo que se ve en el tablero del CRM con este periodo y esta sucursal. Las listas (en riesgo, vencen…) son de hoy.'],
})

const hojaSerie = (serie: { inicio: string; ingresos: number; nomina: number }[], agrupado: string): HojaExcel => ({
  titulo: 'Ingresos vs nómina', barras: ['Nómina % de ingresos'],
  nota: `Lo que entró contra lo que se pagó de nómina, por ${agrupado === 'day' ? 'día' : agrupado === 'week' ? 'semana' : 'mes'}.`,
  columnas: [
    { titulo: agrupado === 'day' ? 'Día' : agrupado === 'week' ? 'Semana del' : 'Mes', valor: s => s.inicio, tipo: 'fecha', ancho: 14 },
    { titulo: 'Ingresos', valor: s => s.ingresos, tipo: 'pesos', total: 'suma' },
    { titulo: 'Nómina', valor: s => s.nomina, tipo: 'pesos', total: 'suma' },
    { titulo: 'Nómina % de ingresos', valor: s => pctDe(s.nomina, s.ingresos), tipo: 'pct', ancho: 16 },
  ],
  filas: serie,
})

// ═══ Dashboard ═══════════════════════════════════════════════════════════════════════════════
export async function libroDashboard(d: Dashboard, ctx: Contexto): Promise<LibroNavy> {
  const { resumen: R, periodo: P, por_atender: A, clientes: C } = d
  const canales = [...d.canales].sort((a, b) => CANALES.indexOf(a.canal) - CANALES.indexOf(b.canal))
  const sucursales = [...d.sucursales].sort((a, b) => Number(b.ingresos) - Number(a.ingresos))
  const tablaSuc: HojaExcel = {
    titulo: 'Por sucursal', barras: ['Ocupación'],
    nota: 'Cada sucursal en el periodo. "Nuevo" = no tenía ingresos en el periodo con el que se compara.',
    columnas: [
      { titulo: 'Sucursal', valor: s => s.nombre, ancho: 22 },
      { titulo: 'Ingresos', valor: s => s.ingresos, tipo: 'pesos', total: 'suma' },
      { titulo: 'vs anterior', valor: s => cambioTexto(s.variacion?.ingresos), ancho: 12 },
      { titulo: 'Miembros', valor: s => s.miembros, tipo: 'num', total: 'suma', ancho: 11 },
      { titulo: 'Nuevos', valor: s => s.nuevos, tipo: 'num', total: 'suma', ancho: 10 },
      { titulo: 'Se fueron', valor: s => s.bajas, tipo: 'num', total: 'suma', ancho: 10 },
      { titulo: 'Churn', valor: s => s.churn, tipo: 'pct', ancho: 10 },
      { titulo: 'Ocupación', valor: s => s.ocupacion, tipo: 'pct', ancho: 14 },
      { titulo: 'Conv. muestra', valor: s => s.muestras_llegaron ? s.conversion : null, tipo: 'pct', ancho: 12 },
      { titulo: 'Nómina / ingreso', valor: s => s.nomina_pct, tipo: 'pct', ancho: 12 },
    ],
    filas: sucursales,
  }
  const serie = hojaSerie(d.serie, P.agrupado)
  return {
    ...base('Dashboard', 'La foto del negocio: ingresos, miembros, quién vino, clientes, clases muestra y lo que hay que atender hoy.', P, ctx),
    glosario: [
      ['Ingresos', 'Todo lo cobrado en el periodo (membresías, paquetes y The Galley).'],
      ['Miembros activos', 'Clientes con una membresía vigente (sin plataformas ni staff).'],
      ['Se fueron / churn', 'Clientes cuyo plan terminó y no renovaron. Churn = % mensual de los que se van; meta menos de 6%.'],
      ['Ocupación', 'Los que llegaron ÷ los lugares de las clases.'],
      ['Nómina', 'Lo que se paga de nómina como % de lo que entró.'],
      ['Por atender', 'Listas de hoy: clientes en riesgo, membresías que vencen (7 y 30 días) sin cobro automático ni otro plan comprado, pagos fallidos y clases vacías.'],
    ],
    kpis: [
      { titulo: 'Ingresos', valor: R.ingresos, formato: 'pesos', oscuro: true, ...cambio(R.variacion.ingresos) },
      { titulo: 'Miembros activos', valor: R.miembros, formato: 'num', ...cambio(R.variacion.miembros) },
      { titulo: 'Se fueron', valor: R.bajas, formato: 'num', pie: `${R.churn ?? '—'}% churn mensual · meta < 6%` },
      { titulo: 'Ocupación', valor: R.ocupacion, formato: 'pct', ...cambio(R.variacion.ocupacion) },
      { titulo: 'Nómina', valor: R.nomina_pct, formato: 'pct', pie: `de los ingresos · ${dinero(R.nomina)}${R.nomina_incompleta ? ' · incompleta' : ''}` },
    ],
    grupos: [
      { titulo: '¿Quién vino?', formato: 'num', items: canales.map(c => ({ nombre: NOMBRE_CANAL[c.canal] || c.canal, valor: Number(c.visitas) })) },
      { titulo: 'Clientes', formato: 'num', items: [
        { nombre: 'Nuevos', valor: R.nuevos }, { nombre: 'Regresaron', valor: R.regresaron },
        { nombre: 'En pausa', valor: C.en_pausa }, { nombre: 'Se fueron', valor: R.bajas }] },
      { titulo: 'Clases muestra', formato: 'num', items: R.muestras ? [
        { nombre: 'Agendadas', valor: R.muestras }, { nombre: 'Llegaron', valor: R.muestras_llegaron },
        { nombre: 'Compraron', valor: R.muestras_compraron }, { nombre: 'Siguen activos', valor: d.muestras_siguen }] : [] },
      { titulo: 'Por atender (hoy)', formato: 'num', items: [
        { nombre: 'Clientes en riesgo', valor: A.riesgo }, { nombre: 'Membresías que vencen (7 días)', valor: A.vencen },
        { nombre: 'Membresías que vencen (30 días)', valor: (A as any).vencen_30 ?? 0 },
        { nombre: 'Clases de hoy y mañana vacías', valor: A.clases_vacias }, { nombre: 'Pagos fallidos (7 días)', valor: A.pagos_fallidos }] },
    ],
    detalle: sucursales.length ? tablaSuc : serie,
    extras: [
      ...(sucursales.length ? [serie] : []),
      ...await listas(ctx, [
        [{ lista: 'riesgo' }, 'Clientes en riesgo', A.riesgo > 0],
        [{ lista: 'vencen', extra: '30' }, 'Vencen en 30 días', ((A as any).vencen_30 ?? A.vencen) > 0],
        [{ lista: 'pagos_fallidos', desde: haceDias(7), hasta: hoyISO() }, 'Pagos fallidos 7 días', A.pagos_fallidos > 0],
        [{ lista: 'clases_vacias' }, 'Clases vacías', A.clases_vacias > 0],
      ]),
    ],
  }
}

// ═══ Crecimiento ═════════════════════════════════════════════════════════════════════════════
export async function libroCrecimiento(d: Crecimiento, ctx: Contexto): Promise<LibroNavy> {
  const { resumen: R, periodo: P, retencion: RET, renovacion: REN } = d
  return {
    ...base('Crecimiento', '¿Entra más gente de la que se va, y se quedan? Nuevos, bajas, retención por mes de alta, clases muestra y paquetes.', P, ctx),
    glosario: [
      ['Nuevos', 'Clientes que compraron su primer plan en el periodo.'],
      ['Se fueron / churn', 'Clientes cuyo plan terminó y no renovaron. Churn = % mensual; meta menos de 6%.'],
      ['Retención 90 días', 'De los que entraron hace 3 meses, cuántos siguen con plan.'],
      ['Conversión muestra', 'De los que llegaron a su clase muestra, cuántos compraron un plan en los 30 días siguientes.'],
      ['Renovación', 'De los planes que terminaron en el periodo, cuántos renovaron.'],
      ['Se quedan (hoja)', 'Cada renglón = los que entraron ese mes. Cada columna = qué % seguía con plan 1, 2, 3… meses después.'],
    ],
    kpis: [
      { titulo: 'Nuevos miembros', valor: R.nuevos, formato: 'num', oscuro: true, ...cambio(d.variaciones.nuevos) },
      { titulo: 'Se fueron', valor: R.bajas, formato: 'num', pie: `${R.churn ?? '—'}% churn mensual · meta < 6%` },
      { titulo: 'Retención 90 días', valor: RET.pct, formato: 'pct',
        pie: RET.entraron ? `${RET.siguen} de ${RET.entraron} que entraron en ${mesLargo(RET.mes)} siguen` : `nadie entró en ${mesLargo(RET.mes)}` },
      { titulo: 'Conversión muestra', valor: R.conversion, formato: 'pct', ...cambio(d.variaciones.conversion) },
      { titulo: 'Renovación', valor: REN.pct, formato: 'pct', ...cambio(REN.variacion) },
    ],
    grupos: [
      { titulo: '¿Cuándo se van? (antigüedad)', formato: 'num',
        items: [...d.antiguedad_bajas].sort((a, b) => a.orden - b.orden).map(a => ({ nombre: a.grupo, valor: a.bajas })) },
      { titulo: 'Paquetes que más dejan', formato: 'pesos', columnaCuenta: 'Vendidos',
        items: [...d.paquetes].sort((a, b) => Number(b.ingreso) - Number(a.ingreso)).slice(0, 10)
          .map(p => ({ nombre: p.paquete, valor: Number(p.ingreso), cuenta: p.vendidos })) },
    ],
    detalle: {
      titulo: 'Paquetes', barras: ['Renovaron'],
      nota: 'Lo que más se vende no siempre es lo que más deja. Sin cortesías ni migraciones. Renovaron = de los que terminaron en el periodo.',
      columnas: [
        { titulo: 'Paquete', valor: p => p.paquete, ancho: 30 },
        { titulo: 'Vendidos', valor: p => p.vendidos, tipo: 'num', total: 'suma', ancho: 11 },
        { titulo: 'Terminaron', valor: p => p.vencieron, tipo: 'num', total: 'suma', ancho: 13 },
        { titulo: 'Renovaron', valor: p => p.renovaron, tipo: 'pct', ancho: 14 },
        { titulo: 'Ingreso', valor: p => p.ingreso, tipo: 'pesos', total: 'suma' },
      ],
      filas: d.paquetes,
    },
    extras: [
      {
        titulo: 'Se quedan', calor: true,
        nota: '% de los que entraron ese mes que seguía con plan N meses después. Verde = se quedan · rojo = se van.',
        columnas: [
          { titulo: 'Entraron en', valor: c => mesLargo(c.mes), ancho: 16 },
          { titulo: 'Clientes', valor: c => c.entraron, tipo: 'num', ancho: 10 },
          ...[1, 2, 3, 4, 5, 6].map(n => ({ titulo: n === 1 ? '1 mes' : `${n} meses`, tipo: 'pct' as const, ancho: 10,
            valor: (c: any) => c.celdas.find((x: any) => x.n === n)?.pct ?? null })),
        ],
        filas: d.cohortes.filter(c => c.entraron),
      },
      {
        titulo: 'Clase muestra por sucursal', barras: ['Conversión'],
        nota: 'Compró = cualquier plan pagado en los 30 días siguientes a su clase muestra.',
        columnas: [
          { titulo: 'Sucursal', valor: m => m.sucursal || 'Sin sucursal', ancho: 22 },
          { titulo: 'Muestras', valor: m => m.muestras, tipo: 'num', total: 'suma', ancho: 11 },
          { titulo: 'Llegaron', valor: m => m.llegaron, tipo: 'num', total: 'suma', ancho: 11 },
          { titulo: '% llegaron', valor: m => pctDe(m.llegaron, m.muestras), tipo: 'pct', ancho: 11 },
          { titulo: 'Compraron', valor: m => m.compraron, tipo: 'num', total: 'suma', ancho: 11 },
          { titulo: 'Conversión', valor: m => m.llegaron ? m.conversion : null, tipo: 'pct', ancho: 14 },
          { titulo: 'Días a compra', valor: m => m.dias, tipo: 'decimal', ancho: 11 },
        ],
        filas: d.muestras_sucursales,
      },
      ...await listas(ctx, [
        [{ lista: 'riesgo' }, 'Clientes en riesgo', true],
        [{ lista: 'nuevos' }, 'Nuevos', R.nuevos > 0],
        [{ lista: 'bajas' }, 'Se fueron', R.bajas > 0],
        [{ lista: 'renovaciones' }, 'Renovaciones', REN.vencieron > 0],
      ]),
    ],
  }
}

// ═══ Operación ═══════════════════════════════════════════════════════════════════════════════
export async function libroOperacion(d: Operacion, ctx: Contexto): Promise<LibroNavy> {
  const K = d.kpis, P = d.periodo
  const horas = [...new Set(d.mapa.map(m => m.hora))].sort((a, b) => a - b)
  const canales = CANALES.filter(c => d.rooms.some(r => r.canales[c]))
  const porDiaHora = (campo: 'ocupacion' | 'clases') => DIAS_SEMANA.map((dia, i) => Object.fromEntries([['dia', dia],
    ...horas.map(h => [h, d.mapa.find(m => m.dia === i + 1 && m.hora === h)?.[campo] ?? null])]))
  return {
    ...base('Operación', '¿Se llenan las clases y rinde el equipo? Ocupación por día y hora, rooms, clases, horarios flojos y coaches.', P, ctx),
    glosario: [
      ['Ocupación', 'Los que llegaron ÷ los lugares de la clase. 100% = clase llena.'],
      ['No-show', 'De los que reservaron, cuántos no llegaron.'],
      ['Clases llenas / casi vacías', 'Llenas: 90% o más de ocupación. Casi vacías: menos de 30%.'],
      ['Asistentes por clase', 'Promedio de personas que llegaron a cada clase.'],
      ['Costo por clase / por asistente', 'Lo que se le paga al coach (tarifa + bono) por clase, y eso dividido entre los que llegaron.'],
      ['Checó', 'De las clases del coach, en cuántas checó su entrada a tiempo en el checador.'],
      ['Calificación ★', 'Promedio de estrellas (1 a 5) que pusieron los clientes en la app. Calificaciones = cuántos calificaron.'],
      ['Horario flojo', 'Mismo día, hora y clase que se repite en el periodo con menos del 30% de ocupación en promedio: candidato a mover o juntar.'],
      ['Canales (hoja Rooms)', 'De dónde vino la gente: Navy (miembros), Wellhub, TotalPass, Fitpass y clase muestra.'],
    ],
    kpis: [
      { titulo: 'Ocupación', valor: K.ocupacion, formato: 'pct', oscuro: true, ...cambio(K.var_ocupacion) },
      { titulo: 'No-show', valor: K.no_show, formato: 'pct', ...cambio(K.var_no_show, 'bajar') },
      { titulo: 'Clases dadas', valor: K.clases, formato: 'num', pie: `${K.llenas} llenas · ${K.vacias} casi vacías` },
      { titulo: 'Costo por clase', valor: K.costo_clase, formato: 'pesos',
        pie: K.costo_asistente == null ? 'coach + bono' : `${dinero(K.costo_asistente)} por asistente` },
      { titulo: 'Coaches checaron', valor: K.checaron, formato: 'pct',
        pie: K.sin_checar ? `${K.sin_checar} de ${K.clases_coach} clases sin checar` : `todas las ${K.clases_coach} clases checadas` },
    ],
    grupos: [
      { titulo: 'Ocupación por room', formato: 'pct', columnaCuenta: 'Clases',
        items: d.rooms.map(r => ({ nombre: `${r.sucursal} · ${r.room}`, valor: r.ocupacion ?? 0, cuenta: r.clases })) },
      { titulo: 'Clases más dadas', formato: 'num', items: d.clases_nombre.slice(0, 12).map(c => ({ nombre: c.nombre, valor: c.clases })) },
    ],
    detalle: {
      titulo: 'Clases', barras: ['Ocupación'],
      nota: 'Cada clase del periodo: cuántas veces se dio, cuánta gente llega y qué tanto se llena.',
      columnas: [
        { titulo: 'Clase', valor: c => c.nombre, ancho: 30 },
        { titulo: 'Veces', valor: c => c.clases, tipo: 'num', total: 'suma', ancho: 10 },
        { titulo: 'Asistentes por clase', valor: c => c.promedio, tipo: 'decimal', ancho: 13 },
        { titulo: 'Ocupación', valor: c => c.ocupacion, tipo: 'pct', ancho: 14 },
        { titulo: 'No-show', valor: c => c.no_show, tipo: 'pct', ancho: 11 },
        { titulo: 'Calificación ★', valor: c => c.rating, tipo: 'decimal', ancho: 12 },
        { titulo: 'Calificaciones', valor: c => c.resenas, tipo: 'num', total: 'suma', ancho: 13 },
      ],
      filas: d.clases_nombre,
    },
    extras: [
      {
        titulo: 'Cuándo se llena', calor: true,
        nota: '% de ocupación promedio por día y hora. Verde = se llena · amarillo = medio · rojo = casi vacío · blanco = no hubo clases.',
        columnas: [{ titulo: 'Día', valor: f => f.dia, ancho: 12 },
          ...horas.map(h => ({ titulo: h12(h), valor: (f: any) => f[h], tipo: 'pct' as const, ancho: 9 }))],
        filas: porDiaHora('ocupacion'),
      },
      {
        titulo: 'Cuántas clases por horario',
        nota: 'Cuántas clases se dieron en cada día y hora (para saber si el % de la hoja anterior es de 1 clase o de muchas).',
        columnas: [{ titulo: 'Día', valor: f => f.dia, ancho: 12 },
          ...horas.map(h => ({ titulo: h12(h), valor: (f: any) => f[h], tipo: 'num' as const, ancho: 9 }))],
        filas: porDiaHora('clases'),
      },
      {
        titulo: 'Rooms', barras: ['Ocupación'],
        nota: 'Quién ocupa cada room: lugares, clases, ocupación y cuántas visitas vinieron de cada canal.',
        columnas: [
          { titulo: 'Sucursal', valor: r => r.sucursal, ancho: 20 },
          { titulo: 'Room', valor: r => r.room, ancho: 18 },
          { titulo: 'Lugares', valor: r => r.cupo, tipo: 'num', ancho: 10 },
          { titulo: 'Clases', valor: r => r.clases, tipo: 'num', total: 'suma', ancho: 10 },
          { titulo: 'Ocupación', valor: r => r.ocupacion, tipo: 'pct', ancho: 14 },
          ...canales.map(c => ({ titulo: NOMBRE_CANAL[c] || c, valor: (r: any) => r.canales[c] || 0, tipo: 'num' as const, total: 'suma' as const, ancho: 13 })),
        ],
        filas: d.rooms,
      },
      {
        titulo: 'Horarios flojos', barras: ['Ocupación'],
        nota: 'Se repiten y casi no llegan (menos del 30% en promedio): candidatos a mover de horario o juntar.',
        columnas: [
          { titulo: 'Día', valor: f => DIAS_SEMANA[f.dia - 1], ancho: 12 },
          { titulo: 'Hora', valor: f => f.hora, ancho: 10 },
          { titulo: 'Clase', valor: f => f.nombre, ancho: 28 },
          { titulo: 'Sucursal', valor: f => f.sucursal, ancho: 20 },
          { titulo: 'Veces en el periodo', valor: f => f.veces, tipo: 'num', ancho: 12 },
          { titulo: 'Ocupación', valor: f => f.ocupacion, tipo: 'pct', ancho: 14 },
        ],
        filas: d.flojos,
      },
      {
        titulo: 'Coaches', barras: ['Ocupación', 'Checó'],
        nota: 'Todos los coaches del periodo: lo que cuesta cada uno contra la gente que mueve.',
        columnas: [
          { titulo: 'Coach', valor: c => c.nombre, ancho: 24 },
          { titulo: 'Nivel', valor: c => c.nivel || '—', ancho: 11 },
          { titulo: 'Clases', valor: c => c.clases, tipo: 'num', total: 'suma', ancho: 10 },
          { titulo: 'Asistentes por clase', valor: c => c.promedio, tipo: 'decimal', ancho: 13 },
          { titulo: 'Ocupación', valor: c => c.ocupacion, tipo: 'pct', ancho: 14 },
          { titulo: 'Costo por asistente', valor: c => c.costo_asistente, tipo: 'pesos', ancho: 14 },
          { titulo: 'Calificación ★', valor: c => c.rating, tipo: 'decimal', ancho: 12 },
          { titulo: 'Calificaciones', valor: c => c.resenas, tipo: 'num', total: 'suma', ancho: 13 },
          { titulo: 'Checó', valor: c => c.checo, tipo: 'pct', ancho: 12 },
        ],
        filas: d.coaches,
      },
      ...await listas(ctx, [
        [{ lista: 'sin_checar' }, 'Clases sin checar', K.sin_checar > 0],
        [{ lista: 'no_show' }, 'No-show', (K.no_show ?? 0) > 0],
      ]),
    ],
  }
}

// ═══ Finanzas ════════════════════════════════════════════════════════════════════════════════
export async function libroFinanzas(d: Finanzas, ctx: Contexto): Promise<LibroNavy> {
  const { kpis: K, periodo: P, galley: G, fallidos: F } = d
  const otros = K.ingresos - K.membresias - K.galley
  const estado = [
    { concepto: 'Ingresos de membresías y paquetes', monto: K.membresias, tipo: 'Entra' },
    { concepto: 'Ingresos de The Galley', monto: K.galley, tipo: 'Entra' },
    ...(Math.abs(otros) >= 1 ? [{ concepto: 'Otros ingresos', monto: otros, tipo: 'Entra' }] : []),
    { concepto: '(−) Nómina', monto: -K.nomina, tipo: K.nomina_incompleta ? 'Sale · incompleta' : 'Sale' },
    { concepto: '(−) Comisiones de cobro con tarjeta', monto: -K.comisiones, tipo: 'Sale' },
    { concepto: '(−) Insumos de The Galley', monto: -K.costo_galley, tipo: 'Sale' },
  ]
  return {
    ...base('Finanzas', '¿Cuánto entra, cuánto se va y qué queda? Resultado, sucursales, métodos de pago, cobros que vienen, The Galley y pagos fallidos.', P, ctx),
    glosario: [
      ['Resultado', 'Ingresos − nómina − comisiones − insumos de The Galley. No incluye renta, servicios ni lo que pagan Wellhub y TotalPass: no están en el sistema.'],
      ['Margen', 'Resultado ÷ ingresos.'],
      ['Comisiones', 'Lo que cobra Stripe por cada pago con tarjeta (estimado si Stripe no lo reportó).'],
      ['Entran próx. 30 días', 'Lo que se espera cobrar: con cobro automático (seguro) y los que vencen y podrían renovar.'],
      ['Pagos fallidos', 'Cobros que el banco rechazó. Recuperado = después sí se cobró.'],
    ],
    notas: ['Es lo mismo que se ve en el tablero del CRM con este periodo y esta sucursal.',
            'Las cantidades en negativo (−) son lo que sale. El renglón TOTAL de la hoja "Resultado" es el resultado del periodo.'],
    kpis: [
      { titulo: 'Ingresos', valor: K.ingresos, formato: 'pesos', oscuro: true, ...cambio(K.var_ingresos) },
      { titulo: 'Nómina', valor: K.nomina, formato: 'pesos', pie: `${K.nomina_pct ?? '—'}% de lo que entró${K.nomina_incompleta ? ' · incompleta' : ''}` },
      { titulo: 'Comisiones y costos', valor: K.comisiones + K.costo_galley, formato: 'pesos',
        pie: `tarjeta ${dinero(K.comisiones)} · insumos Galley ${dinero(K.costo_galley)}` },
      { titulo: 'Resultado', valor: K.resultado, formato: 'pesos', ...cambio(K.var_resultado),
        ...(K.margen != null ? { pie: `margen ${K.margen}% · ${cambio(K.var_resultado).pie}` } : {}) },
      { titulo: 'Entran próx. 30 días', valor: K.proximos_30, formato: 'pesos',
        pie: K.proximos_30 ? `${Math.round((K.proximos_auto / K.proximos_30) * 100)}% con cobro automático` : '—' },
    ] as KpiExcel[],
    grupos: [
      { titulo: '¿De dónde viene el dinero?', formato: 'pesos', items: d.origen.map(o => ({ nombre: o.nombre, valor: o.monto })) },
      { titulo: 'Método de pago', formato: 'pesos', columnaCuenta: 'Pagos', items: d.metodos.map(m => ({ nombre: m.metodo, valor: m.monto, cuenta: m.pagos })) },
      { titulo: 'The Galley · lo más vendido', formato: 'pesos', columnaCuenta: 'Piezas', items: G.top.map(x => ({ nombre: x.producto, valor: x.monto, cuenta: x.piezas })) },
      { titulo: 'Pagos fallidos', formato: 'num', items: [
        { nombre: 'Fallaron', valor: F.fallaron }, { nombre: 'Se recuperaron', valor: F.recuperados }] },
    ],
    detalle: {
      titulo: 'Resultado',
      nota: 'Estado de resultados del periodo: lo que entra (+) y lo que sale (−). El TOTAL es el resultado.',
      columnas: [
        { titulo: 'Concepto', valor: e => e.concepto, ancho: 40 },
        { titulo: 'Monto', valor: e => e.monto, tipo: 'pesos', total: 'suma', ancho: 16 },
        { titulo: 'Tipo', valor: e => e.tipo, ancho: 18 },
      ],
      filas: estado,
    },
    extras: [
      ...(d.sucursales.length > 1 ? [{
        titulo: 'Por sucursal', barras: ['Margen'],
        nota: 'Cada sucursal como un negocio: lo que entra, lo que sale y lo que queda.',
        columnas: [
          { titulo: 'Sucursal', valor: (s: any) => s.nombre, ancho: 22 },
          { titulo: 'Ingresos', valor: (s: any) => s.ingresos, tipo: 'pesos' as const, total: 'suma' as const },
          { titulo: 'Nómina', valor: (s: any) => s.nomina, tipo: 'pesos' as const, total: 'suma' as const },
          { titulo: 'Comisiones', valor: (s: any) => s.comisiones, tipo: 'pesos' as const, total: 'suma' as const },
          { titulo: 'Insumos Galley', valor: (s: any) => s.costo_galley, tipo: 'pesos' as const, total: 'suma' as const },
          { titulo: 'Resultado', valor: (s: any) => s.resultado, tipo: 'pesos' as const, total: 'suma' as const },
          { titulo: 'Margen', valor: (s: any) => s.margen, tipo: 'pct' as const, ancho: 14 },
          { titulo: 'Nómina incompleta', valor: (s: any) => s.incompleta ? 'Sí' : 'No', ancho: 12 },
        ],
        filas: d.sucursales,
      }] : []),
      hojaSerie(d.serie, P.agrupado),
      {
        titulo: 'Métodos de pago',
        columnas: [
          { titulo: 'Método', valor: m => m.metodo, ancho: 22 },
          { titulo: 'Pagos', valor: m => m.pagos, tipo: 'num', total: 'suma', ancho: 10 },
          { titulo: 'Monto', valor: m => m.monto, tipo: 'pesos', total: 'suma' },
          { titulo: 'Comisión', valor: m => m.comision, tipo: 'pesos', total: 'suma' },
        ],
        filas: d.metodos,
      },
      {
        titulo: 'Cobros próximas semanas',
        nota: 'Lo que se espera cobrar por semana: automático (Stripe lo cobra solo) y si renuevan (vencen sin cobro automático).',
        columnas: [
          { titulo: 'Semana del', valor: p => p.inicio, tipo: 'fecha', ancho: 14 },
          { titulo: 'Automático', valor: p => p.automatico, tipo: 'pesos', total: 'suma' },
          { titulo: 'Si renuevan', valor: p => p.vencen, tipo: 'pesos', total: 'suma' },
          { titulo: 'Total', valor: p => p.automatico + p.vencen, tipo: 'pesos', total: 'suma' },
        ],
        filas: d.proximos,
      },
      {
        titulo: 'The Galley',
        nota: `Vendido ${dinero(G.ventas)} en ${G.tickets} tickets · insumos ${dinero(G.costo)} · margen ${G.margen ?? '—'}%.`,
        columnas: [
          { titulo: 'Producto', valor: x => x.producto, ancho: 30 },
          { titulo: 'Piezas', valor: x => x.piezas, tipo: 'num', total: 'suma', ancho: 10 },
          { titulo: 'Monto', valor: x => x.monto, tipo: 'pesos', total: 'suma' },
        ],
        filas: G.top,
      },
      ...await listas(ctx, [
        [{ lista: 'pagos_fallidos' }, 'Pagos fallidos', F.fallaron > 0],
        [{ lista: 'proximos_cobros' }, 'Próximos cobros', K.proximos_30 > 0],
        [{ lista: 'galley_pendientes' }, 'Galley sin confirmar', G.pendientes > 0],
      ]),
    ],
  }
}

/** Lo que llama el botón "Descargar Excel" de cada tablero */
export async function descargarTablero(cual: 'dashboard' | 'crecimiento' | 'operacion' | 'finanzas', datos: any, ctx: Contexto) {
  const armar = { dashboard: libroDashboard, crecimiento: libroCrecimiento, operacion: libroOperacion, finanzas: libroFinanzas }[cual]
  await descargarExcelNavy(await armar(datos, ctx))
}