'use client'
// src/app/dashboard/reportes/page.tsx — catálogo del módulo de Reportes.
// Cada tarjeta abre su reporte: periodo, sucursal, totales, vista previa y descarga en Excel o CSV.
import { useState } from 'react'
import Link from 'next/link'
import { motion, AnimatePresence } from 'framer-motion'
import { Receipt, BarChart3, CreditCard, Coffee, Users, AlertCircle, CalendarDays, Smartphone, Lock, Sparkles, Star } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'

const NEGRO = '#171B24'
type Publico = 'Dirección' | 'Contador' | 'Gerencia'
const COLOR: Record<Publico, string> = {
  'Dirección': 'bg-violet-100 text-violet-800',
  'Contador': 'bg-sky-100 text-sky-800',
  'Gerencia': 'bg-green-100 text-green-800',
}

const REPORTES: { href: string; titulo: string; texto: string; publico: Publico; icono: React.ElementType; listo: boolean; soloDireccion?: boolean }[] = [
  { href: '/dashboard/reportes/transacciones', titulo: 'Transacciones', publico: 'Contador', icono: Receipt, listo: true,
    texto: 'Cada cobro del periodo: membresías, paquetes y The Galley, con método, comisión y neto.' },
  { href: '/dashboard/reportes/ver/corte', titulo: 'Corte mensual por sucursal', publico: 'Dirección', icono: BarChart3, listo: true,
    texto: 'Ingresos por origen y método de pago de cada sucursal, contra el periodo anterior.' },
  { href: '/dashboard/reportes/ver/planes', titulo: 'Membresías y paquetes vendidos', publico: 'Dirección', icono: CreditCard, listo: true,
    texto: 'Qué se vendió, cuántos, a qué precio, con qué promoción y por qué canal.' },
  { href: '/dashboard/reportes/ver/galley', titulo: 'Ventas The Galley', publico: 'Contador', icono: Coffee, listo: true,
    texto: 'Por ticket y por producto: piezas, venta, costo de insumos y margen.' },
  { href: '/dashboard/reportes/ver/clientes', titulo: 'Movimiento de clientes', publico: 'Gerencia', icono: Users, listo: true,
    texto: 'Altas, renovaciones, bajas y vencimientos del periodo, con nombre, plan y fecha.' },
  { href: '/dashboard/reportes/ver/fallidos', titulo: 'Pagos fallidos y por cobrar', publico: 'Gerencia', icono: AlertCircle, listo: true,
    texto: 'Quién debe, cuánto, desde cuándo y cuántos intentos de cobro lleva.' },
  { href: '/dashboard/reportes/ver/clases', titulo: 'Clases y ocupación', publico: 'Gerencia', icono: CalendarDays, listo: true,
    texto: 'Por clase, coach y room: clases dadas, asistentes, ocupación, quién llegó (Navy o plataformas) y calificación.' },
  { href: '/dashboard/reportes/ver/calificaciones', titulo: 'Calificaciones', publico: 'Gerencia', icono: Star, listo: true,
    texto: 'Lo que califican los clientes en la app: estrellas y comentarios por clase y por coach.' },
  { href: '/dashboard/reportes/ver/plataformas', titulo: 'Visitas Wellhub y TotalPass', publico: 'Contador', icono: Smartphone, listo: true,
    texto: 'Visitas por plataforma, cliente y fecha, para cuadrar contra lo que pagan.' },
  { href: '/dashboard/reportes/ver/nomina', titulo: 'Nómina de coaches', publico: 'Dirección', icono: Lock, listo: true, soloDireccion: true,
    texto: 'Lo que se paga a cada coach por clase: pago, bonos, total y clases sin checar.' },
]

export default function ReportesPage() {
  const { staff } = useAuth()
  const [publico, setPublico] = useState<Publico | null>(null)
  const esDireccion = staff?.rol === 'direccion'
  const visibles = REPORTES.filter(r => (!r.soloDireccion || esDireccion) && (!publico || r.publico === publico))

  return (
    <div className="mx-auto max-w-[1180px] space-y-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35 }} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-black tracking-tight text-gray-900">Reportes</h1>
          <p className="mt-1 text-sm text-gray-500">Elige un reporte, el periodo y la sucursal. Se descarga en Excel o CSV.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {([null, 'Dirección', 'Contador', 'Gerencia'] as (Publico | null)[]).map(p => (
            <button key={p || 'todos'} onClick={() => setPublico(p)}
              className={`relative rounded-full border px-3.5 py-2 text-[13px] font-bold transition-colors ${publico === p ? 'border-transparent text-white' : 'border-gray-200 bg-white text-gray-600 hover:border-gray-400'}`}>
              {publico === p && <motion.span layoutId="reportes-publico" className="absolute inset-0 rounded-full" style={{ background: NEGRO }}
                transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <span className="relative">{p || `Todos · ${REPORTES.filter(r => !r.soloDireccion || esDireccion).length}`}</span>
            </button>
          ))}
        </div>
      </motion.div>

      <motion.div layout className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence mode="popLayout">
        {visibles.map((r, i) => {
          const contenido = (
            <>
              <div className="flex items-center justify-between">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-gray-100 transition-colors group-hover:bg-[#171B24]">
                  <r.icono size={20} className="text-gray-900 transition-colors group-hover:text-white" />
                </span>
                <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${COLOR[r.publico]}`}>{r.soloDireccion ? 'Solo Dirección' : r.publico}</span>
              </div>
              <h2 className="mt-1 text-[17px] font-extrabold text-gray-900">{r.titulo}</h2>
              <p className="text-[13px] leading-relaxed text-gray-500">{r.texto}</p>
              <span className={`mt-auto flex items-center gap-1 pt-1 text-[13px] font-bold ${r.listo ? 'text-gray-900' : 'text-gray-400'}`}>
                {r.listo ? <>Abrir reporte <span className="transition-transform group-hover:translate-x-1">→</span></> : 'Próximamente'}
              </span>
            </>
          )
          const clases = 'flex h-full min-h-[190px] flex-col gap-2.5 rounded-[20px] border-[1.5px] bg-white p-5 transition-colors'
          return (
            <motion.div key={r.titulo} layout initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }} transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1], delay: i * 0.04 }}
              whileHover={{ y: -4 }} whileTap={{ scale: 0.98 }}>
              {r.listo
                ? <Link href={r.href} prefetch={false} className={`${clases} group border-gray-200 hover:border-gray-900 hover:shadow-[0_18px_40px_-24px_rgba(17,24,39,.45)]`}>{contenido}</Link>
                : <div className={`${clases} border-gray-200 opacity-70`}>{contenido}</div>}
            </motion.div>
          )
        })}
        </AnimatePresence>
      </motion.div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: 0.4 }}
        className="flex flex-wrap items-center gap-4 rounded-[20px] p-5 text-white" style={{ background: NEGRO }}>
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-white/10"><Sparkles size={20} /></span>
        <div className="min-w-[240px] flex-1">
          <p className="text-[15px] font-extrabold">Resumen del mes con IA · próximamente</p>
          <p className="mt-0.5 text-[13px] text-white/65">Una página para Dirección con lo que subió, lo que bajó y qué revisar, con el Excel adjunto.</p>
        </div>
      </motion.div>
    </div>
  )
}