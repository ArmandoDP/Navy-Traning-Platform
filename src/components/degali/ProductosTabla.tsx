'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { RefreshCw, Plus, Copy, ImagePlus, Search } from 'lucide-react'
import DrawerProducto from './DrawerProducto'
import { useAuth } from '@/context/AuthContext'
import { logActividad } from '@/lib/log-actividad'
import { coincide } from '@/lib/buscar'
import ModalConfirmacion from './ModalConfirmacion'

interface Props { sucursalId: string | null }

const CATEGORIAS = ['Todas', 'Smoothie', 'Alimento', 'Bebida', 'Snack', 'Suplemento', 'Merch', 'Servicios']

export default function ProductosTabla({ sucursalId }: Props) {
  const [productos,      setProductos]      = useState<any[]>([])
  const [loading,        setLoading]        = useState(true)
  const [categoria,      setCategoria]      = useState('Todas')
  const [drawerProducto, setDrawerProducto] = useState<any>(null)
  const [nuevoDrawer,    setNuevoDrawer]    = useState(false)
  const [capacidad,      setCapacidad]      = useState<Record<string, number>>({})
  const [stockSimple,    setStockSimple]    = useState<Record<string, number>>({})   // productos simples: existencia aquí
  const [soloSinFoto,    setSoloSinFoto]    = useState(false)
  const { staff, puedeEditar } = useAuth()
  const [verTodo,        setVerTodo]        = useState(false)          // false = solo lo que se vende en esta sucursal
  const [sucursales,     setSucursales]     = useState<any[]>([])
  const [origenCopia,    setOrigenCopia]    = useState('')
  const [copiando,       setCopiando]       = useState(false)
  const [aviso,          setAviso]          = useState('')
  const [busqueda,       setBusqueda]       = useState('')
  const [confirmarCopia, setConfirmarCopia] = useState(false)

  useEffect(() => {
    supabase.from('sucursales').select('id, nombre').eq('estatus', 'Activa').order('nombre')
      .then(({ data }) => setSucursales(data || []))
  }, [])

  useEffect(() => {
    if (!sucursalId) return
    fetchProductos()
  }, [sucursalId])

  // Productos e inventario al mismo tiempo (antes uno después del otro).
  // Solo la primera vez se ve "Cargando…"; después de editar/copiar, la tabla se actualiza sola.
  const fetchProductos = async () => {
    if (productos.length === 0) setLoading(true)
    const [{ data }, { data: inv }, { data: invProd }] = await Promise.all([
      supabase
        .from('productos')
        .select(`
          *,
          producto_precios(precio_venta, costo_total, sucursal_id, activo),
          receta_ingredientes(
            cantidad, unidad, insumo_id, es_opcional,
            insumos(nombre, unidad)
          )
        `)
        .order('categoria'),
      sucursalId
        ? supabase.from('inventario_insumos').select('insumo_id, stock_actual').eq('sucursal_id', sucursalId)
        : Promise.resolve({ data: null as any[] | null }),
      sucursalId
        ? supabase.from('inventario_productos').select('producto_id, stock_actual').eq('sucursal_id', sucursalId)
        : Promise.resolve({ data: null as any[] | null }),
    ])

    if (data) {
      setProductos(data)
      if (inv) setCapacidad(calcularCapacidad(data, inv))
      const st: Record<string, number> = {}
      ;(invProd || []).forEach((i: any) => { st[i.producto_id] = Math.max(0, Number(i.stock_actual) || 0) })
      setStockSimple(st)
    }
    setLoading(false)
    return data || []
  }

  // Cuántos de cada producto se pueden hacer con el inventario actual.
  // Nunca negativo: si un insumo quedó en negativo (se vendió más de lo que había registrado) cuenta como 0.
  // Los ingredientes opcionales no limitan.
  const calcularCapacidad = (prods: any[], inv: any[]) => {
    const stockMap: Record<string, number> = {}
    inv.forEach(i => { stockMap[i.insumo_id] = Math.max(0, Number(i.stock_actual) || 0) })

    const caps: Record<string, number> = {}
    prods.forEach(p => {
      if (p.tipo !== 'con_receta' || !p.receta_ingredientes?.length) return
      let minCapacidad = Infinity
      for (const ing of p.receta_ingredientes) {
        const cantidad = Number(ing.cantidad) || 0
        if (ing.es_opcional || cantidad <= 0) continue
        const posible = Math.floor((stockMap[ing.insumo_id] || 0) / cantidad)
        if (posible < minCapacidad) minCapacidad = posible
      }
      caps[p.id] = minCapacidad === Infinity ? 0 : Math.max(0, minCapacidad)
    })
    return caps
  }

  // Un producto se vende en la sucursal si tiene precio activo aquí
  const vendeAqui = (p: any) => p.producto_precios?.some((pp: any) =>
    pp.sucursal_id === sucursalId && pp.activo !== false && Number(pp.precio_venta) > 0)

  // ¿Se acabó aquí? Simple: sin existencia. Con receta: no alcanza para hacer ni uno.
  const agotado = (p: any) => p.tipo === 'simple'
    ? (p.id in stockSimple && stockSimple[p.id] <= 0)
    : (p.tipo === 'con_receta' && p.receta_ingredientes?.length > 0 && capacidad[p.id] === 0)

  const base       = productos.filter(p => verTodo || vendeAqui(p))
  const deAqui     = productos.filter(vendeAqui)
  const conFoto    = deAqui.filter(p => p.imagen_url).length
  const sinFoto    = deAqui.length - conFoto
  const agotados   = deAqui.filter(p => p.activo && agotado(p)).length

  const filtrados = base.filter(p =>
    (categoria === 'Todas' || p.categoria === categoria) && (!soloSinFoto || !p.imagen_url) &&
    coincide(`${p.nombre} ${p.descripcion || ''}`, busqueda)
  )

  // Copia el menú de otra sucursal a esta: solo agrega los productos que aún no tiene (no cambia precios existentes)
  const origenNombre  = sucursales.find(s => s.id === origenCopia)?.nombre
  const destinoNombre = sucursales.find(s => s.id === sucursalId)?.nombre

  const copiarMenu = async () => {
    if (!sucursalId || !origenCopia) return
    const origen = sucursales.find(s => s.id === origenCopia)
    const destino = sucursales.find(s => s.id === sucursalId)
    setConfirmarCopia(false)
    setCopiando(true); setAviso('')
    const { data: filas, error } = await supabase.from('producto_precios')
      .select('producto_id, precio_venta, costo_total').eq('sucursal_id', origenCopia).eq('activo', true)
    if (error || !filas) { setAviso('No se pudo leer el menú de origen'); setCopiando(false); return }
    const nuevas = filas.map(f => ({ producto_id: f.producto_id, sucursal_id: sucursalId,
      precio_venta: f.precio_venta, costo_total: f.costo_total, activo: true }))
    const { error: err2 } = await supabase.from('producto_precios')
      .upsert(nuevas, { onConflict: 'producto_id,sucursal_id', ignoreDuplicates: true })
    if (err2) { setAviso('No se pudo copiar el menú: ' + err2.message); setCopiando(false); return }
    logActividad({
      tipo: 'menu_copiado',
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} copió el menú de ${origen?.nombre} a ${destino?.nombre}`,
      tabla: 'producto_precios', accion: 'INSERT',
      metadata: { origen: origenCopia, destino: sucursalId, productos: nuevas.length },
      sucursal_id: sucursalId, staff_id: staff?.id,
    })?.catch?.(() => {})
    setAviso(`Listo: se revisaron ${nuevas.length} productos de ${origen?.nombre}`)
    setOrigenCopia(''); setCopiando(false)
    fetchProductos()
  }

  const dinero = (n: any) => `$${Number(n || 0).toLocaleString('es-MX')}`

  return (
    <div className="space-y-4">

      {/* Resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3.5">
          <p className="text-2xl font-black text-gray-900">{deAqui.length}</p>
          <p className="text-xs font-bold text-gray-500">Se venden aquí</p>
        </div>
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3.5">
          <p className="text-2xl font-black text-gray-900">{conFoto}</p>
          <p className="text-xs font-bold text-gray-500">Con foto</p>
        </div>
        <button onClick={() => sinFoto > 0 && setSoloSinFoto(v => !v)}
          className={`text-left rounded-2xl px-4 py-3.5 border transition ${
            sinFoto > 0 ? 'bg-amber-50 border-amber-200 hover:border-amber-300' : 'bg-white border-gray-100'}`}>
          <p className={`text-2xl font-black ${sinFoto > 0 ? 'text-amber-700' : 'text-gray-900'}`}>{sinFoto}</p>
          <p className="text-xs font-bold text-gray-500">{sinFoto > 0 ? 'Sin foto · en la app salen con ícono' : 'Sin foto · todos tienen foto'}</p>
        </button>
        <div className="bg-white border border-gray-100 rounded-2xl px-4 py-3.5">
          <p className={`text-2xl font-black ${agotados > 0 ? 'text-red-500' : 'text-gray-900'}`}>{agotados}</p>
          <p className="text-xs font-bold text-gray-500">Agotados ahorita</p>
        </div>
      </div>

      {/* Categorías */}
      <div className="flex gap-2 flex-wrap">
        {CATEGORIAS.map(c => (
          <button key={c} onClick={() => setCategoria(c)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap ${
              categoria === c ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
            }`}>
            {c}
          </button>
        ))}
        {sinFoto > 0 && (
          <button onClick={() => setSoloSinFoto(v => !v)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition whitespace-nowrap ${
              soloSinFoto ? 'bg-amber-500 text-white border-amber-500' : 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'}`}>
            Sin foto · {sinFoto}
          </button>
        )}
      </div>

      {/* Buscar y acciones */}
      <div className="flex items-center gap-2 flex-wrap">
        {/* Buscador: ignora mayúsculas, acentos y espacios de más, y perdona errores leves de ortografía */}
        <div className="relative w-full md:w-72">
          <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar producto…"
            className="w-full border border-gray-200 rounded-xl pl-9 pr-4 py-2.5 text-sm outline-none focus:border-gray-400 bg-white" />
        </div>
        <div className="flex-1" />
        {/* Copiar menú de otra sucursal */}
        {puedeEditar('galley') && sucursales.length > 1 && (
          <div className="flex items-center gap-2">
            {aviso && <span className="text-xs font-bold text-gray-500">{aviso}</span>}
            <select value={origenCopia} onChange={e => setOrigenCopia(e.target.value)}
              className="border border-gray-200 rounded-xl px-3 py-2.5 text-xs font-bold text-gray-600 outline-none bg-white">
              <option value="">Copiar menú desde…</option>
              {sucursales.filter(s => s.id !== sucursalId).map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
            {origenCopia && (
              <button onClick={() => setConfirmarCopia(true)} disabled={copiando}
                className="flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border border-gray-200 text-gray-600 bg-white hover:bg-gray-50 transition disabled:opacity-40">
                <Copy size={12} /> {copiando ? 'Copiando…' : 'Copiar'}
              </button>
            )}
          </div>
        )}
        <button onClick={() => setVerTodo(v => !v)}
          className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition ${verTodo ? 'bg-gray-900 text-white border-gray-900' : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
          {verTodo ? 'Viendo todo el catálogo' : 'Ver todo el catálogo'}
        </button>
        <button onClick={fetchProductos} className="p-2.5 hover:bg-gray-100 rounded-xl text-gray-400" title="Actualizar">
          <RefreshCw size={14} />
        </button>
        <button onClick={() => setNuevoDrawer(true)}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-black text-white transition"
          style={{ backgroundColor: '#171B24' }}>
          <Plus size={14} /> Nuevo producto
        </button>
      </div>

      {/* Tabla */}
      <div className="bg-white border border-gray-100 rounded-2xl shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-gray-400 gap-2">
            <RefreshCw size={14} className="animate-spin" /> Cargando...
          </div>
        ) : filtrados.length === 0 ? (
          <div className="py-14 text-center text-sm text-gray-400">
            {soloSinFoto ? 'Todos los productos de esta categoría ya tienen foto.' : 'No hay productos con ese filtro.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-gray-400 text-[10.5px] font-black uppercase tracking-wider border-b border-gray-100 bg-gray-50/70">
              <tr>
                <th className="px-5 py-3">Producto</th>
                <th className="px-4 py-3">Categoría</th>
                <th className="px-4 py-3">Tipo</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Precio aquí</th>
                <th className="px-4 py-3 text-right">Costo</th>
                <th className="px-4 py-3 text-right">Margen</th>
                <th className="px-4 py-3 text-right whitespace-nowrap">Puedes hacer</th>
                <th className="px-4 py-3">Estatus</th>
                <th className="px-5 py-3"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtrados.map(p => {
                const precio = p.producto_precios?.find((pp: any) => pp.sucursal_id === sucursalId)
                const cap    = capacidad[p.id]
                const margen = precio && Number(precio.precio_venta) > 0
                  ? ((Number(precio.precio_venta) - Number(precio.costo_total || 0)) / Number(precio.precio_venta)) * 100 : null
                const seAcabo = p.activo && agotado(p)
                return (
                  <tr key={p.id} className="hover:bg-gray-50/70 transition">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <button onClick={() => setDrawerProducto(p)} title={p.imagen_url ? 'Cambiar foto' : 'Agregar foto'}
                          className={`w-12 h-12 rounded-xl overflow-hidden flex-none flex items-center justify-center transition ${
                            p.imagen_url ? 'bg-gray-100 hover:opacity-80' : 'border-2 border-dashed border-gray-200 bg-gray-50 text-gray-400 hover:border-gray-400 hover:text-gray-600'}`}>
                          {p.imagen_url
                            ? <img src={p.imagen_url} alt={p.nombre} loading="lazy" className="w-full h-full object-cover" />
                            : <ImagePlus size={16} />}
                        </button>
                        <div className="min-w-0">
                          <p className="text-sm font-black text-gray-900">{p.nombre}</p>
                          {p.descripcion && <p className="text-xs text-gray-400 mt-0.5 truncate max-w-[240px]">{p.descripcion}</p>}
                          {!vendeAqui(p) && <span className="inline-block mt-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-600">No se vende aquí</span>}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 whitespace-nowrap">{p.categoria}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${
                        p.tipo === 'con_receta' ? 'bg-indigo-50 text-indigo-600' : 'bg-gray-100 text-gray-500'}`}>
                        {p.tipo === 'con_receta' ? 'Con receta' : 'Simple'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-black text-gray-900">
                      {precio ? dinero(precio.precio_venta) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-500">
                      {precio ? dinero(precio.costo_total) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right text-sm text-gray-500">
                      {margen != null ? `${margen.toFixed(0)}%` : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.tipo === 'con_receta' ? (
                        <span className={`text-sm font-black ${cap === 0 ? 'text-red-500' : cap <= 3 ? 'text-amber-500' : 'text-emerald-600'}`}>
                          {cap ?? '—'}
                        </span>
                      ) : p.id in stockSimple ? (
                        <span className={`text-sm font-black ${stockSimple[p.id] <= 0 ? 'text-red-500' : stockSimple[p.id] <= 3 ? 'text-amber-500' : 'text-gray-700'}`}>
                          {stockSimple[p.id]}
                        </span>
                      ) : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${p.activo ? 'bg-emerald-50 text-emerald-600' : 'bg-gray-100 text-gray-500'}`}>
                          {p.activo ? 'Activo' : 'Inactivo'}
                        </span>
                        {seAcabo && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-500">Agotado</span>}
                        {!p.imagen_url && <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 whitespace-nowrap">Sin foto</span>}
                      </div>
                    </td>
                    <td className="px-5 py-3 text-right">
                      <button onClick={() => setDrawerProducto(p)}
                        className="text-xs font-bold px-3.5 py-2 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 transition">
                        Editar
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>

      <ModalConfirmacion
        isOpen={confirmarCopia}
        icono={<Copy size={18} />}
        titulo="Copiar menú"
        subtitulo={`${origenNombre || ''} → ${destinoNombre || 'esta sucursal'}`}
        mensaje={<>Se copiarán a <b className="text-gray-900">{destinoNombre || 'esta sucursal'}</b> los productos y precios de <b className="text-gray-900">{origenNombre}</b>. Solo se agregan los que todavía no tiene; <b className="text-gray-900">no se cambia ningún precio existente</b>.</>}
        textoConfirmar="Copiar menú"
        onClose={() => setConfirmarCopia(false)}
        onConfirm={copiarMenu}
      />

      {(drawerProducto || nuevoDrawer) && (
        <DrawerProducto
          key={drawerProducto?.id || 'nuevo'}
          producto={drawerProducto}
          sucursalId={sucursalId}
          isOpen={!!(drawerProducto || nuevoDrawer)}
          onClose={() => { setDrawerProducto(null); setNuevoDrawer(false) }}
          onSuccess={() => { setDrawerProducto(null); setNuevoDrawer(false); fetchProductos() }}
          puedesHacer={drawerProducto
            ? (drawerProducto.tipo === 'con_receta' ? (capacidad[drawerProducto.id] ?? null) : (stockSimple[drawerProducto.id] ?? null))
            : null}
          onDuplicado={async nuevoId => {
            setDrawerProducto(null); setNuevoDrawer(false)
            const lista = await fetchProductos()
            const copia = lista.find((p: any) => p.id === nuevoId)
            if (copia) setTimeout(() => setDrawerProducto(copia), 120)
          }}
        />
      )}
    </div>
  )
}