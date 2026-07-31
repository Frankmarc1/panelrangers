import {
  collection,
  doc,
  DocumentData,
  getDocs,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useMemo, useState } from 'react';
import { FaGift, FaTrophy, FaUsers } from 'react-icons/fa';

import { db_client } from '../../../firebase/client';
import { TemporadaRanking } from '../../../types/temporadas';

type FirestoreDocRow = {
  id?: string;
  data: () => DocumentData;
};

type WrappedDataRow = {
  id?: string;
  data: TemporadaRanking;
};

type PlainRow = TemporadaRanking & {
  id?: string;
};

type RowSource = FirestoreDocRow | WrappedDataRow | PlainRow;

type Props = {
  data?: RowSource;
  row?: RowSource;
  item?: RowSource;
  doc?: RowSource;
  id?: string;
  [key: string]: unknown;
};

function isFirestoreDocRow(value: unknown): value is FirestoreDocRow {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    typeof (value as { data?: unknown }).data === 'function'
  );
}

function isWrappedDataRow(value: unknown): value is WrappedDataRow {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    typeof (value as { data?: unknown }).data === 'object' &&
    (value as { data?: unknown }).data !== null
  );
}

function cleanText(value: unknown, fallback = '-') {
  if (typeof value !== 'string') return fallback;

  const text = value.trim();

  return text.length > 0 ? text : fallback;
}

function formatDate(value: unknown) {
  try {
    if (!value) return '-';

    const date =
      typeof value === 'object' &&
      value !== null &&
      'toDate' in value &&
      typeof (value as { toDate: () => Date }).toDate === 'function'
        ? (value as { toDate: () => Date }).toDate()
        : new Date(value as string | number | Date);

    return date.toLocaleDateString('es-PE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return '-';
  }
}

function normalizeProps(props: Props): TemporadaRanking & { id?: string } {
  const candidate = props.data ?? props.row ?? props.item ?? props.doc ?? props;

  /**
   * Caso 1:
   * FirebaseDataTable manda un DocumentSnapshot real:
   * { id, data: () => ({ ...campos }) }
   */
  if (isFirestoreDocRow(candidate)) {
    const docData = candidate.data() as TemporadaRanking;

    return {
      ...docData,
      id: candidate.id ?? props.id ?? docData.id,
    };
  }

  /**
   * Caso 2:
   * FirebaseDataTable manda un wrapper:
   * { id, data: { ...campos } }
   *
   * Este es el caso que te está pasando ahora.
   */
  if (isWrappedDataRow(candidate)) {
    return {
      ...candidate.data,
      id: candidate.id ?? props.id ?? candidate.data.id,
    };
  }

  /**
   * Caso 3:
   * FirebaseDataTable manda el objeto plano:
   * { id, banner, nombre, detalle, ... }
   */
  const plainData = candidate as PlainRow;

  return {
    ...plainData,
    id: plainData.id ?? props.id,
  };
}

export const RowTemporada = (props: Props) => {
  const router = useRouter();

  const rawIdAgency = router.query.idAgency;
  const idAgency = Array.isArray(rawIdAgency) ? rawIdAgency[0] : rawIdAgency;

  const temporada = useMemo(() => normalizeProps(props), [props]);
  const idTemporada = temporada.id ?? props.id;

  const [loading, setLoading] = useState(false);

  const handleToggleEstado = async () => {
    if (!idAgency || !idTemporada || loading) return;

    const newEstado = !Boolean(temporada.estado);

    try {
      setLoading(true);

      const temporadasRef = collection(
        db_client,
        `empresas_agencia/${idAgency}/temporadas_ranking`
      );

      const temporadaRef = doc(
        db_client,
        `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}`
      );

      if (newEstado) {
        const snap = await getDocs(temporadasRef);
        const batch = writeBatch(db_client);

        snap.docs.forEach((documentSnap) => {
          if (documentSnap.id !== idTemporada) {
            batch.update(documentSnap.ref, { estado: false });
          }
        });

        batch.update(temporadaRef, { estado: true });

        await batch.commit();
      } else {
        await updateDoc(temporadaRef, { estado: false });
      }
    } catch (error) {
      console.error(error);
      alert('No se pudo actualizar el estado de la temporada.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <tr className='border-b bg-white text-sm hover:bg-gray-50'>
      <td className='px-3 py-2'>
        {cleanText(temporada.banner, '') ? (
          <img
            src={temporada.banner}
            alt={cleanText(temporada.nombre, 'Banner')}
            className='h-14 w-24 rounded-md object-cover border'
          />
        ) : (
          <span className='text-gray-400'>Sin banner</span>
        )}
      </td>

      <td className='px-3 py-2'>
        <p className='font-semibold text-gray-800'>
          {cleanText(temporada.nombre, 'Sin nombre')}
        </p>

        <p className='line-clamp-1 text-xs text-gray-500'>
          {cleanText(temporada.detalle, '-')}
        </p>
      </td>

      <td className='px-3 py-2'>
        <div className='flex items-center gap-2'>
          {cleanText(temporada.imagen_insignia, '') ? (
            <img
              src={temporada.imagen_insignia}
              alt={cleanText(temporada.nombre_insignia, 'Insignia')}
              className='h-10 w-10 rounded-full object-cover border'
            />
          ) : (
            <span className='h-10 w-10 rounded-full border bg-gray-100' />
          )}

          <span className='text-xs text-gray-700'>
            {cleanText(temporada.nombre_insignia, '-')}
          </span>
        </div>
      </td>

      <td className='px-3 py-2'>
        <span
          className={`rounded-full px-3 py-1 text-xs font-semibold ${
            temporada.estado
              ? 'bg-green-100 text-green-700'
              : 'bg-gray-100 text-gray-600'
          }`}
        >
          {temporada.estado ? 'Activa' : 'Inactiva'}
        </span>
      </td>

      <td className='px-3 py-2 text-gray-600'>
        {formatDate(temporada.fecha_registro)}
      </td>

      <td className='px-3 py-2'>
        <div className='flex flex-wrap items-center gap-2'>
          {idAgency && idTemporada && (
            <>
              <Link href={`/agencias/${idAgency}/temporadas/${idTemporada}/premios`}>
                <button type='button' className='btn btn-outline btn-xs'>
                  <FaGift className='mr-1' />
                  Premios
                </button>
              </Link>

              <Link href={`/agencias/${idAgency}/temporadas/${idTemporada}/participantes`}>
                <button type='button' className='btn btn-outline btn-xs'>
                  <FaUsers className='mr-1' />
                  Participantes
                </button>
              </Link>
            </>
          )}

          <button
            type='button'
            disabled={loading || !idTemporada}
            onClick={handleToggleEstado}
            className={`btn btn-xs ${
              temporada.estado ? 'btn-warning' : 'btn-success'
            }`}
          >
            <FaTrophy className='mr-1' />
            {loading
              ? 'Actualizando...'
              : temporada.estado
                ? 'Desactivar'
                : 'Activar'}
          </button>
        </div>
      </td>
    </tr>
  );
};