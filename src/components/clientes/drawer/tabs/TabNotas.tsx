'use client'
// src/components/clientes/drawer/tabs/TabNotas.tsx — notas del equipo sobre el cliente
import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/context/AuthContext'
import { Check, Trash2, StickyNote } from 'lucide-react'

interface Nota {
  id: string; autor: string; rol: string; contenido: string
  tags: string[]; created_at: string
}

interface Props {
  clienteId: string
  notas:     Nota[]
  onRefresh: () => void
}

const TAGS_NOTAS = ['VIP', 'Lesión de hombro', 'Lesión de rodilla', 'Riesgo de que se vaya', 'Le interesa subir de plan']

export default function TabNotas({ clienteId, notas, onRefresh }: Props) {
  const { staff } = useAuth()
  const [contenido, setContenido] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const toggleTag = (t: string) => setTags(p => p.includes(t) ? p.filter(x => x !== t) : [...p, t])

  const guardar = async () => {
    if (!contenido.trim()) return
    setSaving(true); setError('')
    const { error: e } = await supabase.from('notas_cliente').insert([{
      cliente_id: clienteId,
      autor:      `${staff?.nombre || ''} ${staff?.primer_apellido || ''}`.trim() || 'Equipo',
      rol:        staff?.rol || 'Front',
      contenido:  contenido.trim(),
      tags,
    }])
    setSaving(false)
    if (e) { setError(`No se pudo guardar la nota: ${e.message}`); return }
    setContenido(''); setTags([]); onRefresh()
  }

  const eliminar = async (id: string) => {
    if (!confirm('¿Borrar esta nota?')) return
    await supabase.from('notas_cliente').delete().eq('id', id)
    onRefresh()
  }

  return (
    <div className="space-y-4">
      <div className="rounded-[18px] border border-gray-200 p-4">
        <p className="text-sm font-black text-gray-900">Agregar una nota</p>
        <p className="mb-3 text-xs text-gray-500">La ve todo el equipo. Sirve para avisar algo del cliente (lesiones, preferencias, quejas).</p>
        <textarea rows={3} value={contenido} onChange={e => setContenido(e.target.value)}
          placeholder="Ej. Prefiere clases de la mañana · Tiene molestia en la rodilla derecha"
          className="w-full resize-none rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:border-gray-400" />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {TAGS_NOTAS.map(t => (
            <button key={t} onClick={() => toggleTag(t)}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                tags.includes(t) ? 'bg-[#171B24] text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              {t}
            </button>
          ))}
        </div>
        {error && <p className="mt-2 text-xs font-bold text-rose-600">{error}</p>}
        <div className="mt-3 flex justify-end">
          <button onClick={guardar} disabled={saving || !contenido.trim()}
            className="flex items-center gap-1.5 rounded-xl bg-[#171B24] px-4 py-2 text-xs font-bold text-white transition hover:opacity-90 disabled:opacity-40">
            <Check size={12} /> {saving ? 'Guardando…' : 'Guardar nota'}
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-sm font-black text-gray-900">Notas del equipo</p>
        {notas.length === 0 ? (
          <p className="rounded-[18px] bg-gray-50 px-4 py-5 text-center text-sm text-gray-400">Nadie ha dejado notas de este cliente.</p>
        ) : (
          <div className="space-y-2">
            {notas.map(n => (
              <div key={n.id} className="flex gap-3 rounded-2xl bg-gray-50 px-4 py-3">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-white text-gray-600"><StickyNote size={15} /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-[13px] font-bold text-gray-900">{n.autor}{n.rol ? <span className="font-normal text-gray-500"> · {n.rol}</span> : null}</p>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="text-[11px] text-gray-400">
                        {new Date(n.created_at).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                      <button onClick={() => eliminar(n.id)} title="Borrar nota" className="text-gray-300 transition hover:text-rose-500"><Trash2 size={13} /></button>
                    </div>
                  </div>
                  <p className="mt-0.5 text-sm leading-relaxed text-gray-700">{n.contenido}</p>
                  {n.tags?.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {n.tags.map(t => <span key={t} className="rounded-md bg-white px-1.5 py-0.5 text-[10px] font-bold text-gray-600">{t}</span>)}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}