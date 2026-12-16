'use client'
// src/components/clientes/drawer/tabs/TabPagos.tsx
interface Props { pagos: any[] }

const dinero = (n: any) => `$${Number(n || 0).toLocaleString('es-MX')}`
const ESTATUS: Record<string, string> = {
  Completado: 'bg-emerald-50 text-emerald-700',
  Fallido:    'bg-rose-50 text-rose-700',
  Pendiente:  'bg-amber-50 text-amber-700',
  Reembolsado:'bg-gray-100 text-gray-500',
}

export default function TabPagos({ pagos }: Props) {
  const sorted    = [...pagos].sort((a, b) => new Date(b.fecha_pago).getTime() - new Date(a.fecha_pago).getTime())
  const completos = pagos.filter(p => p.estatus === 'Completado')
  const fallidos  = pagos.filter(p => p.estatus === 'Fallido')
  const total     = completos.reduce((a, p) => a + Number(p.monto || 0), 0)
  const metodo    = completos.sort((a, b) => String(b.fecha_pago).localeCompare(String(a.fecha_pago)))[0]?.metodo_pago || '—'

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl bg-gray-50 px-3 py-2">
          <p className="text-[11px] text-gray-500">Total que ha pagado</p>
          <b className="text-base font-black text-gray-900">{dinero(total)}</b>
        </div>
        <div className={`rounded-xl px-3 py-2 ${fallidos.length ? 'bg-rose-50' : 'bg-gray-50'}`}>
          <p className={`text-[11px] ${fallidos.length ? 'text-rose-600' : 'text-gray-500'}`}>Pagos que no pasaron</p>
          <b className={`text-base font-black ${fallidos.length ? 'text-rose-700' : 'text-gray-900'}`}>{fallidos.length}</b>
        </div>
        <div className="rounded-xl bg-gray-50 px-3 py-2">
          <p className="text-[11px] text-gray-500">Último método de pago</p>
          <b className="block truncate text-base font-black text-gray-900">{metodo}</b>
        </div>
      </div>

      {sorted.length === 0 ? (
        <p className="rounded-[18px] bg-gray-50 px-4 py-8 text-center text-sm text-gray-400">Este cliente todavía no tiene pagos registrados.</p>
      ) : (
        <div>
          {sorted.map(p => (
            <div key={p.id} className="grid grid-cols-[70px_minmax(0,1fr)_auto] items-center gap-3 border-b border-gray-100 py-2.5 text-sm last:border-0">
              <b className="text-[13px] text-gray-900">
                {new Date(p.fecha_pago).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', timeZone: 'America/Mexico_City' }).replace('.', '')}
              </b>
              <div className="min-w-0">
                <b className="block truncate text-gray-900">{p.concepto || 'Pago de membresía'}</b>
                <p className="truncate text-xs text-gray-500">
                  {[p.metodo_pago, p.sucursales?.nombre, p.estatus === 'Fallido' && p.motivo_fallo].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div className="text-right">
                <b className="block text-gray-900">{dinero(p.monto)}</b>
                <span className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${ESTATUS[p.estatus] || 'bg-gray-100 text-gray-500'}`}>
                  {p.estatus === 'Fallido' ? 'No pasó' : p.estatus || '—'}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}