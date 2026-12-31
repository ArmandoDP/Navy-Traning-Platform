'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { Search, Plus, Minus, Trash2, CupSoda, UtensilsCrossed, Coffee, Cookie, FlaskConical, Shirt, ShoppingBag } from 'lucide-react'
import ModalNuevaVenta from './ModalNuevaVenta'
import { coincide } from '@/lib/buscar'

interface Props { sucursalId: string | null }

const CATEGORIAS = ['Todos', 'Smoothie', 'Alimento', 'Bebida', 'Snack', 'Suplemento', 'Merch', 'Servicios']

// Ícono por categoría para los productos que todavía no tienen foto
function IconoCategoria({ categoria, size = 22 }: { categoria: string; size?: number }) {
  const c = (categoria || '').toLowerCase()
  const Icono = c.includes('smoothie') ? CupSoda : c.includes('alimento') ? UtensilsCrossed : c.includes('bebida') ? Coffee
    : c.includes('snack') ? Cookie : c.includes('suplement') ? FlaskConical : c.includes('merch') ? Shirt : ShoppingBag
  return <Icono size={size} />
}

export default function PuntoDeVenta({ sucursalId }: Props) {
  const [productos, setProductos] = useState<any[]>([])
  const [carrito, setCarrito] = useState<any[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [categoria, setCategoria] = useState('Todos')
  const [modal, setModal] = useState(false)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!sucursalId) return
    fetchProductos()
  }, [sucursalId])

  const fetchProductos = async () => {
    if (productos.length === 0) setLoading(true)
    // Productos, inventario de insumos e inventario de productos al mismo tiempo
    const [{ data }, { data: invIns }, { data: invProd }] = await Promise.all([
      supabase
        .from('productos')
        .select(`
          *,
          producto_precios(precio_venta, costo_total, sucursal_id, activo),
          receta_ingredientes(
            cantidad, unidad, es_opcional,
            insumos(nombre),
            insumo_id
          )
        `)
        .eq('activo', true)
        .order('categoria'),
      supabase.from('inventario_insumos').select('insumo_id, stock_actual').eq('sucursal_id', sucursalId),
      supabase.from('inventario_productos').select('producto_id, stock_actual').eq('sucursal_id', sucursalId),
    ])

    if (data) {
      const stockIns: Record<string, number> = {}
      ;(invIns || []).forEach((i: any) => { stockIns[i.insumo_id] = Number(i.stock_actual || 0) })
      const stockProd: Record<string, number> = {}
      ;(invProd || []).forEach((i: any) => { stockProd[i.producto_id] = Number(i.stock_actual || 0) })

      // Solo se vende en esta sucursal lo que tiene precio activo aquí (el catálogo es distinto en cada sucursal)
      const filtrados = data.map(p => {
        const precioSucursal = p.producto_precios?.find((pp: any) => pp.sucursal_id === sucursalId && pp.activo !== false)
        // ¿Se acabó? Simple: sin existencia. Con receta: algún ingrediente obligatorio no alcanza para uno.
        let agotado = false
        if (p.tipo === 'simple') agotado = p.id in stockProd && stockProd[p.id] <= 0
        else if (p.receta_ingredientes?.length && invIns?.length)
          agotado = p.receta_ingredientes.some((r: any) => !r.es_opcional && Number(r.cantidad) > 0 && (stockIns[r.insumo_id] || 0) < Number(r.cantidad))
        return {
          ...p,
          precio_sucursal: Number(precioSucursal?.precio_venta ?? 0),
          costo_sucursal:  Number(precioSucursal?.costo_total ?? 0),
          agotado,
        }
      }).filter(p => p.precio_sucursal > 0)

      setProductos(filtrados)
    }
    setLoading(false)
  }

  // Filtrado flexible por categoría (insensible a mayúsculas/minúsculas); los agotados al final
  const productosFiltrados = productos.filter(p => {
    const matchBusqueda = coincide(p.nombre, busqueda)
    const matchCategoria = categoria === 'Todos' ||
      (p.categoria && p.categoria.toLowerCase() === categoria.toLowerCase())
    return matchBusqueda && matchCategoria
  }).sort((a, b) => Number(a.agotado) - Number(b.agotado))

  const agregarAlCarrito = (producto: any) => {
    setCarrito(prev => {
      const existe = prev.find(i => i.id === producto.id)
      if (existe) return prev.map(i => i.id === producto.id ? { ...i, cantidad: i.cantidad + 1 } : i)
      return [...prev, { ...producto, cantidad: 1 }]
    })
  }

  const cambiarCantidad = (id: string, delta: number) => {
    setCarrito(prev => prev
      .map(i => i.id === id ? { ...i, cantidad: i.cantidad + delta } : i)
      .filter(i => i.cantidad > 0)
    )
  }

  const total   = carrito.reduce((a, i) => a + i.precio_sucursal * i.cantidad, 0)
  const piezas  = carrito.reduce((a, i) => a + i.cantidad, 0)
  const enOrden = (id: string) => carrito.find(i => i.id === id)?.cantidad || 0
  const dinero  = (n: number) => `$${Number(n || 0).toLocaleString('es-MX')}`

  return (
    <div className="grid grid-cols-[1fr_340px] gap-5 h-[calc(100vh-220px)]">

      {/* Izquierda — catálogo */}
      <div className="flex flex-col gap-3 overflow-hidden">

        {/* Búsqueda + categorías */}
        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            placeholder="Buscar producto..."
            className="w-full pl-10 pr-4 py-2.5 border border-gray-200 rounded-xl text-sm outline-none focus:border-gray-400 bg-white"
            value={busqueda}
            onChange={e => setBusqueda(e.target.value)}
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          {CATEGORIAS.map(c => (
            <button key={c} onClick={() => setCategoria(c)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap ${
                categoria === c ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
              }`}>
              {c}
            </button>
          ))}
        </div>

        {/* Grid productos */}
                {/* Grid productos: tarjetas cuadradas (las fotos se guardan en cuadro de 800×800) */}
        <div className="flex-1 overflow-y-auto pr-1">
          {loading ? (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {Array.from({ length: 10 }).map((_, i) => (
                <div key={i} className="rounded-2xl bg-gray-100 animate-pulse">
                  <div className="aspect-square" />
                  <div className="h-14" />
                </div>
              ))}
            </div>
          ) : productosFiltrados.length === 0 ? (
            <div className="flex items-center justify-center h-40 text-gray-400 text-sm">No hay productos con ese filtro.</div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 2xl:grid-cols-6 gap-3">
              {productosFiltrados.map(p => {
                const cant = enOrden(p.id)
                return (
                  <button key={p.id} onClick={() => agregarAlCarrito(p)}
                    className={`relative bg-white rounded-2xl text-left overflow-hidden transition active:scale-[.97] ${
                      cant ? 'ring-2 ring-gray-900' : 'border border-gray-100 hover:border-gray-300 hover:shadow-sm'
                    } ${p.agotado ? 'opacity-50' : ''}`}>
                    <div className="relative aspect-square bg-gray-100 flex items-center justify-center text-gray-300">
                      {p.imagen_url
                        ? <img src={p.imagen_url} alt={p.nombre} loading="lazy" className="absolute inset-0 w-full h-full object-cover" />
                        : <IconoCategoria categoria={p.categoria} size={28} />}
                      {cant > 0 && (
                        <span className="absolute top-2 right-2 text-[11px] font-black text-white rounded-lg px-2 py-0.5 shadow" style={{ backgroundColor: '#171B24' }}>
                          ×{cant}
                        </span>
                      )}
                      {p.agotado && (
                        <span className="absolute top-2 left-2 text-[10px] font-black text-gray-500 bg-white rounded-md px-1.5 py-0.5 shadow-sm">Agotado</span>
                      )}
                    </div>
                    <div className="px-3 py-2.5">
                      <p className="text-[13px] font-black text-gray-900 leading-tight truncate" title={p.nombre}>{p.nombre}</p>
                      <div className="flex items-end justify-between gap-2 mt-1">
                        <p className="text-[15px] font-black text-gray-900">{dinero(p.precio_sucursal)}</p>
                        {p.tipo === 'con_receta' && <p className="text-[10px] text-gray-400 truncate">Costo {dinero(p.costo_sucursal)}</p>}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>

      {/* Derecha — orden */}
      <div className="bg-white border border-gray-100 rounded-[22px] flex flex-col shadow-sm overflow-hidden">
        <div className="px-5 py-4 text-white" style={{ backgroundColor: '#171B24' }}>
          <p className="text-base font-black">Orden actual</p>
          <p className="text-xs text-gray-400 mt-0.5">
            {piezas ? `${piezas} producto${piezas === 1 ? '' : 's'}` : 'Toca un producto para agregarlo'}
          </p>
        </div>

        {carrito.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-gray-400 gap-2">
            <span className="w-12 h-12 rounded-2xl bg-gray-100 flex items-center justify-center"><ShoppingBag size={20} /></span>
            <p className="text-sm">La orden está vacía</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto divide-y divide-gray-50">
            {carrito.map(item => (
              <div key={item.id} className="px-4 py-3 flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-gray-100 overflow-hidden flex-none flex items-center justify-center text-gray-300">
                  {item.imagen_url
                    ? <img src={item.imagen_url} alt="" className="w-full h-full object-cover" />
                    : <IconoCategoria categoria={item.categoria} size={16} />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-black text-gray-900 truncate">{item.nombre}</p>
                  <p className="text-xs text-gray-400">{dinero(item.precio_sucursal)} c/u</p>
                </div>
                <div className="flex items-center gap-2 border border-gray-200 rounded-xl px-1.5 py-1 flex-shrink-0">
                  <button onClick={() => cambiarCantidad(item.id, -1)} className="w-5 h-5 flex items-center justify-center text-gray-600 hover:text-gray-900">
                    {item.cantidad === 1 ? <Trash2 size={11} className="text-red-500" /> : <Minus size={11} />}
                  </button>
                  <span className="text-sm font-black w-4 text-center">{item.cantidad}</span>
                  <button onClick={() => cambiarCantidad(item.id, 1)} className="w-5 h-5 flex items-center justify-center text-gray-600 hover:text-gray-900">
                    <Plus size={11} />
                  </button>
                </div>
                <p className="text-sm font-black text-gray-900 w-14 text-right">{dinero(item.precio_sucursal * item.cantidad)}</p>
              </div>
            ))}
          </div>
        )}

        {/* Pie de la orden */}
        <div className="px-5 py-4 border-t border-gray-100 space-y-3">
          <div className="flex justify-between items-center">
            <span className="text-sm text-gray-500">Subtotal</span>
            <span className="text-sm font-bold text-gray-900">{dinero(total)}</span>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-base font-black text-gray-900">Total</span>
            <span className="text-2xl font-black text-gray-900">{dinero(total)}</span>
          </div>
          <button
            onClick={() => setModal(true)}
            disabled={carrito.length === 0}
            className="w-full py-3.5 rounded-xl text-sm font-black text-white disabled:opacity-40 transition"
            style={{ backgroundColor: '#171B24' }}>
            Cobrar {dinero(total)}
          </button>
          {carrito.length > 0 && (
            <button onClick={() => setCarrito([])}
              className="w-full py-1.5 rounded-xl text-xs font-bold text-gray-400 hover:text-gray-600 transition">
              Vaciar orden
            </button>
          )}
        </div>
      </div>

      {modal && (
        <ModalNuevaVenta
          carrito={carrito}
          total={total}
          sucursalId={sucursalId}
          onClose={() => setModal(false)}
          onVentaCreada={() => {
            setCarrito([])
            setModal(false)
            fetchProductos()          // para que se actualicen los agotados
          }}
        />
      )}
    </div>
  )
}