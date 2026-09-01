import { Motorized } from '../../types/motorized';
import { DateTime } from 'luxon';
import { useState } from 'react';
import { FaArrowRight, FaEye, FaPen, FaUserAltSlash } from 'react-icons/fa';
import { ImProfile } from 'react-icons/im';
import Link from 'next/link';
import { deleteMotorized } from './helpers/deleteMotorized';
import { unsubscribeMotorized } from './helpers/unsubscribeMotorized';
import { RangerDataDetailModal } from './components/RangerDataDetailModal';
import {
  formatPen,
  formatSupportDateTime,
  formatSupportPeriod,
  getSupportCalculationLabel,
  getSupportCalculationState,
} from '../supportFund/rangerSupport';
import { isRangerSupportEnabled } from './helpers/rangerProfileAccess';

const supportStateClass = {
  AVAILABLE: 'bg-emerald-100 text-emerald-700',
  ZERO: 'bg-slate-100 text-slate-700',
  PENDING: 'bg-amber-100 text-amber-700',
};

export const RowMotorized = ({ values }: { values: Motorized }) => {
  const [showDetail, setShowDetail] = useState(false);
  const supportState = getSupportCalculationState(values.support);
  const supportEligibility = values.support?.eligibility || null;
  const supportAccessEnabled = isRangerSupportEnabled(values.activo, values.status);
  const fullName = [values.profile?.name, values.profile?.lastName]
    .filter(Boolean)
    .join(' ');

  return (
    <>
      <tr>
        <td>{values.profile?.dni || '-'}</td>
        <td>{values.phone || '-'}</td>
        <td>
          <p className='w-[16rem] truncate'>{fullName || 'Sin nombre registrado'}</p>
        </td>
        <td>
          <span className={`rounded-full px-2 py-1 text-xs font-bold ${supportAccessEnabled ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>
            {supportAccessEnabled ? 'Habilitado' : 'No habilitado'}
          </span>
          <p className='mt-1 text-[11px] text-slate-500'>activo: {String(Boolean(values.activo))} / {values.status || '-'}</p>
        </td>
        <td className='font-bold text-slate-900'>
          {formatPen(values.support?.availableAmount)}
        </td>
        <td>
          <span className={`rounded-full px-2 py-1 text-xs font-bold ${supportStateClass[supportState]}`}>
            {getSupportCalculationLabel(supportState)}
          </span>
        </td>
        <td>
          {formatSupportPeriod(
            supportEligibility?.periodStart,
            supportEligibility?.periodEnd
          )}
        </td>
        <td>
          {formatSupportDateTime(
            supportEligibility?.calculatedAt || values.support?.updatedAt
          )}
        </td>
        <td>
          {' '}
          {values.timeUp?.seconds
            ? DateTime.fromSeconds(values.timeUp.seconds).toFormat(
                'dd/MM/yyyy'
              )
            : '-'}{' '}
        </td>
        <td>
          {values.status == 'ELIMINADO' ? (
            <p className='text-xs text-error font-bold'> ELIMINADO </p>
          ) : (
            <div className='flex flex-wrap justify-end gap-2'>
              <button
                className='btn btn-primary btn-sm'
                onClick={() => setShowDetail(true)}
                title='Ver datos del Ranger'
              >
                <FaEye />
              </button>

              <Link href={`motorizados/${values.id}/editar`}>
                <button className='btn btn-success btn-sm'>
                  <FaPen />
                </button>
              </Link>

              <Link
                href={`motorizados/${values.id}/cartilla`}
                as={`motorizados/${values.id}/cartilla`}
              >
                <a>
                  <button className='btn btn-info btn-sm'>
                    <ImProfile />
                  </button>
                </a>
              </Link>

              <button
                className='btn btn-warning btn-sm'
                onClick={() => {
                  unsubscribeMotorized(values.id);
                }}
              >
                <FaArrowRight />
              </button>

              <button
                className='btn btn-error btn-sm'
                onClick={() =>
                  deleteMotorized(
                    values.id,
                    `${values.profile?.name} ${values.profile?.lastName} `
                  )
                }
              >
                <FaUserAltSlash />
              </button>
            </div>
          )}
        </td>
      </tr>

      {showDetail && (
        <RangerDataDetailModal
          ranger={values}
          title='Detalle del Ranger'
          onClose={() => setShowDetail(false)}
        />
      )}
    </>
  );
};
