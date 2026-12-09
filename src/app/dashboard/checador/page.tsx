'use client'
// src/app/dashboard/checador/page.tsx
// Checador de staff: la pantalla que se queda abierta en la compu de la sucursal.
// QR de un solo uso (cambia solo) + tablero del día. Escanear = registrado: ya no hay que confirmar a nadie.
// Todo cabe en la ventana: las listas se desplazan por dentro.
//
// Velocidad: la pantalla ya no espera a nada para aparecer.
//  - Tus sucursales se recuerdan: el checador se dibuja al instante y se verifica en segundo plano.
//  - El QR y el tablero se piden al mismo tiempo, en cuanto se abre.
//  - El último tablero de cada sucursal se recuerda (y se precargan las demás sucursales): al cambiar
//    de sucursal se ve al instante y se pone al día en segundo plano.
//  - Un QR que todavía sirve se reutiliza al regresar a esa sucursal.
import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useSucursal } from '@/context/SucursalContext'
import { useAuth } from '@/context/AuthContext'
import { backend, SesionRequerida } from '@/lib/backend'
import TarjetaQR, { QR } from '@/components/checador/frontdesk/TarjetaQR'
import Alertas from '@/components/checador/frontdesk/Alertas'
import ClasesHoy from '@/components/checador/frontdesk/ClasesHoy'
import AdentroAhora from '@/components/checador/frontdesk/AdentroAhora'
import Movimientos from '@/components/checador/frontdesk/Movimientos'
import { Kpi } from '@/components/checador/frontdesk/ui'
import { MOTIVOS_SISTEMA, TZ } from '@/components/checador/frontdesk/util'

// Alto de la ventana menos la barra superior del CRM (56 px) y el padding del contenido (2 × 24 px)
const ALTO = 'xl:h-[calc(100dvh-104px)]'

// ── Memoria (dura mientras el CRM esté abierto; el tablero también se guarda en el navegador por día) ──
const hoyMx = () => new Date(Date.now() - 6 * 3600 * 1000).toISOString().slice(0, 10)
const memTablero = new Map<string, any>()
const memQr = new Map<string, QR>()
const memMarca = new Map<string, string>()   // último movimiento visto por sucursal (si cambió, el QR guardado ya no sirve)
const claveTablero = (suc: string) => `navy_checador_tablero_${suc}`
function tableroGuardado(suc: string) {
  if (memTablero.has(suc)) return memTablero.get(suc)
  try {
    const c = JSON.parse(localStorage.getItem(claveTablero(suc)) || 'null')
    if (c?.dia === hoyMx()) { memTablero.set(suc, c.datos); return c.datos }      // solo si es de hoy
  } catch {}
  return null
}
function guardarTablero(suc: string, datos: any) {
  memTablero.set(suc, datos)
  try { localStorage.setItem(claveTablero(suc), JSON.stringify({ dia: hoyMx(), datos })) } catch {}
}
const pedirTablero = (suc: string) => backend(`/checador/tablero?sucursal_id=${suc}`).then(d => { guardarTablero(suc, d); return d })

export default function ChecadorPage() {
  const { sucursalId, sucursalActiva } = useSucursal()
  const { staff } = useAuth()
  const clave = staff ? `navy_checador_sucursales_${staff.id}` : null
  // null = todavía no sabemos; mientras, se confía en lo que se guardó la última vez
  const [misSucursales, setMisSucursales] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!clave) return
    try { const c = JSON.parse(localStorage.getItem(clave) || 'null'); if (Array.isArray(c)) setMisSucursales(c) } catch {}
    backend('/checador/sucursales')
      .then(r => {
        const ids = (r.sucursales || []).map((s: any) => s.id)
        setMisSucursales(ids); setError(null)
        try { localStorage.setItem(clave, JSON.stringify(ids)) } catch {}
        // Las demás sucursales se precargan en silencio: cambiar arriba se ve al instante
        ids.filter((id: string) => id !== sucursalId && !memTablero.has(id)).forEach((id: string) => pedirTablero(id).catch(() => {}))
      })
      .catch(e => {
        setError(e instanceof SesionRequerida ? 'Tu sesión venció. Vuelve a iniciar sesión.' : e.message)
        setMisSucursales([])
        try { localStorage.removeItem(clave) } catch {}
      })
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps

  if (error) return <Aviso titulo="Checador de staff" texto={error} />
  if (!sucursalId) return <Aviso titulo="Elige la sucursal de esta computadora" texto="Usa el selector de sucursal de arriba. El QR que se muestre solo sirve para esa sucursal." />
  if (misSucursales && !misSucursales.includes(sucursalId)) return <Aviso titulo={`No tienes acceso al checador de ${sucursalActiva?.nombre || 'esta sucursal'}`} texto="Elige una de tus sucursales en el selector de arriba." />

  // Aunque todavía se esté verificando: el backend valida cada QR y cada tablero, así que se dibuja ya
  return <Tablero key={sucursalId} sucursalId={sucursalId} nombre={sucursalActiva?.nombre || ''} />
}

function Aviso({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-black text-gray-900">Checador</h1>
      <div className="rounded-2xl border border-gray-200 bg-white p-10 text-center shadow-sm">
        <p className="text-lg font-bold text-gray-900">{titulo}</p>
        <p className="mt-1 text-sm text-gray-500">{texto}</p>
      </div>
    </div>
  )
}

// ══════════════════════════════════════════════════════════════════════════════

function Tablero({ sucursalId, nombre }: { sucursalId: string; nombre: string }) {
  // Arranca con lo que ya se tenía: un QR de esta sucursal que todavía sirve y el último tablero
  const [qr, setQr] = useState<QR | null>(() => {
    const q = memQr.get(sucursalId)
    return q && q.expira - Date.now() > 4000 ? q : null
  })
  const [tab, setTab] = useState<any>(() => tableroGuardado(sucursalId))
  const [ahora, setAhora] = useState(Date.now())
  const [aviso, setAviso] = useState<string | null>(null)
  const marca = useRef<string | null>(memMarca.get(sucursalId) ?? null)
  const timerQr = useRef<ReturnType<typeof setTimeout> | null>(null)

  // QR de un solo uso: se renueva antes de vencer, y al instante cuando alguien lo usa.
  // La cuenta regresiva usa el reloj de esta computadora (no el del servidor), para que no
  // marque "0 s" si la computadora tiene la hora desfasada.
  const nuevoQr = useCallback(async () => {
    if (timerQr.current) clearTimeout(timerQr.current)
    try {
      const r = await backend('/checador/qr', { body: { sucursal_id: sucursalId } })
      setQr(q => {
        const nuevo = { url: r.url, vida: r.vida_seg, expira: Date.now() + r.vida_seg * 1000, n: (q?.n || 0) + 1 }
        memQr.set(sucursalId, nuevo)
        return nuevo
      })
      timerQr.current = setTimeout(nuevoQr, Math.max(3, r.vida_seg - 2) * 1000)
    } catch (e: any) {
      // Si falla (sesión vencida, sin internet), se dice en pantalla y se reintenta solo
      setAviso(e instanceof SesionRequerida ? 'Tu sesión venció: vuelve a iniciar sesión para mostrar el QR.' : `No se pudo generar el QR: ${e.message}`)
      timerQr.current = setTimeout(nuevoQr, 5000)
    }
  }, [sucursalId])

  const cargarTablero = useCallback(async () => {
    try { setTab(await pedirTablero(sucursalId)) } catch {}
  }, [sucursalId])

  // Si había un QR que todavía sirve, se usa y se programa el siguiente; si no, uno nuevo ya
  useEffect(() => {
    const q = memQr.get(sucursalId)
    const resta = q ? q.expira - Date.now() : 0
    if (q && resta > 4000) timerQr.current = setTimeout(nuevoQr, resta - 2000)
    else nuevoQr()
    return () => { if (timerQr.current) clearTimeout(timerQr.current) }
  }, [nuevoQr, sucursalId])

  // Cada 4 s: ¿alguien checó? Si hubo un movimiento nuevo: QR nuevo y tablero al día.
  useEffect(() => {
    let vivo = true
    const revisar = async () => {
      try {
        const d = await backend(`/checador/pendientes?sucursal_id=${sucursalId}&ligero=true`)
        if (!vivo) return
        if (marca.current !== null && d.ultimo_movimiento !== marca.current) { nuevoQr(); cargarTablero() }
        marca.current = d.ultimo_movimiento
        memMarca.set(sucursalId, d.ultimo_movimiento)
      } catch {}
    }
    revisar(); cargarTablero()
    // Cada 4 s basta para renovar el QR cuando alguien checa; el tablero completo cada 30 s
    const a = setInterval(revisar, 4000)
    const b = setInterval(cargarTablero, 30000)
    return () => { vivo = false; clearInterval(a); clearInterval(b) }
  }, [sucursalId, nuevoQr, cargarTablero])

  useEffect(() => { const t = setInterval(() => setAhora(Date.now()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => { if (!aviso) return; const t = setTimeout(() => setAviso(null), 5000); return () => clearTimeout(t) }, [aviso])

  const fecha = new Date(ahora).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ }).replace(',', '')
  const [hh, mm, ss] = new Date(ahora).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: false, timeZone: TZ }).split(':')
  const k = tab?.kpis

  return (
    <div className={`flex flex-col gap-4 ${ALTO}`}>
      {/* Encabezado */}
      <div className="flex shrink-0 items-end justify-between">
        <div>
          <p className="text-sm text-gray-400">Checador de staff · {nombre}</p>
          <h1 className="mt-0.5 text-2xl font-black text-gray-900 first-letter:uppercase">{fecha}</h1>
        </div>
        <div className="text-right">
          <p className="text-4xl font-black leading-none tracking-tight text-gray-900 tabular-nums">
            {hh}:{mm}<span className="text-xl text-gray-400">:{ss}</span>
          </p>
          <p className="mt-1 text-xs text-gray-400">Hora del servidor</p>
        </div>
      </div>

      {/* Cuerpo: el QR a la izquierda y el tablero a la derecha, del mismo alto */}
      <div className="grid min-h-0 flex-1 gap-4 xl:grid-cols-[400px_minmax(0,1fr)]">
        <TarjetaQR qr={qr} ahora={ahora} ultima={tab?.ultima_entrada} />

        <section className="flex min-h-0 min-w-0 flex-col gap-3">
          <div className="grid shrink-0 grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi titulo="Adentro ahora" valor={k?.adentro} sub={k ? `${k.adentro_coaches} coaches · ${k.adentro_staff} staff` : ''} />
            <Kpi titulo="Entradas hoy" valor={k?.entradas} sub={k ? `${k.salidas} salida${k.salidas === 1 ? '' : 's'}` : ''} />
            <Kpi titulo="Clases hoy" valor={k?.clases} sub={k ? `${k.clases_terminadas} terminadas` : ''} />
            <Kpi titulo="No se registraron" valor={k?.rechazos} rojo={!!k?.rechazos}
                 sub={k?.rechazo_ejemplo ? `${k.rechazo_ejemplo.nombre || 'Alguien'} · ${MOTIVOS_SISTEMA[k.rechazo_ejemplo.motivo] || ''}` : 'Ninguno'} />
          </div>

          {(tab?.alertas || []).length > 0 && <Alertas alertas={tab.alertas} />}

          <div className="grid min-h-[420px] flex-1 gap-3 lg:grid-cols-[1.25fr_1fr] xl:min-h-0">
            <ClasesHoy clases={tab?.clases || []} />
            <div className="flex min-h-0 flex-col gap-3">
              <AdentroAhora adentro={tab?.adentro || []} />
              <Movimientos movimientos={tab?.movimientos || []} />
            </div>
          </div>
        </section>
      </div>

      <AnimatePresence>
        {aviso && (
          <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-6 left-1/2 z-[80] -translate-x-1/2 rounded-xl bg-gray-900 px-5 py-3 text-sm font-semibold text-white shadow-xl">
            {aviso}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}