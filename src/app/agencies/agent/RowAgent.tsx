import { Agent } from '../../../types/agent';
import { FiEdit3 } from 'react-icons/fi';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { businessCall, errorMessage } from '../../business/access/BusinessAccess';

export const RowAgent = ({ values, props }: { values: Agent & { __docId?: string }; props?: { agencyId: string; onEdit: (id: string) => void; onSelect: (id: string, tab: 'location' | 'link') => void } }) => {
  const [pendingActive, setPendingActive] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => setPendingActive(null), [values.estado, values.updatedAt?.seconds, values.updatedAt?.nanoseconds]);
  const active = pendingActive ?? values.estado;
  async function changeStatus(next: boolean) {
    if (!props?.agencyId || saving || values.eliminado) return;
    setPendingActive(next); setSaving(true);
    try {
      await businessCall('updateAgencyRestaurant', { agencyId: props.agencyId, restaurantId: values.__docId || values.id,
        action: 'status', active: next, expectedUpdatedAt: values.updatedAt?.toMillis?.() || null });
      toast.success(next ? 'Restaurante activado' : 'Restaurante desactivado');
    } catch (e) { setPendingActive(null); toast.error(errorMessage(e)); }
    finally { setSaving(false); }
  }
  return (
    <tr>
      <td>
        {values.logo ? <img src={values.logo} alt='' width={56} height={56} className="rounded-xl object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-xl bg-indigo-50 font-bold text-indigo-600">{values.nombre?.slice(0, 2).toUpperCase()}</span>}
      </td>
      <td>{values.nombre} </td>
      <td>{values.direccion} </td>
      <td><div className="flex items-center gap-3"><input type="checkbox" role="switch" aria-label={`Restaurante activo: ${values.nombre}`} aria-busy={saving} checked={!!active} disabled={saving || values.eliminado || !props?.agencyId} onClick={e => e.stopPropagation()} onChange={e => changeStatus(e.target.checked)} className="toggle toggle-primary toggle-sm disabled:opacity-50" /><span className={`rounded-full px-3 py-1 text-xs font-semibold ${values.eliminado ? 'bg-red-50 text-red-700' : active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`} role="status">{saving ? 'Guardando…' : values.eliminado ? 'Eliminado' : active ? 'Activo' : 'Inactivo'}</span></div></td>
      <td><div className='flex flex-wrap gap-2'><button type="button" className="inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100" onClick={() => props?.onEdit(values.__docId || values.id)}><FiEdit3 /> Ver y editar</button><button className='btn btn-primary btn-sm' onClick={() => props?.onSelect(values.__docId || values.id, 'location')}>Ubicación</button>
        <button className='btn btn-secondary btn-sm' onClick={() => props?.onSelect(values.__docId || values.id, 'link')}>{values.comercio_ref ? 'Ver comercio vinculado' : 'Vincular comercio'}</button></div>
        <p className='mt-2 text-xs text-slate-500'>{values.comercio_ref ? 'Comercio vinculado' : 'Sin comercio vinculado'}</p></td>
    </tr>
  );
};
