import { useMemo, useState } from 'react';
import { DateTime } from 'luxon';
import {
  FaArrowAltCircleLeft,
  FaExclamationTriangle,
  FaEye,
  FaTimes,
} from 'react-icons/fa';
import toast from 'react-hot-toast';

import { auth_client } from '../../firebase/client';
import { Agency } from '../../types/agency';
import { Motorized } from '../../types/motorized';
import { Phase } from '../../types/phase';
import {
  UnknownRecord,
  getValueByPath,
  validateSubscriptionData,
} from './helpers/approveSubscriptionData';
import {
  approveRangerDocumentCorrection,
  observeRangerDocument,
  observePendingRangerDocumentCorrection,
  RangerDocumentKey,
} from './helpers/observeRangerDocument';
import { subscribeMotorized } from './helpers/subscribeMotorized';

interface RowSubsExtraProps {
  agencies?: Agency[];
  phases?: Phase[];
}

type RangerSubscription = Motorized & {
  __docId?: string;
  status?: string;
  phoneSearch?: string;
  email?: string;
  documents?: UnknownRecord;
  registration?: UnknownRecord;
  analysis?: UnknownRecord;
  verygo?: UnknownRecord;
  movilidad?: Motorized['movilidad'] & {
    tipo?: string;
    modelo?: string;
    reference_tipo?: unknown;
  };
  profile?: Motorized['profile'] & {
    email?: string;
    phone?: string;
    fecha_nacimiento?: string;
  };
};

const DOCUMENT_SECTIONS = [
  {
    key: 'dni',
    label: 'DNI',
    images: [
      { field: 'frontUrl', label: 'Frontal' },
      { field: 'backUrl', label: 'Posterior' },
    ],
  },
  {
    key: 'tarjetaPropiedad',
    label: 'Tarjeta de propiedad',
    images: [{ field: 'imageUrl', label: 'Imagen' }],
  },
  {
    key: 'brevete',
    label: 'Brevete',
    images: [
      { field: 'frontUrl', label: 'Frontal' },
      { field: 'backUrl', label: 'Posterior' },
    ],
  },
  {
    key: 'soat',
    label: 'SOAT',
    images: [{ field: 'imageUrl', label: 'Imagen' }],
  },
  {
    key: 'selfie',
    label: 'Selfie',
    images: [{ field: 'imageUrl', label: 'Imagen' }],
  },
] as const;

const REQUIRED_PENDING_FIELDS: Record<RangerDocumentKey, string[]> = {
  dni: ['frontUrl', 'backUrl'],
  tarjetaPropiedad: ['imageUrl'],
  brevete: ['frontUrl', 'backUrl'],
  soat: ['imageUrl'],
  selfie: ['imageUrl'],
};

const tableText = 'text-sm text-slate-700';

const isRecord = (value: unknown): value is UnknownRecord =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const getSubscriptionUid = (values: RangerSubscription): string =>
  String(values.id || values.__docId || '').trim();

const formatDate = (value: any): string => {
  if (!value) return '-';
  if (value.seconds) return DateTime.fromSeconds(value.seconds).toFormat('dd/MM/yyyy');
  if (typeof value.toDate === 'function') {
    return DateTime.fromJSDate(value.toDate()).toFormat('dd/MM/yyyy');
  }

  return String(value);
};

const formatStatus = (value: unknown): string => {
  if (!value) return '-';

  return String(value).replace(/_/g, ' ');
};

const getNestedCandidate = (
  source: unknown,
  candidates: string[]
): unknown => {
  if (!isRecord(source)) return undefined;

  for (const path of candidates) {
    const value = getValueByPath(source, path);

    if (value !== undefined && value !== null && String(value).trim() !== '') {
      return value;
    }
  }

  return undefined;
};

const normalizePlate = (value: unknown): string =>
  String(value || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');

const getDocumentAnalysisStatus = (documentData: unknown): string => {
  const value = getNestedCandidate(documentData, [
    'analysis.status',
    'analysis.overallStatus',
    'analysis.result',
    'analysis.validationStatus',
    'overallStatus',
    'analysisStatus',
    'status',
  ]);

  return value ? String(value) : '-';
};

const getInterpretedData = (documentData: unknown): unknown => {
  return getNestedCandidate(documentData, [
    'confirmedData',
    'validatedData',
    'extractedData',
    'ocrData',
    'ocr.data',
    'ocr',
    'analysis.extractedData',
    'analysis.data',
    'analysis',
    'text',
    'ocrText',
  ]);
};

const getPlateFromDocument = (documentData: unknown): string => {
  const value = getNestedCandidate(documentData, [
    'placa',
    'plate',
    'licensePlate',
    'vehiclePlate',
    'data.placa',
    'data.plate',
    'ocr.placa',
    'ocr.plate',
    'extractedData.placa',
    'extractedData.plate',
    'analysis.placa',
    'analysis.plate',
    'analysis.extractedData.placa',
    'analysis.extractedData.plate',
  ]);

  return value ? String(value) : '';
};

const getMissingPendingFields = (
  documentKey: RangerDocumentKey,
  pendingCorrection: UnknownRecord
): string[] =>
  REQUIRED_PENDING_FIELDS[documentKey].filter(
    (field) => !pendingCorrection[field]
  );

const SafeJson = ({ value }: { value: unknown }) => {
  if (!value) return <span>-</span>;

  if (typeof value === 'string' || typeof value === 'number') {
    return <span>{String(value)}</span>;
  }

  return (
    <pre className="mt-2 max-h-40 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
};

const Detail = ({ label, value }: { label: string; value: unknown }) => (
  <div>
    <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
      {label}
    </p>
    <p className="mt-1 break-words text-sm font-semibold text-slate-900">
      {value ? String(value) : '-'}
    </p>
  </div>
);

const DocumentPreview = ({
  section,
  documentData,
  onObserve,
  onApproveCorrection,
  onObservePendingCorrection,
  isReviewingCorrection,
}: {
  section: typeof DOCUMENT_SECTIONS[number];
  documentData: unknown;
  onObserve: (documentKey: RangerDocumentKey, label: string) => void;
  onApproveCorrection: (documentKey: RangerDocumentKey, label: string) => void;
  onObservePendingCorrection: (
    documentKey: RangerDocumentKey,
    label: string
  ) => void;
  isReviewingCorrection: boolean;
}) => {
  const data = isRecord(documentData) ? documentData : {};
  const pendingCorrection = isRecord(data.pendingCorrection)
    ? data.pendingCorrection
    : null;
  const hasPendingCorrection =
    pendingCorrection?.status === 'PENDING_REVIEW';
  const missingPendingFields = hasPendingCorrection
    ? getMissingPendingFields(section.key, pendingCorrection)
    : [];
  const interpretedData = getInterpretedData(data);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-bold text-slate-900">{section.label}</h4>
          <p className="text-xs text-slate-500">
            Estado: {formatStatus(data.status)}
          </p>
          <p className="text-xs text-slate-500">
            Analisis: {formatStatus(getDocumentAnalysisStatus(data))}
          </p>
        </div>
        {hasPendingCorrection ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-success btn-xs text-white"
              disabled={missingPendingFields.length > 0 || isReviewingCorrection}
              onClick={() => onApproveCorrection(section.key, section.label)}
            >
              {isReviewingCorrection ? 'Aprobando...' : 'Aprobar correccion'}
            </button>
            <button
              type="button"
              className="btn btn-warning btn-xs"
              disabled={isReviewingCorrection}
              onClick={() =>
                onObservePendingCorrection(section.key, section.label)
              }
            >
              Observar nuevamente
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-warning btn-xs"
            onClick={() => onObserve(section.key, section.label)}
          >
            Observar
          </button>
        )}
      </div>

      <div className={hasPendingCorrection ? 'grid gap-4 lg:grid-cols-2' : ''}>
        <div className="rounded-lg border border-slate-100 p-3">
          <p className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-500">
            Documento vigente
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {section.images.map((image) => {
              const imageUrl = String(data[image.field] || '');

              return (
                <div key={image.field}>
                  <p className="mb-1 text-xs font-semibold text-slate-500">
                    {image.label}
                  </p>
                  {imageUrl ? (
                    <a href={imageUrl} target="_blank" rel="noreferrer">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={imageUrl}
                        alt={`${section.label} ${image.label} vigente`}
                        className="h-36 w-full rounded-lg border object-contain"
                      />
                    </a>
                  ) : (
                    <div className="flex h-36 items-center justify-center rounded-lg border border-dashed text-xs text-slate-400">
                      Sin imagen vigente
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {hasPendingCorrection && pendingCorrection && (
          <div className="rounded-lg border border-blue-200 bg-blue-50 p-3">
            <div className="mb-2 flex flex-wrap justify-between gap-2">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-blue-700">
                  Correccion pendiente
                </p>
                <p className="text-xs text-blue-700">
                  Enviada: {formatDate(pendingCorrection.uploadedAt)}
                </p>
                <p className="text-xs text-blue-700">
                  Contexto: {formatStatus(pendingCorrection.editContext)}
                </p>
              </div>
              {missingPendingFields.length > 0 && (
                <p className="rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-800">
                  Falta: {missingPendingFields.join(', ')}
                </p>
              )}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {section.images.map((image) => {
                const imageUrl = String(pendingCorrection[image.field] || '');

                return (
                  <div key={image.field}>
                    <p className="mb-1 text-xs font-semibold text-blue-700">
                      {image.label}
                    </p>
                    {imageUrl ? (
                      <a href={imageUrl} target="_blank" rel="noreferrer">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={imageUrl}
                          alt={`${section.label} ${image.label} pendiente`}
                          className="h-36 w-full rounded-lg border border-blue-200 bg-white object-contain"
                        />
                      </a>
                    ) : (
                      <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-blue-200 bg-white text-xs text-blue-400">
                        Sin imagen pendiente
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <div className="mt-3">
        <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Datos interpretados
        </p>
        <SafeJson value={interpretedData} />
      </div>

      {(data.adminObservation || data.observationReason || data.rejectionReason) && (
        <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <p className="font-bold">Observación</p>
          <p>{String(data.adminObservation || data.observationReason || data.rejectionReason)}</p>
        </div>
      )}
    </div>
  );
};

export const RowSubs = ({
  values,
  props,
}: {
  values: RangerSubscription;
  props?: RowSubsExtraProps;
}) => {
  const [loading, setLoading] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [agencyId, setAgencyId] = useState('');
  const [phaseId, setPhaseId] = useState('');
  const [observationTarget, setObservationTarget] = useState<{
    key: RangerDocumentKey;
    label: string;
    mode: 'DOCUMENT' | 'PENDING_CORRECTION';
  } | null>(null);
  const [observationReason, setObservationReason] = useState('');
  const [savingObservation, setSavingObservation] = useState(false);
  const [reviewingCorrection, setReviewingCorrection] = useState(false);
  const [percentage, setPercentage] = useState(
    String(Number(values.porcentaje || 30) > 0 ? values.porcentaje : 30)
  );
  const [rangerType, setRangerType] = useState(
    values.tipo_ranger?.trim() || 'comision'
  );

  const agencies = props?.agencies || [];
  const phases = props?.phases || [];
  const uid = getSubscriptionUid(values);
  const documents = values.documents || {};
  const missingFields = useMemo(
    () => validateSubscriptionData(values as unknown as UnknownRecord),
    [values]
  );
  const profileImage =
    values.profile?.img ||
    String(getValueByPath(values as unknown as UnknownRecord, 'documents.selfie.imageUrl') || '') ||
    '/Usuario.png';
  const confirmedPlate = values.movilidad?.placa || '';
  const plateWarnings = DOCUMENT_SECTIONS.map((section) => ({
    label: section.label,
    plate: getPlateFromDocument(documents[section.key]),
  })).filter(
    (item) =>
      item.plate &&
      confirmedPlate &&
      normalizePlate(item.plate) !== normalizePlate(confirmedPlate)
  );
  const hasPendingCorrections = DOCUMENT_SECTIONS.some((section) => {
    const documentData = documents[section.key];

    return (
      isRecord(documentData) &&
      isRecord(documentData.pendingCorrection) &&
      documentData.pendingCorrection.status === 'PENDING_REVIEW'
    );
  });
  const canApprove =
    Boolean(uid) &&
    values.status === 'PENDING_REVIEW' &&
    missingFields.length === 0 &&
    !hasPendingCorrections &&
    Boolean(agencyId) &&
    Boolean(phaseId) &&
    !loading &&
    !reviewingCorrection;

  const handleApprove = async () => {
    if (!canApprove) {
      toast.error('Revisa los datos obligatorios y la asignación antes de aprobar.');
      return;
    }

    const confirmed = window.confirm(
      [
        `Se aprobará la solicitud ${uid}.`,
        '',
        `Se creará users_motorizados/${uid}.`,
        'Se actualizará la cuenta del Ranger.',
        'Se eliminará la solicitud de suscripciones.',
        '',
        '¿Deseas continuar?',
      ].join('\n')
    );

    if (!confirmed) return;

    try {
      setLoading(true);

      const migrated = await subscribeMotorized(uid, {
        agencyId,
        phaseId,
        percentage: Number(percentage || 30),
        rangerType,
      });

      if (!migrated) return;

      toast.success('Ranger aprobado con éxito.');
      setShowDetail(false);
    } catch (error) {
      console.error(error);
      toast.error('No se pudo aprobar la solicitud.');
    } finally {
      setLoading(false);
    }
  };

  const submitObservation = async () => {
    if (!observationTarget || savingObservation) return;

    try {
      setSavingObservation(true);
      if (observationTarget.mode === 'PENDING_CORRECTION') {
        await observePendingRangerDocumentCorrection({
          uid,
          documentKey: observationTarget.key,
          reason: observationReason,
          owner: 'SUBSCRIPTION',
        });
        toast.success('Correccion observada nuevamente.');
      } else {
        await observeRangerDocument({
          uid,
          documentKey: observationTarget.key,
          reason: observationReason,
          owner: 'SUBSCRIPTION',
        });
        toast.success('Documento observado. El Ranger podra corregirlo desde el registro.');
      }
      setObservationTarget(null);
      setObservationReason('');
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : 'No se pudo observar el documento.'
      );
    } finally {
      setSavingObservation(false);
    }
  };

  const approveCorrection = async (
    documentKey: RangerDocumentKey,
    label: string
  ) => {
    if (reviewingCorrection) return;

    const confirmed = window.confirm(
      [
        `Se aprobara la correccion de ${label}.`,
        '',
        'Las URLs pendientes pasaran a ser las oficiales.',
        'La correccion pendiente se eliminara del documento.',
        'No se eliminaran imagenes de Storage.',
        '',
        'Deseas continuar?',
      ].join('\n')
    );

    if (!confirmed) return;

    try {
      setReviewingCorrection(true);
      await approveRangerDocumentCorrection({
        uid,
        documentKey,
        owner: 'SUBSCRIPTION',
      });
      toast.success('Correccion aprobada.');
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : 'No se pudo aprobar la correccion.'
      );
    } finally {
      setReviewingCorrection(false);
    }
  };

  return (
    <>
      <tr>
        <td>{values.profile?.dni}</td>

        <td>{values.phone}</td>

        <td>
          {values.profile?.name} {values.profile?.lastName}
        </td>

        <td>{values.activo ? 'Completados' : 'Sin completar'}</td>

        <td>{formatDate(values.timeUp)}</td>

        <td>
          <button
            className="btn btn-success btn-sm"
            onClick={() => setShowDetail(true)}
            title="Ver solicitud"
          >
            <FaEye />
          </button>
        </td>
      </tr>

      {showDetail && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-slate-50 shadow-2xl">
            <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Revision de solicitud Ranger
                </h3>
                <p className="text-xs text-slate-500">UID: {uid || '-'}</p>
              </div>
              <button
                type="button"
                onClick={() => !loading && setShowDetail(false)}
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                aria-label="Cerrar"
              >
                <FaTimes />
              </button>
            </div>

            <div className="space-y-6 p-6">
              <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={profileImage}
                    alt="Foto de perfil"
                    className="h-52 w-full rounded-xl border object-cover"
                  />
                  <p className="mt-3 text-center text-sm font-bold text-slate-900">
                    {values.profile?.name || '-'} {values.profile?.lastName || ''}
                  </p>
                  <p className="text-center text-xs text-slate-500">
                    Estado: {formatStatus(values.status)}
                  </p>
                </div>

                <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
                  <Detail label="DNI" value={values.profile?.dni} />
                  <Detail label="Nombres" value={values.profile?.name} />
                  <Detail label="Apellidos" value={values.profile?.lastName} />
                  <Detail label="Celular" value={values.phone} />
                  <Detail label="Email" value={values.profile?.email || values.email} />
                  <Detail
                    label="Fecha nacimiento"
                    value={values.profile?.fecha_nacimiento}
                  />
                  <Detail label="Ciudad" value={values.city?.locality} />
                  <Detail label="Direccion" value={values.address?.name} />
                  <Detail label="Registro" value={formatDate(values.timeUp)} />
                </div>
              </div>

              <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
                <Detail label="Tipo movilidad" value={values.movilidad?.tipo} />
                <Detail label="Marca" value={values.movilidad?.marca} />
                <Detail label="Modelo" value={values.movilidad?.modelo} />
                <Detail label="Color" value={values.movilidad?.color} />
                <Detail label="Placa" value={values.movilidad?.placa} />
                <Detail
                  label="Expiracion brevete"
                  value={values.movilidad?.expiracionBrevete}
                />
                <Detail
                  label="Expiracion SOAT"
                  value={values.movilidad?.expiracionSoat}
                />
              </div>

              <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-2">
                <div>
                  <h4 className="mb-3 font-bold text-slate-900">
                    Datos confirmados
                  </h4>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Detail label="DNI" value={values.profile?.dni} />
                    <Detail
                      label="Nombre completo"
                      value={`${values.profile?.name || ''} ${
                        values.profile?.lastName || ''
                      }`.trim()}
                    />
                    <Detail label="Placa" value={values.movilidad?.placa} />
                    <Detail label="Modelo" value={values.movilidad?.modelo} />
                  </div>
                </div>

                <div>
                  <h4 className="mb-3 font-bold text-slate-900">
                    Datos interpretados
                  </h4>
                  <div className="overflow-hidden rounded-lg border">
                    <table className="w-full">
                      <tbody>
                        <tr>
                          <td className="border-b bg-slate-50 px-3 py-2 text-xs font-bold">
                            DNI
                          </td>
                          <td className="border-b px-3 py-2 text-xs">
                            {String(
                              getNestedCandidate(documents.dni, [
                                'dni',
                                'documentNumber',
                                'number',
                                'ocr.dni',
                                'extractedData.dni',
                                'analysis.extractedData.dni',
                              ]) || '-'
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td className="border-b bg-slate-50 px-3 py-2 text-xs font-bold">
                            Placa tarjeta
                          </td>
                          <td className="border-b px-3 py-2 text-xs">
                            {getPlateFromDocument(documents.tarjetaPropiedad) || '-'}
                          </td>
                        </tr>
                        <tr>
                          <td className="bg-slate-50 px-3 py-2 text-xs font-bold">
                            Placa SOAT
                          </td>
                          <td className="px-3 py-2 text-xs">
                            {getPlateFromDocument(documents.soat) || '-'}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {(values.analysis?.requiresManualReview ||
                values.analysis?.overallStatus ||
                plateWarnings.length > 0 ||
                missingFields.length > 0) && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                  <div className="mb-2 flex items-center gap-2 font-bold">
                    <FaExclamationTriangle />
                    Advertencias de revision
                  </div>
                  <ul className="list-disc space-y-1 pl-5">
                    {values.analysis?.requiresManualReview && (
                      <li>La solicitud requiere revision manual.</li>
                    )}
                    {values.analysis?.overallStatus && (
                      <li>
                        Estado general del analisis:{' '}
                        {formatStatus(values.analysis.overallStatus)}
                      </li>
                    )}
                    {plateWarnings.map((warning) => (
                      <li key={`${warning.label}-${warning.plate}`}>
                        Placa diferente en {warning.label}: {warning.plate}
                      </li>
                    ))}
                    {missingFields.length > 0 && (
                      <li>Faltan datos obligatorios: {missingFields.join(', ')}.</li>
                    )}
                  </ul>
                </div>
              )}

              {hasPendingCorrections && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
                  Hay correcciones pendientes. Revisa cada correccion y elige
                  Aprobar correccion u Observar nuevamente antes de aprobar el
                  Ranger definitivo.
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                {DOCUMENT_SECTIONS.map((section) => (
                  <DocumentPreview
                    key={section.key}
                    section={section}
                    documentData={documents[section.key]}
                    onObserve={(documentKey, label) => {
                      setObservationTarget({
                        key: documentKey,
                        label,
                        mode: 'DOCUMENT',
                      });
                      setObservationReason('');
                    }}
                    onApproveCorrection={approveCorrection}
                    onObservePendingCorrection={(documentKey, label) => {
                      setObservationTarget({
                        key: documentKey,
                        label,
                        mode: 'PENDING_CORRECTION',
                      });
                      setObservationReason('');
                    }}
                    isReviewingCorrection={reviewingCorrection}
                  />
                ))}
              </div>

              <div className="rounded-xl border border-blue-100 bg-white p-4 shadow-sm">
                <h4 className="mb-4 font-bold text-slate-900">
                  Asignacion al aprobar
                </h4>
                <div className="grid gap-4 md:grid-cols-5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Agencia
                    </span>
                    <select
                      value={agencyId}
                      onChange={(event) => setAgencyId(event.target.value)}
                      className="select select-bordered w-full"
                    >
                      <option value="">Seleccionar</option>
                      {agencies.map((agency) => (
                        <option key={agency.id} value={agency.id}>
                          {agency.nombre}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Fase
                    </span>
                    <select
                      value={phaseId}
                      onChange={(event) => setPhaseId(event.target.value)}
                      className="select select-bordered w-full"
                    >
                      <option value="">Seleccionar</option>
                      {phases.map((phase) => (
                        <option key={phase.id} value={phase.id}>
                          {phase.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Porcentaje
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={percentage}
                      onChange={(event) => setPercentage(event.target.value)}
                      className="input input-bordered w-full"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-bold uppercase text-slate-500">
                      Tipo de Ranger
                    </span>
                    <select
                      value={rangerType}
                      onChange={(event) => setRangerType(event.target.value)}
                      className="select select-bordered w-full"
                    >
                      <option value="comision">Comision</option>
                      <option value="parttime">Part time</option>
                    </select>
                  </label>

                  <Detail
                    label="Master"
                    value={
                      auth_client.currentUser?.uid
                        ? `rangers_masters/${auth_client.currentUser.uid}`
                        : '-'
                    }
                  />
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-700">
                <p className="font-bold text-slate-900">Al confirmar:</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">
                  <li>Se creara users_motorizados/{uid}.</li>
                  <li>Se actualizara la cuenta del Ranger.</li>
                  <li>Se eliminara la solicitud de suscripciones.</li>
                </ul>
              </div>

              <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
                <button
                  type="button"
                  className="btn btn-ghost"
                  disabled={loading}
                  onClick={() => setShowDetail(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn btn-success text-white"
                  disabled={!canApprove}
                  onClick={handleApprove}
                >
                  {loading ? (
                    'Aprobando...'
                  ) : (
                    <>
                      <FaArrowAltCircleLeft className="mr-2" />
                      Aprobar Ranger
                    </>
                  )}
                </button>
              </div>

              {!canApprove && (
                <p className={`${tableText} text-right text-amber-700`}>
                  {hasPendingCorrections
                    ? 'Para aprobar el Ranger, primero aprueba u observa nuevamente las correcciones pendientes.'
                    : 'Para aprobar, la solicitud debe estar en PENDING_REVIEW, tener datos completos y contar con agencia y fase.'}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {observationTarget && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h4 className="text-lg font-bold text-slate-900">
                  Observar {observationTarget.label}
                </h4>
                <p className="text-xs text-slate-500">
                  {observationTarget.mode === 'PENDING_CORRECTION'
                    ? 'No se cambiara el documento vigente. El Ranger podra corregirlo otra vez desde el registro.'
                    : 'El Ranger podra volver a subirlo desde el registro.'}
                </p>
              </div>
              <button
                type="button"
                className="rounded-full p-2 text-slate-500 hover:bg-slate-100"
                onClick={() => !savingObservation && setObservationTarget(null)}
                aria-label="Cerrar observación"
              >
                <FaTimes />
              </button>
            </div>

            <textarea
              value={observationReason}
              onChange={(event) => setObservationReason(event.target.value)}
              className="textarea textarea-bordered min-h-[140px] w-full"
              placeholder="Indica que debe corregir o volver a subir el Ranger."
            />

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="btn btn-ghost"
                disabled={savingObservation}
                onClick={() => setObservationTarget(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn btn-warning"
                disabled={savingObservation || observationReason.trim().length === 0}
                onClick={submitObservation}
              >
                {savingObservation ? 'Guardando...' : 'Guardar observacion'}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
