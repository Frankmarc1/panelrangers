import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { IoIosAddCircle } from 'react-icons/io';
import { FaGift, FaTrophy, FaUsers } from 'react-icons/fa';

import { db_client } from '../../../../firebase/client';
import { Dashboard } from '../../../../layout/Dashboard/Dashboard';

type MusicTemporada = {
  id?: string;
  nombre?: string;
  url?: string;
};

type TemporadaRanking = {
  id: string;
  banner?: string;
  detalle?: string;
  estado?: boolean;
  fecha_registro?: any;
  imagen_insignia?: string;
  imagen_top?: string;
  nombre?: string;
  nombre_insignia?: string;
  music?: MusicTemporada[];
};

function cleanText(value: unknown, fallback = '-') {
  if (typeof value !== 'string') return fallback;

  const text = value.trim();

  return text.length > 0 ? text : fallback;
}

function getDateMillis(value: any) {
  try {
    if (!value) return 0;

    if (typeof value.toDate === 'function') {
      return value.toDate().getTime();
    }

    return new Date(value).getTime();
  } catch {
    return 0;
  }
}

function formatDate(value: any) {
  try {
    if (!value) return '-';

    const date =
      typeof value.toDate === 'function'
        ? value.toDate()
        : new Date(value);

    return date.toLocaleDateString('es-PE', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return '-';
  }
}

const Temporadas = () => {
  const router = useRouter();

  const rawIdAgency = router.query.idAgency;
  const idAgency = Array.isArray(rawIdAgency) ? rawIdAgency[0] : rawIdAgency;

  const [temporadas, setTemporadas] = useState<TemporadaRanking[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [loadingId, setLoadingId] = useState<string | null>(null);

  const temporadasPath = useMemo(() => {
    if (!idAgency) return null;

    return `empresas_agencia/${idAgency}/temporadas_ranking`;
  }, [idAgency]);

  useEffect(() => {
    if (!temporadasPath) return;

    setLoadingPage(true);

    const temporadasRef = collection(db_client, temporadasPath);

    const unsubscribe = onSnapshot(
      temporadasRef,
      (snapshot) => {
        const data = snapshot.docs
          .map((documentSnap) => {
            const rawData = documentSnap.data() as Omit<TemporadaRanking, 'id'>;

            return {
              id: documentSnap.id,
              ...rawData,
            };
          })
          .sort(
            (a, b) =>
              getDateMillis(b.fecha_registro) - getDateMillis(a.fecha_registro)
          );

        console.log('[TEMPORADAS_FIRESTORE]', data);

        setTemporadas(data);
        setLoadingPage(false);
      },
      (error) => {
        console.error('[TEMPORADAS_ERROR]', error);
        setLoadingPage(false);
      }
    );

    return () => unsubscribe();
  }, [temporadasPath]);

  const handleToggleEstado = async (temporada: TemporadaRanking) => {
    if (!idAgency || !temporadasPath || loadingId) return;

    const newEstado = !Boolean(temporada.estado);

    try {
      setLoadingId(temporada.id);

      const temporadasRef = collection(db_client, temporadasPath);
      const temporadaRef = doc(db_client, `${temporadasPath}/${temporada.id}`);

      if (newEstado) {
        const snap = await getDocs(temporadasRef);
        const batch = writeBatch(db_client);

        snap.docs.forEach((documentSnap) => {
          batch.update(documentSnap.ref, {
            estado: documentSnap.id === temporada.id,
          });
        });

        await batch.commit();
      } else {
        await updateDoc(temporadaRef, {
          estado: false,
        });
      }
    } catch (error) {
      console.error(error);
      alert('No se pudo actualizar el estado de la temporada.');
    } finally {
      setLoadingId(null);
    }
  };

  if (!idAgency) {
    return (
      <Dashboard>
        <div className='p-4 text-sm text-gray-500'>Cargando agencia...</div>
      </Dashboard>
    );
  }

  return (
    <Dashboard>
      <Head>
        <title>Temporadas</title>
      </Head>

      <div className='flex justify-end mb-2 mr-[1rem]'>
        <Link href={`/agencias/${idAgency}/temporadas/add`}>
          <button type='button' className='btn btn-primary btn-sm'>
            <span className='text-xl mr-2'>
              <IoIosAddCircle />
            </span>
            Agregar Temporada
          </button>
        </Link>
      </div>

      <div className='mx-[1rem] rounded bg-white'>
        {loadingPage ? (
          <div className='p-4 text-sm text-gray-500'>Cargando temporadas...</div>
        ) : (
          <div className='overflow-auto'>
            <table className='w-full text-sm'>
              <thead>
                <tr className='border-b bg-gray-50 text-left text-xs uppercase text-gray-700'>
                  <th className='px-3 py-3'>Banner</th>
                  <th className='px-3 py-3'>Nombre</th>
                  <th className='px-3 py-3'>Insignia</th>
                  <th className='px-3 py-3'>Estado</th>
                  <th className='px-3 py-3'>Fecha de Registro</th>
                  <th className='px-3 py-3'>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {temporadas.map((temporada) => (
                  <tr
                    key={temporada.id}
                    className='border-b bg-white hover:bg-gray-50'
                  >
                    <td className='px-3 py-2'>
                      {cleanText(temporada.banner, '') ? (
                        <img
                          src={temporada.banner}
                          alt={cleanText(temporada.nombre, 'Banner')}
                          className='h-14 w-24 rounded-md border object-cover'
                        />
                      ) : (
                        <span className='text-gray-400'>Sin banner</span>
                      )}
                    </td>

                    <td className='px-3 py-2'>
                      <p className='font-semibold text-gray-800'>
                        {cleanText(temporada.nombre, 'Sin nombre')}
                      </p>

                      <p className='line-clamp-1 max-w-[360px] text-xs text-gray-500'>
                        {cleanText(temporada.detalle, '-')}
                      </p>
                    </td>

                    <td className='px-3 py-2'>
                      <div className='flex items-center gap-2'>
                        {cleanText(temporada.imagen_insignia, '') ? (
                          <img
                            src={temporada.imagen_insignia}
                            alt={cleanText(
                              temporada.nombre_insignia,
                              'Insignia'
                            )}
                            className='h-10 w-10 rounded-full border object-cover'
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
                        <Link
                          href={`/agencias/${idAgency}/temporadas/${temporada.id}/premios`}
                        >
                          <button type='button' className='btn btn-outline btn-xs'>
                            <FaGift className='mr-1' />
                            Premios
                          </button>
                        </Link>

                        <Link
                          href={`/agencias/${idAgency}/temporadas/${temporada.id}/participantes`}
                        >
                          <button type='button' className='btn btn-outline btn-xs'>
                            <FaUsers className='mr-1' />
                            Participantes
                          </button>
                        </Link>

                        <button
                          type='button'
                          disabled={loadingId === temporada.id}
                          onClick={() => handleToggleEstado(temporada)}
                          className={`btn btn-xs ${
                            temporada.estado ? 'btn-warning' : 'btn-success'
                          }`}
                        >
                          <FaTrophy className='mr-1' />
                          {loadingId === temporada.id
                            ? 'Actualizando...'
                            : temporada.estado
                              ? 'Desactivar'
                              : 'Activar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {temporadas.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className='px-3 py-6 text-center text-gray-400'
                    >
                      No hay temporadas registradas.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Dashboard>
  );
};

export default Temporadas;