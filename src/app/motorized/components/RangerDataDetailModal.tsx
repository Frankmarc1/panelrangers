import { DateTime } from 'luxon';
import { useState } from 'react';
import toast from 'react-hot-toast';
import { FaExclamationTriangle, FaTimes } from 'react-icons/fa';

import { Motorized } from '../../../types/motorized';
import {
  UnknownRecord,
  getValueByPath,
  validateSubscriptionData,
} from '../helpers/approveSubscriptionData';
import {
  approveRangerDocumentCorrection,
  observeRangerDocument,
  observePendingRangerDocumentCorrection,
  RangerDocumentKey,
} from '../helpers/observeRangerDocument';
import { RangerSupportCard } from '../../supportFund/RangerSupportCard';

type RangerRecord = Motorized & {
  __docId?: string;
  status?: string;
  email?: string;
  documents?: UnknownRecord;
  registration?: UnknownRecord;
  analysis?: UnknownRecord;
  verygo?: UnknownRecord;
  calificacion?: number;
  movilidad?: Motorized['movilidad'] & {
    tipo?: string;
    modelo?: string;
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

const isRecord = (value: unknown): value is UnknownRecord =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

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

export const RangerDataDetailModal = ({
  ranger,
  title = 'Detalle del Ranger',
  onClose,
}: {
  ranger: RangerRecord;
  title?: string;
  onClose: () => void;
}) => {
  const [observationTarget, setObservationTarget] = useState<{
    key: RangerDocumentKey;
    label: string;
    mode: 'DOCUMENT' | 'PENDING_CORRECTION';
  } | null>(null);
  const [observationReason, setObservationReason] = useState('');
  const [savingObservation, setSavingObservation] = useState(false);
  const [reviewingCorrection, setReviewingCorrection] = useState(false);
  const documents = ranger.documents || {};
  const missingFields = validateSubscriptionData(ranger as unknown as UnknownRecord);
  const profileImage =
    ranger.profile?.img ||
    String(getValueByPath(ranger as unknown as UnknownRecord, 'documents.selfie.imageUrl') || '') ||
    '/Usuario.png';
  const confirmedPlate = ranger.movilidad?.placa || '';
  const plateWarnings = DOCUMENT_SECTIONS.map((section) => ({
    label: section.label,
    plate: getPlateFromDocument(documents[section.key]),
  })).filter(
    (item) =>
      item.plate &&
      confirmedPlate &&
      normalizePlate(item.plate) !== normalizePlate(confirmedPlate)
  );
  const uid = String(ranger.id || ranger.__docId || '').trim();

  const submitObservation = async () => {
    if (!observationTarget || savingObservation) return;

    try {
      setSavingObservation(true);
      if (observationTarget.mode === 'PENDING_CORRECTION') {
        await observePendingRangerDocumentCorrection({
          uid,
          documentKey: observationTarget.key,
          reason: observationReason,
          owner: 'MOTORIZED',
        });
        toast.success('Corrección observada nuevamente.');
      } else {
        await observeRangerDocument({
          uid,
          documentKey: observationTarget.key,
          reason: observationReason,
          owner: 'MOTORIZED',
        });
        toast.success('Documento observado. El Ranger podrá editarlo desde su perfil.');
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
        `Se aprobará la corrección de ${label}.`,
        '',
        'Las URLs pendientes pasarán a ser las oficiales.',
        'La corrección pendiente se eliminará del documento.',
        'No se eliminarán imágenes de Storage.',
        '',
        '¿Deseas continuar?',
      ].join('\n')
    );

    if (!confirmed) return;

    try {
      setReviewingCorrection(true);
      await approveRangerDocumentCorrection({
        uid,
        documentKey,
        owner: 'MOTORIZED',
      });
      toast.success('Corrección aprobada.');
    } catch (error) {
      console.error(error);
      toast.error(
        error instanceof Error ? error.message : 'No se pudo aprobar la corrección.'
      );
    } finally {
      setReviewingCorrection(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
      <div className="max-h-[92vh] w-full max-w-6xl overflow-y-auto rounded-2xl bg-slate-50 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between border-b bg-white px-6 py-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{title}</h3>
            <p className="text-xs text-slate-500">
              UID: {ranger.id || ranger.__docId || '-'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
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
                {ranger.profile?.name || '-'} {ranger.profile?.lastName || ''}
              </p>
              <p className="text-center text-xs text-slate-500">
                Estado: {formatStatus(ranger.status)}
              </p>
            </div>

            <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-3">
              <Detail label="DNI" value={ranger.profile?.dni} />
              <Detail label="Nombres" value={ranger.profile?.name} />
              <Detail label="Apellidos" value={ranger.profile?.lastName} />
              <Detail label="Celular" value={ranger.phone} />
              <Detail label="Email" value={ranger.profile?.email || ranger.email} />
              <Detail
                label="Fecha nacimiento"
                value={ranger.profile?.fecha_nacimiento}
              />
              <Detail label="Ciudad" value={ranger.city?.locality} />
              <Detail label="Direccion" value={ranger.address?.name} />
              <Detail label="Registro" value={formatDate(ranger.timeUp)} />
            </div>
          </div>

          <RangerSupportCard support={ranger.support} />

          <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
            <Detail label="Tipo movilidad" value={ranger.movilidad?.tipo} />
            <Detail label="Marca" value={ranger.movilidad?.marca} />
            <Detail label="Modelo" value={ranger.movilidad?.modelo} />
            <Detail label="Color" value={ranger.movilidad?.color} />
            <Detail label="Placa" value={ranger.movilidad?.placa} />
            <Detail
              label="Expiracion brevete"
              value={ranger.movilidad?.expiracionBrevete}
            />
            <Detail
              label="Expiracion SOAT"
              value={ranger.movilidad?.expiracionSoat}
            />
            <Detail label="Porcentaje" value={ranger.porcentaje} />
            <Detail label="Tipo Ranger" value={ranger.tipo_ranger} />
            <Detail label="Calificacion" value={ranger.calificacion} />
          </div>

          <div className="grid gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:grid-cols-2">
            <div>
              <h4 className="mb-3 font-bold text-slate-900">
                Datos confirmados
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                <Detail label="DNI" value={ranger.profile?.dni} />
                <Detail
                  label="Nombre completo"
                  value={`${ranger.profile?.name || ''} ${
                    ranger.profile?.lastName || ''
                  }`.trim()}
                />
                <Detail label="Placa" value={ranger.movilidad?.placa} />
                <Detail label="Modelo" value={ranger.movilidad?.modelo} />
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

          {(ranger.analysis?.requiresManualReview ||
            ranger.analysis?.overallStatus ||
            plateWarnings.length > 0 ||
            missingFields.length > 0) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <div className="mb-2 flex items-center gap-2 font-bold">
                <FaExclamationTriangle />
                Advertencias de revision
              </div>
              <ul className="list-disc space-y-1 pl-5">
                {ranger.analysis?.requiresManualReview && (
                  <li>El registro tiene marca de revision manual.</li>
                )}
                {ranger.analysis?.overallStatus && (
                  <li>
                    Estado general del analisis:{' '}
                    {formatStatus(ranger.analysis.overallStatus)}
                  </li>
                )}
                {plateWarnings.map((warning) => (
                  <li key={`${warning.label}-${warning.plate}`}>
                    Placa diferente en {warning.label}: {warning.plate}
                  </li>
                ))}
                {missingFields.length > 0 && (
                  <li>Datos no encontrados: {missingFields.join(', ')}.</li>
                )}
              </ul>
            </div>
          )}

          <div className="grid gap-4 md:grid-cols-2">
            {DOCUMENT_SECTIONS.map((section) => (
              <DocumentPreview
                key={section.key}
                section={section}
                documentData={documents[section.key]}
                onObserve={(documentKey, label) => {
                  setObservationTarget({ key: documentKey, label, mode: 'DOCUMENT' });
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
        </div>
      </div>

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
                    ? 'No se cambiará el documento vigente. El Ranger podrá corregirlo otra vez desde su perfil.'
                    : 'El Ranger podrá volver a subirlo desde su perfil.'}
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
              placeholder="Indica qué debe corregir o volver a subir el Ranger."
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
                {savingObservation ? 'Guardando...' : 'Guardar observación'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
