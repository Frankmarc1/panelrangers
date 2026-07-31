import type { RangerSupport } from '../../types/motorized';
import {
  formatPen,
  formatSupportDateTime,
  formatSupportPercentage,
  formatSupportPeriod,
  getSupportCalculationLabel,
  getSupportCalculationState,
} from './rangerSupport';

const stateClass = {
  AVAILABLE: 'bg-emerald-100 text-emerald-700',
  ZERO: 'bg-slate-100 text-slate-700',
  PENDING: 'bg-amber-100 text-amber-700',
};

const SupportDetail = ({
  label,
  value,
}: {
  label: string;
  value: string;
}) => (
  <div>
    <p className='text-xs font-semibold uppercase tracking-wide text-slate-500'>
      {label}
    </p>
    <p className='mt-1 text-sm font-semibold text-slate-900'>{value}</p>
  </div>
);

export const RangerSupportCard = ({
  support,
}: {
  support?: RangerSupport | null;
}) => {
  const eligibility = support?.eligibility || null;
  const state = getSupportCalculationState(support);

  return (
    <section className='rounded-xl border border-blue-100 bg-white p-5 shadow-sm'>
      <div className='flex flex-wrap items-start justify-between gap-3'>
        <div>
          <p className='text-sm font-semibold text-slate-500'>
            Fondo de Apoyo disponible
          </p>
          <p className='mt-2 text-3xl font-extrabold text-slate-950'>
            {formatPen(support?.availableAmount)}
          </p>
        </div>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold ${stateClass[state]}`}
        >
          {getSupportCalculationLabel(state)}
        </span>
      </div>

      <div className='mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'>
        <SupportDetail
          label='Periodo evaluado'
          value={formatSupportPeriod(
            eligibility?.periodStart,
            eligibility?.periodEnd
          )}
        />
        <SupportDetail
          label='Total de deliveries'
          value={formatPen(eligibility?.totalDeliveries)}
        />
        <SupportDetail
          label='Valor de reportes'
          value={formatPen(eligibility?.totalReportValue)}
        />
        <SupportDetail
          label='Base evaluada'
          value={formatPen(eligibility?.baseAmount)}
        />
        <SupportDetail
          label='Porcentaje aplicado'
          value={formatSupportPercentage(eligibility?.percentage)}
        />
        <SupportDetail
          label='Ultima actualizacion'
          value={formatSupportDateTime(eligibility?.calculatedAt)}
        />
        <SupportDetail
          label='Actualizado por'
          value={eligibility?.calculatedByName || '-'}
        />
      </div>
    </section>
  );
};
