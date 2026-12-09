'use client'
import { useState, useEffect, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { X, Search, User, Wallet, Loader2 } from 'lucide-react'
import { logActividad } from '@/lib/log-actividad'
import { useAuth } from '@/context/AuthContext'

interface Props {
  carrito:       any[]
  total:         number
  sucursalId:    string | null
  onClose:       () => void
  onVentaCreada: () => void
}

type Metodo = 'tarjeta' | 'terminal'
const BACKEND = process.env.NEXT_PUBLIC_BACKEND_URL

async function api(path: string, method: 'GET' | 'POST' = 'GET', body?: any) {
  const { data: { session } } = await supabase.auth.getSession()
  let res: Response
  try {
    res = await fetch(`${BACKEND}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token ?? ''}` },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch {
    // No hubo respuesta (internet o servidor caído): NO se sabe si el cobro pasó
    throw Object.assign(new Error('No se pudo conectar con el servidor'), { incierto: true })
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.detail || 'No se pudo cobrar'), { status: res.status, incierto: res.status >= 500 })
  return data
}

export default function ModalNuevaVenta({ carrito, total, sucursalId, onClose, onVentaCreada }: Props) {
  const [metodoPago,      setMetodoPago]      = useState<Metodo>('terminal')
  const [numeroOperacion, setNumeroOperacion] = useState('')
  const [busquedaCliente, setBusquedaCliente] = useState('')
  const [clienteSel,      setClienteSel]      = useState<any>(null)
  const [clientes,        setClientes]        = useState<any[]>([])
  const [tarjeta,         setTarjeta]         = useState<any>(null)
  const [revisando,       setRevisando]       = useState(false)
  const [procesando,      setProcesando]      = useState(false)
  const [error,           setError]           = useState('')
  const { staff } = useAuth()

  // Promociones de The Galley: precio de cada producto (cambia si el cliente es nuevo o staff)
  const [promos, setPromos] = useState<Record<string, any>>({})
  useEffect(() => {
    api('/promociones/precios', 'POST', { cliente_id: clienteSel?.id || null, sucursal_id: sucursalId,
      items: carrito.map(i => ({ tipo: 'producto', id: i.id, precio: i.precio_sucursal })) })
      .then(r => setPromos(r.precios || {})).catch(() => setPromos({}))
  }, [clienteSel?.id])
  const precioDe = (i: any) => Number(promos[i.id]?.precio_final ?? i.precio_sucursal)
  const totalFinal = carrito.reduce((t, i) => t + precioDe(i) * i.cantidad, 0)
  const ahorro = total - totalFinal

  // Monto a cobrar: por defecto el total, pero se puede cambiar (descuento, cortesía, ajuste), igual que en membresías.
  // null = sigue al total (se actualiza solo si cambia por una promoción al elegir cliente).
  const [montoManual, setMontoManual] = useState<string | null>(null)
  const montoCobro = montoManual === null ? totalFinal : Number(montoManual)
  const montoValido = Number.isFinite(montoCobro) && montoCobro > 0
  const montoEditado = montoManual !== null && montoValido && montoCobro !== totalFinal

  // Busca 300 ms después de dejar de teclear (antes, una consulta por cada letra)
  const timerBusqueda = useRef<ReturnType<typeof setTimeout> | null>(null)
  const buscarCliente = (q: string) => {
    setBusquedaCliente(q)
    if (timerBusqueda.current) clearTimeout(timerBusqueda.current)
    const texto = q.replace(/[,()%*\\]/g, ' ').trim()
    if (texto.length < 2) { setClientes([]); return }
    timerBusqueda.current = setTimeout(async () => {
      const { data } = await supabase.from('clientes').select('id, nombre_completo, email')
        .or(`nombre_completo.ilike.%${texto}%,email.ilike.%${texto}%`).limit(5)
      setClientes(data || [])
    }, 300)
  }

  // Al elegir cliente, se revisa si tiene tarjeta guardada (y se propone cobrarle ahí)
  const elegirCliente = async (c: any) => {
    setClienteSel(c); setClientes([]); setTarjeta(null); setError('')
    setRevisando(true)
    try {
      const op = await api(`/cobros/opciones/${c.id}`)
      setTarjeta(op.tarjeta)
      if (op.tarjeta) setMetodoPago('tarjeta')
    } catch { setTarjeta(null) }
    setRevisando(false)
  }

  const quitarCliente = () => {
    setClienteSel(null); setBusquedaCliente(''); setTarjeta(null)
    if (metodoPago === 'tarjeta') setMetodoPago('terminal')
  }

  // Antes: una llamada a la base por CADA ingrediente de CADA pieza, una tras otra
  // (3 smoothies de 6 ingredientes = 18 llamadas en fila). Ahora se suma lo que lleva cada insumo
  // y se descuenta todo al mismo tiempo. El total descontado es exactamente el mismo.
  const descontarInventario = async () => {
    const porInsumo: Record<string, number> = {}
    const llamadas: PromiseLike<any>[] = []
    for (const item of carrito) {
      if (item.tipo === 'con_receta') {
        for (const ing of (item.receta_ingredientes || [])) {
          if (!ing.insumo_id) continue
          porInsumo[ing.insumo_id] = (porInsumo[ing.insumo_id] || 0) + Number(ing.cantidad || 0) * item.cantidad
        }
      } else if (item.tipo === 'simple') {
        llamadas.push(supabase.rpc('decrementar_inventario_producto', {
          p_producto_id: item.id, p_sucursal_id: sucursalId, p_cantidad: item.cantidad,
        }))
      }
    }
    for (const [insumo, cantidad] of Object.entries(porInsumo)) {
      llamadas.push(supabase.rpc('decrementar_inventario', {
        p_insumo_id: insumo, p_sucursal_id: sucursalId, p_cantidad: cantidad,
      }))
    }
    const res = await Promise.all(llamadas)
    const fallo = res.find((x: any) => x?.error)
    if (fallo) console.error('No se pudo descontar inventario:', fallo.error)
  }

  const handleCobrar = async () => {
    if (!sucursalId) { setError('Elige una sucursal antes de cobrar: toda venta de The Galley se guarda en una sucursal.'); return }
    if (!montoValido) { setError('Escribe un monto a cobrar mayor a $0.'); return }
    if (metodoPago === 'terminal' && !numeroOperacion.trim()) { setError('Escribe el número de operación del ticket de la terminal.'); return }
    if (metodoPago === 'tarjeta' && (!clienteSel || !tarjeta)) return
    setProcesando(true); setError('')

    // 1. Venta (con tarjeta queda pendiente hasta que el cobro pase)
    const { data: venta, error: errVenta } = await supabase.from('ventas').insert({
      sucursal_id:      sucursalId,
      cliente_id:       clienteSel?.id || null,
      total:            montoCobro,
      metodo_pago:      metodoPago,
      numero_operacion: numeroOperacion.trim() || null,
      estatus:          metodoPago === 'tarjeta' ? 'Pendiente' : 'Completada',
    }).select().single()
    if (!venta) {
      // Se muestra el motivo real (antes solo decía "No se pudo registrar la venta")
      setError(`No se pudo registrar la venta${errVenta?.message ? `: ${errVenta.message}` : '.'}`)
      setProcesando(false); return
    }

    const { error: errItems } = await supabase.from('venta_items').insert(carrito.map(i => ({
      venta_id: venta.id, producto_id: i.id, cantidad: i.cantidad,
      precio_unitario: precioDe(i), subtotal: precioDe(i) * i.cantidad,
    })))
    if (errItems) console.error('No se guardaron los productos de la venta:', errItems)
    if (Object.keys(promos).length) {
      api('/promociones/uso-venta', 'POST', { venta_id: venta.id, cliente_id: clienteSel?.id || null,
        items: carrito.filter(i => promos[i.id]).map(i => ({ producto_id: i.id, promocion_id: promos[i.id].promocion_id,
          precio_original: i.precio_sucursal * i.cantidad, precio_final: precioDe(i) * i.cantidad })) }).catch(() => {})
    }

    // 2. Cobro a su tarjeta guardada (manda comprobante y notificación al cliente)
    if (metodoPago === 'tarjeta') {
      try {
        await api('/stripe/cobrar-tarjeta', 'POST', {
          cliente_id: clienteSel.id, monto: montoCobro, sucursal_id: sucursalId, venta_id: venta.id,
          concepto: `The Galley · ${carrito.map(i => `${i.nombre} ×${i.cantidad}`).join(', ')}`.slice(0, 200),
        })
        await supabase.from('ventas').update({ estatus: 'Completada' }).eq('id', venta.id)
      } catch (e: any) {
        if (e.incierto) {
          // No se sabe si se cobró: la venta se queda "Pendiente" para revisarla, y NO se debe volver a cobrar a ciegas
          setError(`${e.message}. No sabemos si el cobro pasó: antes de volver a intentar, revisa en Pagos del cliente (o en Stripe) si ya aparece. La venta quedó como "Pendiente".`)
        } else {
          // La tarjeta fue rechazada: aquí sí se sabe que no se cobró
          await supabase.from('ventas').update({ estatus: 'Cancelada' }).eq('id', venta.id)
          setError(`${e.message}. No se le cobró. Cobra con terminal o pide que actualice su tarjeta en la app (Perfil → Métodos de pago).`)
        }
        setProcesando(false)
        return
      }
    }

    // 3. Inventario
    await descontarInventario()

    // 4. Comprobante por correo (con tarjeta ya lo mandó Stripe)
    if (clienteSel?.email && metodoPago !== 'tarjeta') {
      fetch('/api/degali/comprobante', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ventaId: venta.id, email: clienteSel.email, nombre: clienteSel.nombre_completo,
          carrito: carrito.map(i => ({ ...i, precio_sucursal: precioDe(i) })), total: montoCobro, metodoPago, numeroOperacion, sucursalId,
        }),
      }).catch(() => {})
    }

    logActividad({
      tipo:        'venta_galley',
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} registró venta de $${montoCobro}${montoEditado ? ` (total original $${totalFinal}, monto ajustado)` : ''} (${metodoPago === 'tarjeta' ? 'tarjeta guardada' : metodoPago})${clienteSel ? ` para "${clienteSel.nombre_completo}"` : ''}`,
      tabla:       'ventas',
      accion:      'INSERT',
      metadata:    {
        venta_id: venta.id, total: montoCobro, total_original: totalFinal, monto_ajustado: montoEditado, ahorro, metodo: metodoPago, cliente_id: clienteSel?.id || null,
        productos: carrito.map(i => ({ nombre: i.nombre, cantidad: i.cantidad })),
      },
      sucursal_id: sucursalId,
      staff_id:    staff?.id,
    })?.catch?.(() => {})
    setProcesando(false)
    onVentaCreada()
  }

  const metodos: { key: Metodo; label: string; disponible: boolean }[] = [
    { key: 'tarjeta',  label: '💳 Su tarjeta', disponible: !!tarjeta },
    { key: 'terminal', label: '🏧 Terminal',   disponible: true },
  ]

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-md z-10 overflow-hidden">

        <div className="flex items-center justify-between px-6 py-5 border-b border-gray-100">
          <h3 className="text-lg font-black text-gray-900">Cobrar orden</h3>
          <button onClick={onClose} className="p-1.5 hover:bg-gray-100 rounded-lg text-gray-400"><X size={16} /></button>
        </div>

        <div className="px-6 py-5 space-y-5">
          {/* Resumen */}
          <div className="bg-gray-50 rounded-xl p-4 space-y-2">
            <p className="text-xs font-black text-gray-400 uppercase tracking-wide mb-3">Resumen</p>
            {carrito.map(i => (
              <div key={i.id} className="flex justify-between text-sm gap-2">
                <span className="text-gray-600">{i.nombre} ×{i.cantidad}{promos[i.id] && <span className="ml-1 text-[10px] font-bold text-emerald-600">🏷️ promo</span>}</span>
                <span className="font-bold text-gray-900 whitespace-nowrap">
                  {promos[i.id] && <s className="text-gray-400 font-normal mr-1.5">${(i.precio_sucursal * i.cantidad).toLocaleString('es-MX')}</s>}
                  ${(precioDe(i) * i.cantidad).toLocaleString('es-MX')}
                </span>
              </div>
            ))}
            <div className="border-t border-gray-200 pt-2 flex justify-between">
              <span className="font-black text-gray-900">Total</span>
              <span className="text-xl font-black text-gray-900">${totalFinal.toLocaleString('es-MX')}</span>
            </div>
            {ahorro > 0 && <p className="text-xs text-emerald-700 text-right font-bold">Ahorra ${ahorro.toLocaleString('es-MX')} con promoción</p>}
          </div>

          {/* Monto a cobrar (editable) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-black text-gray-500 uppercase tracking-wide">Monto a cobrar</p>
              {montoManual !== null && (
                <button onClick={() => setMontoManual(null)} className="text-[11px] font-bold text-indigo-600 hover:underline">
                  Volver a ${totalFinal.toLocaleString('es-MX')}
                </button>
              )}
            </div>
            <div className={`flex items-center gap-2 border rounded-xl px-4 py-2.5 ${montoValido ? 'border-gray-200 focus-within:border-gray-400' : 'border-red-300 bg-red-50/40'}`}>
              <span className="text-gray-400 font-bold">$</span>
              <input type="number" inputMode="decimal" min="0" step="any" value={montoManual ?? String(totalFinal)}
                onChange={e => { setMontoManual(e.target.value); setError('') }}
                className="flex-1 outline-none text-sm font-bold text-gray-900 bg-transparent" />
            </div>
            {montoEditado && <p className="text-[11px] text-amber-700">El monto es distinto al total de la orden (${totalFinal.toLocaleString('es-MX')}); se registra lo que escribas.</p>}
          </div>

          {/* Cliente */}
          <div className="space-y-2">
            <p className="text-xs font-black text-gray-500 uppercase tracking-wide">Cliente</p>
            {clienteSel ? (
              <div className="bg-indigo-50 border border-indigo-100 rounded-xl px-4 py-3 space-y-2">
                <div className="flex items-center gap-3">
                  <User size={16} className="text-indigo-500" />
                  <div className="flex-1">
                    <p className="text-sm font-bold text-indigo-900">{clienteSel.nombre_completo}</p>
                    <p className="text-xs text-indigo-500">{clienteSel.email}</p>
                  </div>
                  <button onClick={quitarCliente} className="text-indigo-400 hover:text-indigo-600"><X size={14} /></button>
                </div>
                <p className="text-[11px] text-indigo-700 flex items-center gap-1.5">
                  {revisando ? <><Loader2 size={11} className="animate-spin" /> Revisando su tarjeta…</>
                    : tarjeta ? <><Wallet size={11} /> Tiene {tarjeta.marca} •••• {tarjeta.ultimos4} guardada</>
                    : 'No tiene tarjeta guardada'}
                </p>
              </div>
            ) : (
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input placeholder="Buscar cliente (para cobrar a su tarjeta)..."
                  className="w-full pl-9 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:border-gray-400"
                  value={busquedaCliente} onChange={e => buscarCliente(e.target.value)} />
                {clientes.length > 0 && (
                  <div className="absolute top-full left-0 right-0 bg-white border border-gray-200 rounded-xl shadow-lg mt-1 z-10 overflow-hidden">
                    {clientes.map(c => (
                      <button key={c.id} onClick={() => elegirCliente(c)}
                        className="w-full flex items-center gap-3 px-4 py-3 hover:bg-gray-50 text-left text-sm">
                        <User size={14} className="text-gray-400" />
                        <div><p className="font-bold text-gray-900">{c.nombre_completo}</p><p className="text-xs text-gray-400">{c.email}</p></div>
                      </button>
                    ))}
                    <button onClick={() => { setClientes([]); setBusquedaCliente('') }}
                      className="w-full px-4 py-2.5 text-xs text-gray-400 hover:bg-gray-50 border-t border-gray-100">Continuar sin cliente</button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Método de pago */}
          <div className="space-y-2">
            <p className="text-xs font-black text-gray-500 uppercase tracking-wide">Método de pago</p>
            <div className="grid grid-cols-2 gap-2">
              {metodos.map(m => (
                <button key={m.key} disabled={!m.disponible} onClick={() => setMetodoPago(m.key)}
                  className={`py-3 rounded-xl text-sm font-bold border-2 transition ${
                    metodoPago === m.key ? 'border-gray-900 bg-gray-900 text-white'
                    : m.disponible ? 'border-gray-200 text-gray-600 hover:border-gray-400' : 'border-gray-100 text-gray-300 cursor-not-allowed'}`}>
                  {m.label}
                </button>
              ))}
            </div>
            {metodoPago === 'tarjeta' && tarjeta && (
              <p className="text-xs text-emerald-700 bg-emerald-50 rounded-lg px-3 py-2">
                Se cobra a su {tarjeta.marca} •••• {tarjeta.ultimos4} y le llega el comprobante a su app y correo.
              </p>
            )}
            {metodoPago === 'terminal' && (
              <div className="space-y-1">
                <input placeholder="Número de operación *" autoFocus inputMode="numeric"
                  className={`w-full border rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 ${numeroOperacion.trim() ? 'border-gray-200' : 'border-amber-300 bg-amber-50/40'}`}
                  value={numeroOperacion} onChange={e => { setNumeroOperacion(e.target.value); setError('') }}
                  onKeyDown={e => { if (e.key === 'Enter') handleCobrar() }} />
                <p className="text-[11px] text-gray-400">Viene impreso en el ticket de la terminal (folio u operación). Sin él no se puede confirmar.</p>
              </div>
            )}
          </div>

          {error && <p className="text-xs text-red-600 bg-red-50 rounded-xl p-3 font-medium">{error}</p>}
        </div>

        <div className="px-6 py-4 border-t border-gray-100">
          <button onClick={handleCobrar}
            disabled={procesando || !montoValido || (metodoPago === 'terminal' && !numeroOperacion.trim()) || (metodoPago === 'tarjeta' && !tarjeta)}
            className="w-full py-3.5 rounded-xl text-sm font-black text-white disabled:opacity-40 transition" style={{ backgroundColor: '#171B24' }}>
            {procesando ? 'Procesando...'
              : metodoPago === 'tarjeta' ? `Cobrar $${montoCobro.toLocaleString('es-MX')} a su tarjeta`
              : !numeroOperacion.trim() ? 'Escribe el número de operación'
              : `Confirmar pago $${montoCobro.toLocaleString('es-MX')}`}
          </button>
        </div>
      </div>
    </div>
  )
}