import { useState } from 'react';
import toast from 'react-hot-toast';

import { Motorized } from '../../../types/motorized';
import {
  isRangerSupportEnabled,
  RangerAccessStatus,
  updateRangerProfileAccess,
} from '../helpers/rangerProfileAccess';

interface Props {
  rangerId: string;
  ranger: Motorized;
  agencyName: string;
}

export const RangerProfileAccessCard = ({ rangerId, ranger, agencyName }: Props) => {
  const initialStatus = (ranger.status || 'INACTIVO') as RangerAccessStatus;
  const [status, setStatus] = useState<RangerAccessStatus>(initialStatus);
  const [activo, setActivo] = useState(Boolean(ranger.activo));
  const [selectedStatus, setSelectedStatus] = useState<RangerAccessStatus>(
    initialStatus === 'ENABLED' ? 'DISABLED' : initialStatus
  );
  const [saving, setSaving] = useState(false);
  const enabled = isRangerSupportEnabled(activo, status);
  const fullName = [ranger.profile?.name, ranger.profile?.lastName]
    .filter(Boolean)
    .join(' ');

  const saveStatus = async (nextStatus: RangerAccessStatus) => {
    const action = nextStatus === 'ENABLED' ? 'habilitar' : `cambiar a ${nextStatus}`;
    if (!window.confirm(`¿Confirmas que deseas ${action} el perfil Ranger?`)) return;

    try {
      setSaving(true);
      await updateRangerProfileAccess(rangerId, nextStatus);
      setStatus(nextStatus);
      setActivo(nextStatus === 'ENABLED');
      toast.success(
        nextStatus === 'ENABLED'
          ? 'Ranger habilitado para Fondo de Apoyo.'
          : 'Acceso del Ranger actualizado.'
      );
    } catch (error) {
      console.error(error);
      toast.error('No se pudo actualizar el acceso del Ranger.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className='card bg-base-100 shadow-xl mb-5'>
      <div className='card-body'>
        <div className='flex flex-wrap items-start justify-between gap-3'>
          <div>
            <h2 className='card-title'>Acceso del perfil Ranger</h2>
            <p className='text-sm text-slate-500'>Controla el acceso previo al Fondo de Apoyo.</p>
          </div>
          <span className={`rounded-full px-3 py-2 text-sm font-bold ${enabled ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
            {enabled ? 'Habilitado para Fondo de Apoyo' : 'No habilitado'}
          </span>
        </div>

        <div className='grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4 mt-3 text-sm'>
          <div><span className='font-bold'>Nombre:</span> {fullName || '-'}</div>
          <div><span className='font-bold'>DNI:</span> {ranger.profile?.dni || '-'}</div>
          <div><span className='font-bold'>Celular:</span> {ranger.phone || '-'}</div>
          <div><span className='font-bold'>Agencia:</span> {agencyName || '-'}</div>
          <div><span className='font-bold'>activo:</span> {String(activo)}</div>
          <div><span className='font-bold'>status:</span> {status || '-'}</div>
          <div className='md:col-span-2'><span className='font-bold'>referenceProfile:</span> users_motorizados/{rangerId}</div>
        </div>

        <div className='alert alert-warning mt-3 text-sm'>
          Si el Ranger no está activo o tiene estado bloqueado, no podrá solicitar Fondo de Apoyo.
        </div>

        <div className='flex flex-wrap items-end gap-3 mt-2'>
          <button
            type='button'
            className='btn btn-success btn-sm'
            disabled={saving || enabled}
            onClick={() => saveStatus('ENABLED')}
          >
            {saving ? 'Guardando...' : 'Habilitar perfil'}
          </button>
          <label className='form-control'>
            <span className='label-text mb-1'>Estado al deshabilitar</span>
            <select
              className='select select-bordered select-sm'
              value={selectedStatus}
              disabled={saving}
              onChange={(event) => setSelectedStatus(event.target.value as RangerAccessStatus)}
            >
              <option value='DISABLED'>DISABLED</option>
              <option value='INACTIVO'>INACTIVO</option>
              <option value='BLOQUEADO'>BLOQUEADO</option>
            </select>
          </label>
          <button
            type='button'
            className='btn btn-error btn-sm'
            disabled={saving}
            onClick={() => saveStatus(selectedStatus)}
          >
            Deshabilitar / bloquear
          </button>
        </div>

        <p className='text-xs text-slate-500 mt-2'>
          Este control solo actualiza activo, status, timeUpdate y updated_at. No modifica support.availableAmount ni support.eligibility.
        </p>
      </div>
    </div>
  );
};
