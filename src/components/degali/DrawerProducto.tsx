'use client'
import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { X, Plus, Trash2, ImagePlus, RefreshCw, Copy, Power, Camera, ChevronDown } from 'lucide-react'
import { logActividad } from '@/lib/log-actividad'
import { useAuth } from '@/context/AuthContext'
import { useSucursal } from '@/context/SucursalContext'
import ModalConfirmacion from './ModalConfirmacion'
import MedidaInput from './MedidaInput'
import { convertir, normalizarUnidad, redondear, formatoNumero, equivalenciaInversa } from '@/lib/medidas'
import { aplicarEquivalenciaARecetas } from '@/lib/recetasMedidas'
import { limpiarNombre, normalizar } from '@/lib/buscar'
import ModalRecorteFoto from './ModalRecorteFoto'
import { subirFoto, subirFotoCorreo, borrarFoto, BUCKET } from '@/lib/fotoProducto'

interface Props {
  producto:   any | null
  sucursalId: string | null
  isOpen:     boolean
  onClose:    () => void
  onSuccess:  () => void
  puedesHacer?: number | null                 // lo calcula la tabla con el inventario de la sucursal
  onDuplicado?: (nuevoId: string) => void     // al duplicar, la tabla abre la copia
}

const CATEGORIAS  = ['Smoothie', 'Alimento', 'Bebida', 'Snack', 'Suplemento', 'Merch', 'Servicios']
const SUCURSALES_NAMES: Record<string, string> = {
  'f8f798a8-d89b-4874-a53a-cdcb6325ad2a': 'Condesa',
  '74ca16d9-3ac6-4a7b-ad91-149004bcda64': 'Interlomas Gym',
  '7e8352fe-2641-4474-a9eb-eb555f710f0b': 'Interlomas Studio',
  '249f4814-95fd-4d3b-919f-57e21e737910': 'Juriquilla',
  '00859e09-0c9d-4690-9265-9fe4a12d0492': 'Lomas',
  '800f4d25-1e08-4310-9359-24c5ccfbf4ec': 'Refugio',
}

export default function DrawerProducto({ producto, sucursalId, isOpen, onClose, onSuccess, puedesHacer, onDuplicado }: Props) {
  const esNuevo = !producto

  const [nombre,      setNombre]      = useState(producto?.nombre || '')
  const [categoria,   setCategoria]   = useState(producto?.categoria || 'Smoothie')
  const [tipo,        setTipo]        = useState<'simple' | 'con_receta'>(producto?.tipo || 'con_receta')
  const [descripcion, setDescripcion] = useState(producto?.descripcion || '')
  const [activo,      setActivo]      = useState(producto?.activo ?? true)
  const [precios,     setPrecios]     = useState<Record<string, string>>({})
  const [costos,      setCostos]      = useState<Record<string, string>>({})
  const [vendeEn,     setVendeEn]     = useState<Record<string, boolean>>({})   // sucursal → ¿se vende aquí?
  const [equivalencias, setEquivalencias] = useState<Record<string, number>>({}) // "insumo|medida" → cuánto vale en la unidad base del insumo
  const [equivTemp,     setEquivTemp]     = useState<Record<number, string>>({}) // equivalencia que se está escribiendo, por ingrediente
  const [equivListo,    setEquivListo]    = useState(true)                       // false si falta crear la tabla en la base
  const [errorReceta,   setErrorReceta]   = useState('')
  const [receta,      setReceta]      = useState<any[]>([])
  const [insumos,     setInsumos]     = useState<any[]>([])
  const [sucursales,  setSucursales]  = useState<any[]>([])
  const [guardando,   setGuardando]   = useState(false)
  const [activeTab,   setActiveTab]   = useState<'info' | 'receta' | 'precios'>('info')
  // Foto: la guardada, la nueva (ya recortada, se sube al guardar) y si la quieren quitar
  const [fotoGuardada, setFotoGuardada] = useState<string | null>(producto?.imagen_url || null)
  const [fotoNueva,    setFotoNueva]    = useState<Blob | null>(null)
  const [fotoVista,    setFotoVista]    = useState<string | null>(null)
  const [fotoCorreo,   setFotoCorreo]   = useState<Blob | null>(null)          // copia JPG chica para los correos
  const [quitarFoto,   setQuitarFoto]   = useState(false)
  const [recortando,   setRecortando]   = useState<File | null>(null)
  const [arrastrando,  setArrastrando]  = useState(false)
  const [errorFoto,    setErrorFoto]    = useState('')
  const { staff } = useAuth()
  // Dirección edita las de todas las sucursales; el demás personal, solo las suyas
  const { sucursales: misSucursales, puedeGlobal } = useSucursal()
  const puedeEnSucursal = (id: string) => puedeGlobal || misSucursales.some(s => s.id === id)

  useEffect(() => {
    if (!isOpen) return
    fetchInsumos()
    fetchSucursales()
    fetchEquivalencias()
    setErrorReceta('')
    setErrorFoto(''); setFotoNueva(null); setFotoVista(null); setFotoCorreo(null); setQuitarFoto(false)
    setFotoGuardada(producto?.imagen_url || null)
    if (producto) {
      // Cargar precios existentes
      const p: Record<string, string> = {}
      const c: Record<string, string> = {}
      const v: Record<string, boolean> = {}
      producto.producto_precios?.forEach((pp: any) => {
        p[pp.sucursal_id] = pp.precio_venta?.toString() || ''
        c[pp.sucursal_id] = pp.costo_total?.toString() || ''
        v[pp.sucursal_id] = pp.activo !== false
      })
      setPrecios(p)
      setCostos(c)
      setVendeEn(v)
      // Cargar receta existente: se lee directo para traer también la medida que se escribió (cucharadas, tazas…)
      supabase.from('receta_ingredientes').select('*, insumos(nombre)').eq('producto_id', producto.id)
        .then(({ data, error }) => {
          const filas = !error && data ? data : (producto.receta_ingredientes || [])
          setReceta(filas.map((ri: any) => ({
            insumo_id:   ri.insumo_id,
            cantidad:    (ri.cantidad_medida ?? ri.cantidad)?.toString(),
            unidad:      ri.unidad_medida || ri.unidad,
            es_opcional: ri.es_opcional || false,
            nombre:      ri.insumos?.nombre,
          })))
        })
    }
  }, [isOpen, producto])

  const fetchInsumos = async () => {
    const { data } = await supabase.from('insumos').select('id, nombre, unidad, categoria').order('nombre')
    setInsumos(data || [])
  }

  const fetchSucursales = async () => {
    const { data } = await supabase.from('sucursales').select('id, nombre').eq('estatus', 'Activa').order('nombre')
    setSucursales(data || [])
  }

  const fetchEquivalencias = async () => {
    const { data, error } = await supabase.from('insumo_equivalencias').select('insumo_id, unidad, cantidad_base')
    if (error) { setEquivListo(false); return }
    setEquivListo(true)
    const m: Record<string, number> = {}
    ;(data || []).forEach((e: any) => { m[`${e.insumo_id}|${e.unidad}`] = Number(e.cantidad_base) })
    setEquivalencias(m)
  }

  const claveEquiv = (insumoId: string, unidad: string) => `${insumoId}|${normalizarUnidad(unidad)}`

  // Guarda cuánto vale 1 medida (ej. 1 cucharada) de un insumo en su unidad base; sirve para todas las recetas
  const guardarEquivalencia = async (idx: number, r: any) => {
    const entrada = Number(equivTemp[idx])
    if (!(entrada > 0)) return
    // En insumos por pieza (plátano…) se escribe cuánto pesa 1 pza; se guarda cuántas piezas hay en 1 g
    const valor = equivalenciaInversa(insumos.find(i => i.id === r.insumo_id)?.unidad, r.unidad) ? 1 / entrada : entrada
    const { error } = await supabase.from('insumo_equivalencias').upsert(
      { insumo_id: r.insumo_id, unidad: normalizarUnidad(r.unidad), cantidad_base: valor },
      { onConflict: 'insumo_id,unidad' })
    if (error) {
      setErrorReceta(/does not exist|schema cache/i.test(error.message)
        ? 'Falta actualizar la base de datos para guardar equivalencias. Avisa a sistemas.'
        : 'No se pudo guardar la equivalencia: ' + error.message)
      return
    }
    // La equivalencia es del insumo: se aplica a todas las demás recetas que lo usan con esa medida
    const aplicada = await aplicarEquivalenciaARecetas(r.insumo_id, normalizarUnidad(r.unidad), valor)
    setErrorReceta(aplicada.error ? 'La equivalencia se guardó, pero no se pudieron actualizar otras recetas: ' + aplicada.error : '')
    setEquivalencias(prev => ({ ...prev, [claveEquiv(r.insumo_id, r.unidad)]: valor }))
    setEquivTemp(prev => { const n = { ...prev }; delete n[idx]; return n })
  }

  // Ingredientes listos para guardar: la cantidad se convierte a la unidad del inventario (para que descuente bien)
  // y se conserva lo que se escribió (2 cucharadas) para mostrarlo en la receta.
  const filasReceta = (productoId: string) => {
    const filas: any[] = []
    const faltan: string[] = []
    const sinMedida: string[] = []
    for (const r of receta.filter(x => x.insumo_id && x.cantidad)) {
      const ins = insumos.find(i => i.id === r.insumo_id)
      if (!String(r.unidad || '').trim()) { sinMedida.push(ins?.nombre || 'insumo'); continue }
      const conv = convertir(Number(r.cantidad), r.unidad, ins?.unidad, equivalencias[claveEquiv(r.insumo_id, r.unidad)])
      if (conv.base === null) { faltan.push(`${ins?.nombre || 'insumo'} (${r.unidad})`); continue }
      const igual = conv.via === 'igual'
      filas.push({
        producto_id: productoId, insumo_id: r.insumo_id,
        cantidad: redondear(conv.base), unidad: ins?.unidad || r.unidad, es_opcional: r.es_opcional,
        ...(igual ? {} : { cantidad_medida: Number(r.cantidad), unidad_medida: String(r.unidad).trim() }),
      })
    }
    return { filas, faltan, sinMedida }
  }

  const mensajeReceta = (msg: string) =>
    /cantidad_medida|unidad_medida/.test(msg)
      ? 'Falta actualizar la base de datos para guardar medidas como cucharadas o tazas. Avisa a sistemas.'
      : 'No se pudo guardar la receta: ' + msg

  // Debajo de cada ingrediente: a cuánto equivale en el inventario, o el campo para registrar la equivalencia
  const estadoIngrediente = (r: any, idx: number) => {
    const ins = insumos.find(i => i.id === r.insumo_id)
    if (ins && !String(r.unidad || '').trim()) {
      return <p className="text-[11px] text-gray-400">Escribe la medida que usan en la cocina (cualquiera). El inventario de {ins.nombre} se lleva en {ins.unidad}.</p>
    }
    if (!ins || !r.cantidad || !String(r.unidad || '').trim()) return null
    const clave = claveEquiv(r.insumo_id, r.unidad)
    const conv = convertir(Number(r.cantidad), r.unidad, ins.unidad, equivalencias[clave])
    const editando = equivTemp[idx] !== undefined
    const inversa = equivalenciaInversa(ins.unidad, r.unidad)

    if (conv.base !== null && !editando) {
      if (conv.via === 'igual') return null
      return (
        <p className="text-xs font-bold text-emerald-600">
          ≈ {formatoNumero(conv.base)} {ins.unidad} en el inventario
          {conv.via === 'equivalencia' && (
            <button type="button" onClick={() => setEquivTemp(prev => ({ ...prev, [idx]: String(inversa ? redondear(1 / equivalencias[clave]) : equivalencias[clave]) }))}
              className="ml-2 font-normal text-gray-400 underline">cambiar equivalencia</button>
          )}
        </p>
      )
    }
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
        <p className="text-xs font-bold text-amber-700">
          {inversa
            ? <>¿Cuántos {normalizarUnidad(r.unidad)} pesa (o equivale) 1 pza de {ins.nombre}?</>
            : <>¿Cuántos {ins.unidad} equivale 1 {normalizarUnidad(r.unidad)} de {ins.nombre}?</>}
        </p>
        <div className="flex items-center gap-2">
          <input type="number" min="0" step="any" placeholder="Ej. 10" value={equivTemp[idx] ?? ''}
            onChange={e => setEquivTemp(prev => ({ ...prev, [idx]: e.target.value }))}
            className="w-28 border border-gray-200 rounded-lg px-3 py-1.5 text-sm outline-none focus:border-gray-400 bg-white" />
          <span className="text-xs text-gray-500">{inversa ? normalizarUnidad(r.unidad) : ins.unidad}</span>
          <button type="button" onClick={() => guardarEquivalencia(idx, r)} disabled={!(Number(equivTemp[idx]) > 0)}
            className="px-3 py-1.5 rounded-lg text-xs font-bold text-white disabled:opacity-40" style={{ backgroundColor: '#171B24' }}>
            Guardar equivalencia
          </button>
        </div>
        <p className="text-[11px] text-gray-400">Se guarda para este insumo y se usa en todas las recetas. Así el inventario descuenta bien.</p>
        {!equivListo && <p className="text-[11px] font-bold text-red-500">Falta actualizar la base de datos para guardar equivalencias. Avisa a sistemas.</p>}
      </div>
    )
  }

  const agregarIngrediente = () => {
    setReceta(prev => [...prev, { insumo_id: '', cantidad: '', unidad: '', es_opcional: false, nombre: '' }])
  }

  const actualizarIngrediente = (idx: number, campo: string, valor: any) => {
    setReceta(prev => prev.map((r, i) => {
      if (i !== idx) return r
      if (campo === 'insumo_id') {
        const ins = insumos.find(ins => ins.id === valor)
        return { ...r, insumo_id: valor, nombre: ins?.nombre || '' }
      }
      return { ...r, [campo]: valor }
    }))
  }

  const [nombreRepetido, setNombreRepetido] = useState<string | null>(null)   // aviso de nombre ya existente

  // ── Foto ──
  const elegirFoto = (archivo?: File | null) => {
    if (!archivo) return
    setErrorFoto('')
    if (archivo.size > 25 * 1024 * 1024) { setErrorFoto('La foto pesa más de 25 MB. Elige otra.'); return }
    setRecortando(archivo)
  }
  const fotoMostrada = quitarFoto ? null : (fotoVista || fotoGuardada)
  const abrirSelector = () => document.getElementById('foto-producto')?.click()

  // ── Duplicar: copia el producto con su receta, precios y foto (la foto se copia aparte para no compartir archivo) ──
  const [confirmarDuplicar, setConfirmarDuplicar] = useState(false)
  const [duplicando,        setDuplicando]        = useState(false)
  const duplicar = async () => {
    if (!producto) return
    setDuplicando(true); setErrorFoto('')
    const nuevoId = crypto.randomUUID()
    // Copia un archivo de la carpeta de fotos a la del producto nuevo (cada producto con sus propios archivos)
    const copiar = async (url: string | null | undefined, sufijo = '') => {
      if (!url) return null
      const i = url.indexOf(`/${BUCKET}/`)
      const origen = i >= 0 ? decodeURIComponent(url.slice(i + BUCKET.length + 2).split('?')[0]) : null
      if (!origen) return null
      const destino = `${nuevoId}/${Date.now()}${sufijo}.${origen.split('.').pop()}`
      const { error } = await supabase.storage.from(BUCKET).copy(origen, destino)
      return error ? null : supabase.storage.from(BUCKET).getPublicUrl(destino).data.publicUrl
    }
    const imagen = await copiar(producto.imagen_url)
    const imagenCorreo = await copiar(producto.imagen_email_url, '-correo')
    const { error: e1 } = await supabase.from('productos').insert({
      id: nuevoId, nombre: `${producto.nombre} (copia)`, categoria: producto.categoria, tipo: producto.tipo,
      descripcion: producto.descripcion, activo: false, imagen_url: imagen, imagen_email_url: imagenCorreo,
    })
    if (e1) { setErrorFoto('No se pudo duplicar: ' + e1.message); setDuplicando(false); setConfirmarDuplicar(false); return }
    const { data: rec } = await supabase.from('receta_ingredientes').select('*').eq('producto_id', producto.id)
    if (rec?.length) await supabase.from('receta_ingredientes').insert(rec.map(({ id, created_at, ...r }: any) => ({ ...r, producto_id: nuevoId })))
    const { data: pre } = await supabase.from('producto_precios').select('sucursal_id, precio_venta, costo_total, activo').eq('producto_id', producto.id)
    if (pre?.length) await supabase.from('producto_precios').insert(pre.map((p: any) => ({ ...p, producto_id: nuevoId })))
    logActividad({
      tipo: 'producto_creado', tabla: 'productos', accion: 'INSERT', sucursal_id: null, staff_id: staff?.id,
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} duplicó el producto "${producto.nombre}"`,
      metadata: { producto_id: nuevoId, copia_de: producto.id },
    })?.catch?.(() => {})
    setDuplicando(false); setConfirmarDuplicar(false)
    onDuplicado ? onDuplicado(nuevoId) : onSuccess()
  }

  // ── Precios: renglón abierto para editar ──
  const [sucAbierta, setSucAbierta] = useState<string | null>(null)

  // ── Eliminar / archivar ──
  // Nunca vendido → se borra completo. Con ventas → solo se archiva (para no perder el historial).
  const [ventasDelProducto, setVentasDelProducto] = useState<number | null>(null)
  const [confirmarEliminar, setConfirmarEliminar] = useState(false)
  const [eliminando,        setEliminando]        = useState(false)

  const pedirEliminar = async () => {
    if (!producto) return
    setErrorFoto('')
    const { count } = await supabase.from('venta_items').select('id', { count: 'exact', head: true }).eq('producto_id', producto.id)
    setVentasDelProducto(count || 0)
    setConfirmarEliminar(true)
  }

  const eliminarOArchivar = async () => {
    if (!producto) return
    setEliminando(true)
    const quien = `${staff?.nombre} ${staff?.primer_apellido}`
    if (ventasDelProducto) {
      // Archivar: desactivado y fuera del menú de todas las sucursales (los precios se conservan)
      const { error } = await supabase.from('productos').update({ activo: false }).eq('id', producto.id)
      if (error) { setErrorFoto('No se pudo archivar: ' + error.message); setEliminando(false); setConfirmarEliminar(false); return }
      await supabase.from('producto_precios').update({ activo: false }).eq('producto_id', producto.id)
      logActividad({
        tipo: 'producto_archivado', tabla: 'productos', accion: 'UPDATE', sucursal_id: null, staff_id: staff?.id,
        descripcion: `${quien} archivó el producto "${producto.nombre}"`,
        metadata: { producto_id: producto.id, ventas: ventasDelProducto },
      })?.catch?.(() => {})
    } else {
      // Eliminar completo: receta, precios, inventario, fotos y el producto
      await supabase.from('receta_ingredientes').delete().eq('producto_id', producto.id)
      await supabase.from('producto_precios').delete().eq('producto_id', producto.id)
      await supabase.from('inventario_productos').delete().eq('producto_id', producto.id)
      const { error } = await supabase.from('productos').delete().eq('id', producto.id)
      if (error) {
        setErrorFoto('No se pudo eliminar (puede que esté ligado a otra cosa, como una promoción). Archívalo o avisa a sistemas. ' + error.message)
        setEliminando(false); setConfirmarEliminar(false); return
      }
      if (producto.imagen_url) borrarFoto(producto.imagen_url)
      if (producto.imagen_email_url) borrarFoto(producto.imagen_email_url)
      logActividad({
        tipo: 'producto_eliminado', tabla: 'productos', accion: 'DELETE', sucursal_id: null, staff_id: staff?.id,
        descripcion: `${quien} eliminó el producto "${producto.nombre}"`,
        metadata: { producto_id: producto.id, nombre: producto.nombre },
      })?.catch?.(() => {})
    }
    setEliminando(false); setConfirmarEliminar(false)
    onSuccess()
  }

  const handleGuardar = async (forzar = false) => {
    const nombreLimpio = limpiarNombre(nombre)          // sin espacios al inicio, al final ni dobles
    if (!nombreLimpio || !categoria) return
    setGuardando(true)

    // Aviso (no bloquea) si ya hay otro producto con el mismo nombre
    const { data: existentes } = await supabase.from('productos').select('id, nombre')
    const repetido = (existentes || []).some(p => p.id !== producto?.id && normalizar(p.nombre) === normalizar(nombreLimpio))
    if (repetido && !forzar) {
      setNombreRepetido(nombreLimpio)
      setGuardando(false)
      return
    }

    // Toda medida de la receta debe poder convertirse a la unidad del inventario
    setErrorReceta('')
    if (tipo === 'con_receta') {
      const { faltan, sinMedida } = filasReceta('')
      if (sinMedida.length || faltan.length) {
        setErrorReceta(sinMedida.length
          ? `Escribe la medida de: ${sinMedida.join(', ')} (por ejemplo g, ml, cucharada, taza).`
          : `Falta la equivalencia de: ${faltan.join(', ')}. Escríbela debajo del ingrediente.`)
        setActiveTab('receta'); setGuardando(false)
        return
      }
    }

    // Foto: se sube ANTES de tocar la base. Si falla, no se guarda nada y se puede reintentar.
    const productoId: string = producto?.id || crypto.randomUUID()
    const correoGuardado: string | null = producto?.imagen_email_url || null
    let imagen_url: string | null = quitarFoto ? null : fotoGuardada
    let imagen_email_url: string | null = quitarFoto ? null : correoGuardado
    if (fotoNueva) {
      try { imagen_url = await subirFoto(productoId, fotoNueva) }
      catch (e: any) { setErrorFoto(e.message); setActiveTab('info'); setGuardando(false); return }
      // La copia para correos no es indispensable: si falla, el correo usa la foto normal
      imagen_email_url = null
      if (fotoCorreo) { try { imagen_email_url = await subirFotoCorreo(productoId, fotoCorreo) } catch {} }
    }
    const limpiarSubidas = async () => {
      if (!fotoNueva) return
      await borrarFoto(imagen_url)
      if (imagen_email_url) await borrarFoto(imagen_email_url)
    }

    if (esNuevo) {
      // Crear producto
      const { data: prod, error: errP } = await supabase.from('productos').insert({
        id: productoId, nombre: nombreLimpio, categoria, tipo, descripcion, activo, imagen_url, imagen_email_url,
      }).select().single()

      if (!prod) {
        await limpiarSubidas()
        setErrorFoto(/imagen_(email_)?url/.test(errP?.message || '')
          ? 'Falta actualizar la base de datos para guardar fotos. Avisa a sistemas.'
          : 'No se pudo crear el producto' + (errP?.message ? ': ' + errP.message : ''))
        setGuardando(false); return
      }

      // Insertar receta (si falla, se deshace el producto para no dejarlo a medias)
      if (tipo === 'con_receta') {
        const { filas } = filasReceta(prod.id)
        if (filas.length) {
          const { error: errR } = await supabase.from('receta_ingredientes').insert(filas)
          if (errR) {
            await supabase.from('productos').delete().eq('id', prod.id)
            setErrorReceta(mensajeReceta(errR.message)); setGuardando(false)
            return
          }
        }
      }

      // Insertar precios
      const preciosInsert = sucursales
        .filter(s => precios[s.id] && vendeEn[s.id] && puedeEnSucursal(s.id))
        .map(s => ({
          producto_id:  prod.id,
          sucursal_id:  s.id,
          precio_venta: parseFloat(precios[s.id]),
          costo_total:  parseFloat(costos[s.id] || '0'),
          activo:       true,
        }))
      if (preciosInsert.length > 0) await supabase.from('producto_precios').insert(preciosInsert)

    } else {
      // Actualizar producto
      const { error: errU } = await supabase.from('productos')
        .update({ nombre: nombreLimpio, categoria, tipo, descripcion, activo, imagen_url, imagen_email_url }).eq('id', producto.id)
      if (errU) {
        await limpiarSubidas()
        setErrorFoto(/imagen_(email_)?url/.test(errU.message)
          ? 'Falta actualizar la base de datos para guardar fotos. Avisa a sistemas.'
          : 'No se pudo guardar: ' + errU.message)
        setGuardando(false); return
      }

      // Actualizar receta: primero se inserta la nueva y solo si salió bien se borra la anterior
      if (tipo === 'con_receta') {
        const { data: viejas } = await supabase.from('receta_ingredientes').select('id').eq('producto_id', producto.id)
        const { filas } = filasReceta(producto.id)
        if (filas.length) {
          const { error: errR } = await supabase.from('receta_ingredientes').insert(filas)
          if (errR) { setErrorReceta(mensajeReceta(errR.message)); setGuardando(false); return }
        }
        const ids = (viejas || []).map((v: any) => v.id)
        if (ids.length) await supabase.from('receta_ingredientes').delete().in('id', ids)
      }

      // Actualizar precios — upsert
      // "Se vende aquí" apagado = activo:false (no se borra, para conservar el precio)
      for (const s of sucursales) {
        if (!puedeEnSucursal(s.id)) continue              // no se tocan los precios de otras sucursales
        const existe = producto.producto_precios?.some((pp: any) => pp.sucursal_id === s.id)
        const vende  = !!vendeEn[s.id]
        if (!existe && !(vende && precios[s.id])) continue
        if (precios[s.id]) {
          await supabase.from('producto_precios').upsert({
            producto_id:  producto.id,
            sucursal_id:  s.id,
            precio_venta: parseFloat(precios[s.id]),
            costo_total:  parseFloat(costos[s.id] || '0'),
            activo:       vende,
          }, { onConflict: 'producto_id,sucursal_id' })
        } else if (existe && !vende) {
          await supabase.from('producto_precios').update({ activo: false })
            .eq('producto_id', producto.id).eq('sucursal_id', s.id)
        }
      }
    }

    await logActividad({
      tipo:        producto ? 'producto_editado' : 'producto_creado',
      descripcion: `${staff?.nombre} ${staff?.primer_apellido} ${producto ? 'editó' : 'creó'} el producto "${nombreLimpio}"`,
      tabla:       'productos',
      accion:      producto ? 'UPDATE' : 'INSERT',
      metadata:    {
        producto_id: productoId,
        foto:        fotoNueva ? 'nueva' : quitarFoto ? 'quitada' : undefined,
        nombre: nombreLimpio,
        categoria,
        tipo,
      },
      sucursal_id: null,
      staff_id:    staff?.id,
    })

    // La foto anterior ya no se usa: se borra del almacenamiento
    if ((fotoNueva || quitarFoto) && fotoGuardada && fotoGuardada !== imagen_url) borrarFoto(fotoGuardada)
    if ((fotoNueva || quitarFoto) && correoGuardado && correoGuardado !== imagen_email_url) borrarFoto(correoGuardado)

    setGuardando(false)
    onSuccess()
  }

  if (!isOpen) return null

  const nSucursales = Object.values(vendeEn).filter(Boolean).length
  const precioAqui  = sucursalId && precios[sucursalId] ? Number(precios[sucursalId]) : null
  const costoAqui   = sucursalId && costos[sucursalId] ? Number(costos[sucursalId]) : null
  const margenAqui  = precioAqui && costoAqui != null ? ((precioAqui - costoAqui) / precioAqui) * 100 : null
  const campo    = 'w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm outline-none focus:border-gray-400 transition'
  const etiqueta = 'block text-[10.5px] font-black text-gray-500 uppercase tracking-wider mb-1.5'
  const dinero   = (n: any) => `$${Number(n || 0).toLocaleString('es-MX')}`
  const ingredientes = receta.filter(r => r.insumo_id).length

  return (
    <>
      <style>{`
        @keyframes drawerEntra { 0% { transform: translateX(48px); opacity: 0 } 60% { transform: translateX(-6px); opacity: 1 } 100% { transform: translateX(0) } }
        @keyframes fondoEntra  { from { opacity: 0 } to { opacity: 1 } }
      `}</style>
      <div onClick={onClose} className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm" style={{ animation: 'fondoEntra .2s ease-out' }} />

      {/* Panel flotante */}
      <div className="fixed z-50 top-3 right-3 bottom-3 w-[580px] max-w-[calc(100vw-24px)] bg-white rounded-[28px] shadow-2xl overflow-hidden flex flex-col"
        style={{ animation: 'drawerEntra .45s cubic-bezier(.22,1,.36,1)' }}>

        {/* ── Encabezado oscuro ── */}
        <div className="px-6 pt-6 pb-5 text-white" style={{ backgroundColor: '#171B24' }}>
          <div className="flex items-start gap-4">
            {/* Foto (o cuadro para agregarla) */}
            {fotoMostrada ? (
              <button type="button" onClick={abrirSelector} title="Cambiar foto"
                className="relative w-20 h-20 rounded-[20px] overflow-hidden flex-none bg-white group">
                <img src={fotoMostrada} alt={nombre} className="w-full h-full object-cover" />
                <span className="absolute inset-0 bg-black/0 group-hover:bg-black/35 transition" />
                <span className="absolute right-1.5 bottom-1.5 w-6 h-6 rounded-lg bg-[#171B24] border-2 border-white flex items-center justify-center">
                  <Camera size={11} />
                </span>
              </button>
            ) : (
              <button type="button" onClick={abrirSelector}
                onDragOver={e => { e.preventDefault(); setArrastrando(true) }}
                onDragLeave={() => setArrastrando(false)}
                onDrop={e => { e.preventDefault(); setArrastrando(false); elegirFoto(e.dataTransfer.files?.[0]) }}
                className={`w-20 h-20 rounded-[20px] flex-none border-[1.5px] border-dashed flex flex-col items-center justify-center gap-1 text-[9.5px] font-black leading-tight transition ${
                  arrastrando ? 'border-white bg-white/10 text-white' : 'border-[#4b5263] bg-[#252a35] text-gray-400 hover:text-white hover:border-gray-300'}`}>
                <ImagePlus size={18} />
                AGREGAR<br />FOTO
              </button>
            )}

            <div className="flex-1 min-w-0">
              <h2 className="text-[22px] font-black leading-tight truncate">{esNuevo ? (nombre || 'Nuevo producto') : (nombre || producto.nombre)}</h2>
              <p className="text-xs text-gray-400 mt-1 truncate">{descripcion || (esNuevo ? 'The Galley Smoothie Bar' : 'Sin descripción')}</p>
              <div className="flex flex-wrap gap-1.5 mt-2.5">
                {!esNuevo && (
                  <span className={`text-[10.5px] font-black px-2 py-0.5 rounded-md ${activo ? 'bg-emerald-900 text-emerald-300' : 'bg-white/10 text-gray-300'}`}>
                    {activo ? 'Activo' : 'Inactivo'}
                  </span>
                )}
                <span className="text-[10.5px] font-black px-2 py-0.5 rounded-md bg-white text-gray-900">{categoria}</span>
                <span className="text-[10.5px] font-black px-2 py-0.5 rounded-md bg-indigo-950 text-indigo-300">{tipo === 'con_receta' ? 'Con receta' : 'Simple'}</span>
                {!fotoMostrada && <span className="text-[10.5px] font-black px-2 py-0.5 rounded-md bg-amber-950 text-amber-400">Sin foto</span>}
                {!esNuevo && (
                  <span className="text-[10.5px] font-black px-2 py-0.5 rounded-md bg-white text-gray-900 flex items-center gap-1">
                    <span className={`w-1.5 h-1.5 rounded-full ${nSucursales ? 'bg-emerald-500' : 'bg-gray-400'}`} />
                    {nSucursales ? `${nSucursales} sucursal${nSucursales === 1 ? '' : 'es'}` : 'No se vende'}
                  </span>
                )}
              </div>
            </div>
            <button onClick={onClose} className="p-1.5 -mr-1.5 hover:bg-white/10 rounded-lg text-gray-400"><X size={18} /></button>
          </div>

          {/* Acciones */}
          {!esNuevo && (
            <div className="flex flex-wrap gap-2 mt-4">
              <button type="button" onClick={abrirSelector}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3a404d] text-xs font-black hover:bg-white/5 transition">
                <Camera size={13} /> {fotoMostrada ? 'Cambiar foto' : 'Agregar foto'}
              </button>
              <button type="button" onClick={() => setConfirmarDuplicar(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3a404d] text-xs font-black hover:bg-white/5 transition">
                <Copy size={13} /> Duplicar producto
              </button>
              <button type="button" onClick={() => setActivo((a: boolean) => !a)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#3a404d] text-xs font-black hover:bg-white/5 transition ${activo ? 'text-red-300' : 'text-emerald-300'}`}>
                <Power size={13} /> {activo ? 'Desactivar' : 'Activar'}
              </button>
            </div>
          )}

          {/* Datos en esta sucursal */}
          {!esNuevo && (
            <div className="grid grid-cols-4 gap-2 mt-4">
              {[
                { t: 'Precio aquí',  v: precioAqui != null ? dinero(precioAqui) : '—' },
                { t: 'Costo',        v: costoAqui != null ? dinero(costoAqui) : '—' },
                { t: 'Margen',       v: margenAqui != null ? `${margenAqui.toFixed(0)}%` : '—', c: margenAqui != null ? (margenAqui >= 50 ? 'text-emerald-300' : margenAqui >= 30 ? 'text-amber-300' : 'text-red-300') : '' },
                { t: 'Puedes hacer', v: puedesHacer == null ? '—' : String(puedesHacer), c: puedesHacer == null ? '' : puedesHacer === 0 ? 'text-red-300' : puedesHacer <= 3 ? 'text-amber-300' : '' },
              ].map(d => (
                <div key={d.t} className="bg-[#252a35] rounded-2xl px-3 py-2.5">
                  <p className="text-[10.5px] text-gray-400">{d.t}</p>
                  <p className={`text-lg font-black mt-0.5 ${d.c || ''}`}>{d.v}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Pestañas ── */}
        <div className="flex gap-1.5 px-5 py-3 border-b border-gray-100">
          {[
            { key: 'info',    label: 'Información' },
            { key: 'receta',  label: ingredientes ? `Receta · ${ingredientes}` : 'Receta', show: tipo === 'con_receta' },
            { key: 'precios', label: nSucursales ? `Precios · ${nSucursales}` : 'Precios' },
          ].filter(t => t.show !== false).map(t => (
            <button key={t.key} onClick={() => setActiveTab(t.key as any)}
              className={`px-3.5 py-2 rounded-xl text-xs font-black transition ${
                activeTab === t.key ? 'text-white' : 'text-gray-500 hover:bg-gray-100'}`}
              style={activeTab === t.key ? { backgroundColor: '#171B24' } : undefined}>
              {t.label}
            </button>
          ))}
        </div>

        {/* ── Contenido ── */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          <input id="foto-producto" type="file" accept="image/*" className="hidden"
            onChange={e => { elegirFoto(e.target.files?.[0]); e.target.value = '' }} />
          {errorFoto && <p className="text-xs font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{errorFoto}</p>}

          {activeTab === 'info' && (
            <>
              {/* Sin foto: cuadro grande para arrastrar */}
              {!fotoMostrada && (
                <button type="button" onClick={abrirSelector}
                  onDragOver={e => { e.preventDefault(); setArrastrando(true) }}
                  onDragLeave={() => setArrastrando(false)}
                  onDrop={e => { e.preventDefault(); setArrastrando(false); elegirFoto(e.dataTransfer.files?.[0]) }}
                  className={`w-full border-2 border-dashed rounded-2xl px-6 py-6 text-center transition ${
                    arrastrando ? 'border-gray-900 bg-gray-100' : 'border-gray-300 bg-gray-50 hover:border-gray-400'}`}>
                  <span className="mx-auto w-11 h-11 rounded-xl bg-white border border-gray-100 flex items-center justify-center text-gray-500">
                    <ImagePlus size={20} />
                  </span>
                  <p className="text-sm font-black text-gray-900 mt-3">Arrastra la foto aquí o toca para elegirla</p>
                  <p className="text-xs text-gray-500 mt-1 leading-relaxed">En el celular puedes tomarla con la cámara.<br />Se recorta en cuadro y se hace ligera sola.</p>
                  {quitarFoto && fotoGuardada && (
                    <span onClick={e => { e.stopPropagation(); setQuitarFoto(false) }}
                      className="inline-block mt-3 text-xs font-bold text-gray-500 underline">Deshacer: dejar la foto que tenía</span>
                  )}
                </button>
              )}

              {/* Con foto: avisos de la foto */}
              {fotoMostrada && (
                <div className="flex items-center gap-3 border border-gray-100 rounded-2xl px-4 py-3">
                  <img src={fotoMostrada} alt="" className="w-10 h-10 rounded-xl object-cover" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-black text-gray-900">{fotoNueva ? 'Foto nueva · se sube al guardar' : 'Foto del producto'}</p>
                    <p className="text-xs text-gray-400">Se ve en la app y en el punto de venta de todas las sucursales.</p>
                  </div>
                  <button type="button"
                    onClick={() => { if (fotoNueva) { setFotoNueva(null); setFotoVista(null); setFotoCorreo(null); if (!fotoGuardada) return } setQuitarFoto(true) }}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold border border-gray-200 text-red-600 hover:bg-red-50 transition">
                    Quitar
                  </button>
                </div>
              )}

              <div className="border border-gray-100 rounded-2xl p-4 space-y-3">
                <div>
                  <label className={etiqueta}>Nombre</label>
                  <input className={campo} value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Ej. Berry Blast" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={etiqueta}>Categoría</label>
                    <select className={campo} value={categoria} onChange={e => setCategoria(e.target.value)}>
                      {CATEGORIAS.map(c => <option key={c}>{c}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={etiqueta}>Tipo</label>
                    <select className={campo} value={tipo} onChange={e => setTipo(e.target.value as any)}>
                      <option value="con_receta">Con receta</option>
                      <option value="simple">Simple</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={etiqueta}>Descripción <span className="normal-case tracking-normal text-gray-400">· sale en la app</span></label>
                  <textarea className={`${campo} resize-none`} rows={3} value={descripcion}
                    onChange={e => setDescripcion(e.target.value)} placeholder="Ej. Fresa, mora azul, plátano y proteína" />
                </div>
              </div>

              <div className="flex items-center justify-between border border-gray-100 rounded-2xl px-4 py-3.5">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-gray-100 text-gray-600 flex items-center justify-center"><Power size={15} /></span>
                  <div>
                    <p className="text-sm font-black text-gray-900">Producto activo</p>
                    <p className="text-xs text-gray-400">Aparece en el punto de venta y en la app</p>
                  </div>
                </div>
                <button onClick={() => setActivo((p: boolean) => !p)}
                  className={`w-10 h-6 rounded-full transition-colors relative ${activo ? 'bg-emerald-500' : 'bg-gray-200'}`}>
                  <span className={`absolute top-0.5 w-5 h-5 bg-white rounded-full shadow transition-transform ${activo ? 'translate-x-4' : 'translate-x-0.5'}`} />
                </button>
              </div>
            </>
          )}

          {activeTab === 'receta' && tipo === 'con_receta' && (
            <>
              <div className="flex items-center justify-between">
                <p className="text-sm font-black text-gray-900">{receta.length} ingrediente{receta.length === 1 ? '' : 's'}</p>
                <button onClick={agregarIngrediente}
                  className="flex items-center gap-1.5 text-xs font-black px-3 py-2 rounded-xl text-white transition" style={{ backgroundColor: '#171B24' }}>
                  <Plus size={12} /> Agregar ingrediente
                </button>
              </div>
              {receta.map((r, idx) => (
                <div key={idx} className="border border-gray-100 rounded-2xl p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-[10.5px] font-black uppercase tracking-wider text-gray-400">Ingrediente {idx + 1}</p>
                    <div className="flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-gray-500 cursor-pointer">
                        <input type="checkbox" checked={r.es_opcional} className="rounded accent-[#171B24]"
                          onChange={e => actualizarIngrediente(idx, 'es_opcional', e.target.checked)} />
                        Opcional
                      </label>
                      <button onClick={() => { setReceta(prev => prev.filter((_, i) => i !== idx)); setEquivTemp({}) }}
                        className="p-1.5 hover:bg-red-50 rounded-lg text-red-400" title="Quitar ingrediente">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                  <select className={campo} value={r.insumo_id} onChange={e => actualizarIngrediente(idx, 'insumo_id', e.target.value)}>
                    <option value="">Seleccionar insumo...</option>
                    {insumos.map(ins => <option key={ins.id} value={ins.id}>{ins.nombre} ({ins.unidad})</option>)}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input type="number" placeholder="Cantidad" min="0" step="any" className={campo}
                      value={r.cantidad} onChange={e => actualizarIngrediente(idx, 'cantidad', e.target.value)} />
                    <MedidaInput
                      value={r.unidad || ''}
                      onChange={v => actualizarIngrediente(idx, 'unidad', v)}
                      extras={[
                        ...(insumos.find(i => i.id === r.insumo_id)?.unidad ? [insumos.find(i => i.id === r.insumo_id)!.unidad] : []),
                        ...Object.keys(equivalencias).filter(k => k.startsWith(`${r.insumo_id}|`)).map(k => k.split('|')[1]),
                      ]}
                    />
                  </div>
                  {estadoIngrediente(r, idx)}
                </div>
              ))}
              {receta.length === 0 && (
                <div className="text-center py-10 border border-dashed border-gray-200 rounded-2xl text-gray-400 text-sm">
                  Sin ingredientes. Toca <b className="text-gray-600">Agregar ingrediente</b>.
                </div>
              )}
            </>
          )}

          {activeTab === 'precios' && (
            <>
              <p className="text-xs text-gray-500">Toca una sucursal para editar su precio. Apaga el interruptor para quitarlo del menú de esa sucursal sin perder el precio.</p>
              {sucursales.map(s => {
                const puede  = puedeEnSucursal(s.id)
                const vende  = !!vendeEn[s.id]
                const abierta = sucAbierta === s.id
                const m = precios[s.id] && costos[s.id]
                  ? (((parseFloat(precios[s.id]) - parseFloat(costos[s.id])) / parseFloat(precios[s.id])) * 100).toFixed(0) : null
                return (
                  <div key={s.id} className={`border rounded-2xl transition ${abierta ? 'border-gray-900' : 'border-gray-100'} ${!vende && !abierta ? 'opacity-60' : ''}`}>
                    <div className="flex items-center gap-2 pl-4 pr-3 py-3">
                      <button type="button" disabled={!puede} onClick={() => setSucAbierta(abierta ? null : s.id)}
                        className="flex-1 min-w-0 flex items-center gap-2 text-left">
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-black text-gray-900 truncate">{s.nombre}</span>
                          {!puede && <span className="block text-[10.5px] font-bold text-gray-400">Solo lectura · no es tu sucursal</span>}
                        </span>
                        {costos[s.id] && (
                          <span className="hidden sm:block text-xs text-gray-400 whitespace-nowrap">Costo {dinero(costos[s.id])}</span>
                        )}
                        <span className="text-sm font-black whitespace-nowrap text-right min-w-[56px]">
                          {precios[s.id]
                            ? <span className={Number(precios[s.id]) < Number(costos[s.id] || 0) ? 'text-red-500' : 'text-gray-900'}>{dinero(precios[s.id])}</span>
                            : <span className="text-xs font-bold text-gray-300">Sin precio</span>}
                        </span>
                        {puede && <ChevronDown size={14} className={`flex-none text-gray-400 transition ${abierta ? 'rotate-180' : ''}`} />}
                      </button>
                      <button type="button" disabled={!puede} title={vende ? 'Se vende aquí' : 'No se vende aquí'}
                        onClick={() => setVendeEn(prev => ({ ...prev, [s.id]: !prev[s.id] }))}
                        className={`w-9 h-5 rounded-full transition-colors relative flex-none ${vende ? 'bg-emerald-500' : 'bg-gray-200'}`}>
                        <span className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform ${vende ? 'translate-x-4' : 'translate-x-0'}`} />
                      </button>
                    </div>
                    {abierta && puede && (
                      <div className="px-4 pb-4">
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs font-bold text-gray-400">Precio de venta</label>
                            <div className="relative mt-1">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                              <input type="number" min="0" placeholder="0" autoFocus
                                className="w-full pl-7 bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-gray-400"
                                value={precios[s.id] || ''}
                                onChange={e => {
                                  const v = e.target.value
                                  setPrecios(prev => ({ ...prev, [s.id]: v }))
                                  if (v && vendeEn[s.id] === undefined) setVendeEn(prev => ({ ...prev, [s.id]: true }))
                                }} />
                            </div>
                          </div>
                          <div>
                            <label className="text-xs font-bold text-gray-400">Costo total</label>
                            <div className="relative mt-1">
                              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm">$</span>
                              <input type="number" min="0" placeholder="0"
                                className="w-full pl-7 bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-gray-400"
                                value={costos[s.id] || ''} onChange={e => setCostos(prev => ({ ...prev, [s.id]: e.target.value }))} />
                            </div>
                          </div>
                        </div>
                        {m && (Number(m) < 0
                          ? <p className="text-xs font-bold text-red-600 bg-red-50 rounded-lg px-2.5 py-1.5 mt-2">
                              El precio es menor que el costo: pierdes {dinero(parseFloat(costos[s.id]) - parseFloat(precios[s.id]))} por cada uno.
                            </p>
                          : <p className="text-xs font-bold text-gray-400 mt-2">
                              Margen: <span className={Number(m) < 30 ? 'text-amber-600' : 'text-gray-700'}>{m}%</span>
                            </p>)}
                      </div>
                    )}
                  </div>
                )
              })}
            </>
          )}
        </div>

        {/* ── Pie ── */}
        <div className="px-5 py-4 border-t border-gray-100">
          {errorReceta && <p className="mb-3 text-xs font-bold text-red-600 bg-red-50 border border-red-100 rounded-xl px-3 py-2">{errorReceta}</p>}
          <div className="flex gap-2">
            <button onClick={onClose} disabled={guardando}
              className="flex-1 py-3 rounded-xl text-sm font-bold text-gray-600 border border-gray-200 hover:bg-gray-50 transition disabled:opacity-40">
              Cancelar
            </button>
            <button onClick={() => handleGuardar()} disabled={!nombre || guardando}
              className="flex-1 py-3 rounded-xl text-sm font-black text-white disabled:opacity-40 transition flex items-center justify-center gap-2"
              style={{ backgroundColor: '#171B24' }}>
              {guardando && <RefreshCw size={14} className="animate-spin" />}
              {guardando ? (fotoNueva ? 'Subiendo foto…' : 'Guardando…') : esNuevo ? 'Crear producto' : 'Guardar cambios'}
            </button>
          </div>
          {!esNuevo && (
            <button type="button" onClick={pedirEliminar} disabled={guardando || eliminando}
              className="w-full mt-2 py-2 rounded-xl text-xs font-bold text-red-500 hover:bg-red-50 transition flex items-center justify-center gap-1.5 disabled:opacity-40">
              <Trash2 size={12} /> Eliminar producto
            </button>
          )}
        </div>
      </div>

      {recortando && (
        <ModalRecorteFoto
          archivo={recortando}
          nombre={nombre}
          descripcion={descripcion}
          precio={precioAqui}
          onCancelar={() => setRecortando(null)}
          onListo={(foto, vista, correo) => {
            setRecortando(null)
            setFotoNueva(foto); setFotoVista(vista); setFotoCorreo(correo); setQuitarFoto(false); setErrorFoto('')
          }}
        />
      )}

      <ModalConfirmacion
        isOpen={confirmarDuplicar}
        icono={<Copy size={18} />}
        titulo="Duplicar producto"
        subtitulo={producto?.nombre}
        mensaje={<>Se crea <b className="text-gray-900">"{producto?.nombre} (copia)"</b> con la misma receta, precios y foto. Queda <b className="text-gray-900">inactivo</b> para que le cambies lo que necesites antes de venderlo.</>}
        textoConfirmar="Duplicar"
        cargando={duplicando}
        onClose={() => setConfirmarDuplicar(false)}
        onConfirm={duplicar}
      />

      <ModalConfirmacion
        isOpen={confirmarEliminar}
        icono={<Trash2 size={18} />}
        titulo={ventasDelProducto ? 'Archivar producto' : 'Eliminar producto'}
        subtitulo={producto?.nombre}
        mensaje={ventasDelProducto
          ? <>Este producto ya tiene <b className="text-gray-900">{ventasDelProducto} venta{ventasDelProducto === 1 ? '' : 's'}</b>, así que no se puede eliminar sin perder el historial. Se va a <b className="text-gray-900">archivar</b>: queda desactivado y fuera del menú de todas las sucursales, pero sus ventas y reportes se conservan. Lo puedes volver a ver con "Ver todo el catálogo".</>
          : <>Se va a <b className="text-gray-900">eliminar por completo</b>: receta, precios, inventario y foto. Nunca se ha vendido, así que no afecta ningún reporte. <b className="text-gray-900">No se puede deshacer.</b></>}
        textoConfirmar={ventasDelProducto ? 'Archivar' : 'Eliminar'}
        cargando={eliminando}
        onClose={() => setConfirmarEliminar(false)}
        onConfirm={eliminarOArchivar}
      />

      <ModalConfirmacion
        isOpen={!!nombreRepetido}
        titulo="Ya existe un producto con ese nombre"
        subtitulo="Puede ser un duplicado"
        mensaje={<>Ya hay un producto llamado <b className="text-gray-900">"{nombreRepetido}"</b>. Si es el mismo, conviene editar el existente en lugar de crear otro.</>}
        textoConfirmar="Guardar de todos modos"
        onClose={() => setNombreRepetido(null)}
        onConfirm={() => { setNombreRepetido(null); handleGuardar(true) }}
      />
    </>
  )
}