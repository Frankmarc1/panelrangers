import { FormEvent, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import {
  collection,
  deleteDoc,
  doc,
  DocumentReference,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

import { db_client } from '../../../../../../firebase/client';
import { Dashboard } from '../../../../../../layout/Dashboard/Dashboard';

type RankingAgenciaDoc = {
  id: string;
  ref: DocumentReference;
  beneficio_porcentaje: number;
  calificador: number;
  imagen: string;
  nombre: string;
  puntos: number;
  variacion: number;
};

type RangerDoc = {
  id: string;
  ref: DocumentReference;
  nombre: string;
  imagen: string;
  phone: string;
  activo: boolean;
  very: boolean;
  puntos_acumulados: number;
  puntos_permanentes: number;
  ranking_imagen_agencia: string;
  ranking_agencia?: DocumentReference | null;
  ref_temporada?: DocumentReference | null;
  raw: Record<string, any>;
};

type ParticipanteDoc = {
  id: string;
  ref: DocumentReference;
  estado: boolean;
  img_ranking: string;
  nombre: string;
  imagen_ranger: string;
  puntos: number;
  ref_ranger?: DocumentReference | null;
  intentos_game: number;
  bloqueo: boolean;
  publi: number;
  ranking_nombre?: string;
  puntos_permanentes_snapshot?: number;
};

const RANKING_COLLECTION_CANDIDATES = ['ranking'];

function toNumber(value: unknown, fallback = 0) {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}

function cleanText(value: unknown, fallback = '') {
  if (typeof value !== 'string') return fallback;

  const text = value.trim();
  return text.length > 0 ? text : fallback;
}

function readString(source: Record<string, any>, keys: string[]) {
  for (const key of keys) {
    const value = source?.[key];

    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }

  return '';
}

function getRangerName(data: Record<string, any>, id: string) {
  const profile = data.profile ?? {};

  const directName = readString(data, [
    'nombre',
    'name',
    'displayName',
    'username',
    'fullName',
    'fullname',
  ]);

  if (directName) return directName;

  const profileName = readString(profile, [
    'nombre',
    'nombres',
    'name',
    'firstName',
    'displayName',
  ]);

  const profileLastName = readString(profile, [
    'apellido',
    'apellidos',
    'lastName',
    'lastname',
  ]);

  const fullName = `${profileName} ${profileLastName}`.trim();

  return fullName || id;
}

function getRangerImage(data: Record<string, any>) {
  const profile = data.profile ?? {};

  return (
    readString(data, [
      'imagen_ranger',
      'imagen',
      'image',
      'photoURL',
      'photo_url',
      'url_photo',
      'foto',
    ]) ||
    readString(profile, [
      'imagen',
      'image',
      'photoURL',
      'photo_url',
      'url_photo',
      'foto',
      'avatar',
    ])
  );
}

function toRangerDoc(documentSnap: any): RangerDoc {
  const data = documentSnap.data() as Record<string, any>;

  return {
    id: documentSnap.id,
    ref: documentSnap.ref,
    nombre: getRangerName(data, documentSnap.id),
    imagen: getRangerImage(data),
    phone: readString(data, ['phone', 'telefono', 'celular']),
    activo: Boolean(data.activo),
    very: Boolean(data.very),
    puntos_acumulados: toNumber(data.puntos_acumulados),
    puntos_permanentes: toNumber(data.puntos_permanentes),
    ranking_imagen_agencia: cleanText(data.ranking_imagen_agencia),
    ranking_agencia: data.ranking_agencia ?? null,
    ref_temporada: data.ref_temporada ?? null,
    raw: data,
  };
}

function toParticipanteDoc(documentSnap: any): ParticipanteDoc {
  const data = documentSnap.data() as Record<string, any>;

  return {
    id: documentSnap.id,
    ref: documentSnap.ref,
    estado: data.estado !== false,
    img_ranking: cleanText(data.img_ranking),
    nombre: cleanText(data.nombre, documentSnap.id),
    imagen_ranger: cleanText(data.imagen_ranger),
    puntos: toNumber(data.puntos),
    ref_ranger: data.ref_ranger ?? null,
    intentos_game: Number.isInteger(data.intentos_game) ? data.intentos_game : 0,
    bloqueo: Boolean(data.bloqueo),
    publi: Number.isInteger(data.publi) ? data.publi : 0,
    ranking_nombre: cleanText(data.ranking_nombre),
    puntos_permanentes_snapshot: toNumber(data.puntos_permanentes_snapshot),
  };
}

function resolveRanking(
  rankings: RankingAgenciaDoc[],
  puntosPermanentes: number
) {
  if (rankings.length === 0) return null;

  const sortedDesc = [...rankings].sort((a, b) => b.puntos - a.puntos);

  const matched = sortedDesc.find(
    (ranking) => puntosPermanentes >= ranking.puntos
  );

  if (matched) return matched;

  return [...rankings].sort((a, b) => a.puntos - b.puntos)[0];
}

const ParticipantesTemporada = () => {
  const router = useRouter();

  const idAgency = Array.isArray(router.query.idAgency)
    ? router.query.idAgency[0]
    : router.query.idAgency;

  const idTemporada = Array.isArray(router.query.idTemporada)
    ? router.query.idTemporada[0]
    : router.query.idTemporada;

  const [rankings, setRankings] = useState<RankingAgenciaDoc[]>([]);
  const [rankingPath, setRankingPath] = useState('');
  const [rangers, setRangers] = useState<RangerDoc[]>([]);
  const [participantes, setParticipantes] = useState<ParticipanteDoc[]>([]);

  const [search, setSearch] = useState('');
  const [loadingRangers, setLoadingRangers] = useState(true);
  const [loadingParticipantes, setLoadingParticipantes] = useState(true);
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);

  const agencyRef = useMemo(() => {
    if (!idAgency) return null;
    return doc(db_client, `empresas_agencia/${idAgency}`);
  }, [idAgency]);

  const participantesPath = useMemo(() => {
    if (!idAgency || !idTemporada) return null;

    return `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}/participantes`;
  }, [idAgency, idTemporada]);

  useEffect(() => {
    if (!idAgency) return;

    const loadRankings = async () => {
      for (const collectionName of RANKING_COLLECTION_CANDIDATES) {
        const ref = collection(
          db_client,
          `empresas_agencia/${idAgency}/${collectionName}`
        );

        const snap = await getDocs(ref);

        if (!snap.empty) {
          const data = snap.docs
            .map((documentSnap) => {
              const raw = documentSnap.data() as Record<string, any>;

              return {
                id: documentSnap.id,
                ref: documentSnap.ref,
                beneficio_porcentaje: toNumber(raw.beneficio_porcentaje),
                calificador: toNumber(raw.calificador),
                imagen: cleanText(raw.imagen),
                nombre: cleanText(raw.nombre, 'Nivel sin nombre'),
                puntos: toNumber(raw.puntos),
                variacion: toNumber(raw.variacion),
              };
            })
            .sort((a, b) => a.puntos - b.puntos);

          setRankings(data);
          setRankingPath(collectionName);
          return;
        }
      }

      setRankings([]);
      setRankingPath('');
    };

    loadRankings().catch((error) => {
      console.error('[RANKINGS_ERROR]', error);
      setRankings([]);
      setRankingPath('');
    });
  }, [idAgency]);

  useEffect(() => {
    if (!agencyRef) return;

    setLoadingRangers(true);

    const rangersQuery = query(
      collection(db_client, 'users_motorizados'),
      where('reference_agencia', '==', agencyRef)
    );

    const unsubscribe = onSnapshot(
      rangersQuery,
      (snapshot) => {
        const data = snapshot.docs
          .map(toRangerDoc)
          .sort((a, b) => b.puntos_permanentes - a.puntos_permanentes);

        setRangers(data);
        setLoadingRangers(false);
      },
      (error) => {
        console.error('[RANGERS_ERROR]', error);
        setRangers([]);
        setLoadingRangers(false);
      }
    );

    return () => unsubscribe();
  }, [agencyRef]);

  useEffect(() => {
    if (!participantesPath) return;

    setLoadingParticipantes(true);

    const unsubscribe = onSnapshot(
      collection(db_client, participantesPath),
      (snapshot) => {
        const data = snapshot.docs
          .map(toParticipanteDoc)
          .sort((a, b) => b.puntos - a.puntos);

        setParticipantes(data);
        setLoadingParticipantes(false);
      },
      (error) => {
        console.error('[PARTICIPANTES_ERROR]', error);
        setParticipantes([]);
        setLoadingParticipantes(false);
      }
    );

    return () => unsubscribe();
  }, [participantesPath]);

  const participantRangerIds = useMemo(() => {
    const ids = new Set<string>();

    participantes.forEach((participante) => {
      ids.add(participante.id);

      if (participante.ref_ranger?.id) {
        ids.add(participante.ref_ranger.id);
      }
    });

    return ids;
  }, [participantes]);

  const availableRangers = useMemo(() => {
    const searchText = search.trim().toLowerCase();

    return rangers.filter((ranger) => {
      const isAlreadyAdded = participantRangerIds.has(ranger.id);

      if (isAlreadyAdded) return false;

      if (!searchText) return true;

      return (
        ranger.nombre.toLowerCase().includes(searchText) ||
        ranger.phone.toLowerCase().includes(searchText) ||
        ranger.id.toLowerCase().includes(searchText)
      );
    });
  }, [rangers, participantRangerIds, search]);

  const addRangerToSeason = async (ranger: RangerDoc) => {
    if (!idAgency || !idTemporada || !participantesPath) return;

    if (rankings.length === 0) {
      alert(
        'No hay niveles de ranking configurados para esta agencia. Primero registra los niveles.'
      );
      return;
    }

    const ranking = resolveRanking(rankings, ranger.puntos_permanentes);

    if (!ranking) {
      alert('No se pudo calcular el nivel del motorizado.');
      return;
    }

    try {
      setLoadingActionId(ranger.id);

      const participantRef = doc(
        db_client,
        `${participantesPath}/${ranger.id}`
      );

      const batch = writeBatch(db_client);

      batch.set(participantRef, {
        estado: true,
        img_ranking: ranking.imagen || ranger.ranking_imagen_agencia || '',
        nombre: ranger.nombre,
        imagen_ranger: ranger.imagen || '',
        puntos: 0,
        ref_ranger: ranger.ref,
        intentos_game: 0,
        bloqueo: false,
        publi: 0,

        ranking_nombre: ranking.nombre,
        ranking_ref: ranking.ref,
        puntos_permanentes_snapshot: ranger.puntos_permanentes,

        added_at: serverTimestamp(),
        updated_at: serverTimestamp(),
      });

      batch.update(ranger.ref, {
        ref_temporada: participantRef,
        ranking_agencia: ranking.ref,
        ranking_imagen_agencia: ranking.imagen || '',
        updated_at: serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      console.error(error);
      alert('No se pudo agregar el motorizado a la temporada.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const recalculateParticipantLevel = async (participante: ParticipanteDoc) => {
    if (!participantesPath) return;

    if (rankings.length === 0) {
      alert('No hay niveles de ranking configurados para recalcular.');
      return;
    }

    try {
      setLoadingActionId(participante.id);

      const rangerRef =
        participante.ref_ranger ?? doc(db_client, `users_motorizados/${participante.id}`);

      const rangerSnap = await getDoc(rangerRef);

      if (!rangerSnap.exists()) {
        alert('No se encontró el motorizado vinculado a este participante.');
        return;
      }

      const ranger = toRangerDoc(rangerSnap);
      const ranking = resolveRanking(rankings, ranger.puntos_permanentes);

      if (!ranking) {
        alert('No se pudo calcular el nivel del motorizado.');
        return;
      }

      const batch = writeBatch(db_client);

      batch.update(participante.ref, {
        img_ranking: ranking.imagen || '',
        imagen_ranger: ranger.imagen || participante.imagen_ranger || '',
        nombre: ranger.nombre || participante.nombre,
        ref_ranger: ranger.ref,
        ranking_nombre: ranking.nombre,
        ranking_ref: ranking.ref,
        puntos_permanentes_snapshot: ranger.puntos_permanentes,
        updated_at: serverTimestamp(),
      });

      batch.update(ranger.ref, {
        ref_temporada: participante.ref,
        ranking_agencia: ranking.ref,
        ranking_imagen_agencia: ranking.imagen || '',
        updated_at: serverTimestamp(),
      });

      await batch.commit();
    } catch (error) {
      console.error(error);
      alert('No se pudo recalcular el nivel del participante.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const toggleEstado = async (participante: ParticipanteDoc) => {
    try {
      setLoadingActionId(participante.id);

      await updateDoc(participante.ref, {
        estado: !participante.estado,
        updated_at: serverTimestamp(),
      });
    } catch (error) {
      console.error(error);
      alert('No se pudo cambiar el estado del participante.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const removeParticipante = async (participante: ParticipanteDoc) => {
    const ok = confirm(`¿Eliminar a "${participante.nombre}" de esta temporada?`);

    if (!ok) return;

    try {
      setLoadingActionId(participante.id);

      const batch = writeBatch(db_client);

      batch.delete(participante.ref);

      if (participante.ref_ranger) {
        batch.update(participante.ref_ranger, {
          ref_temporada: null,
          updated_at: serverTimestamp(),
        });
      }

      await batch.commit();
    } catch (error) {
      console.error(error);
      alert('No se pudo eliminar el participante.');
    } finally {
      setLoadingActionId(null);
    }
  };

  const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
  };

  return (
    <Dashboard>
      <div className='mx-4 grid grid-cols-3 gap-4'>
        <div className='card bg-white border col-span-1'>
          <div className='card-header border-b px-4 py-2'>
            <h3 className='font-bold'>Agregar Motorizado a Temporada</h3>
          </div>

          <div className='card-body'>
            <form onSubmit={handleSearchSubmit} className='mb-3'>
              <label className='text-sm font-semibold'>Buscar motorizado</label>

              <input
                type='text'
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className='mt-1 w-full rounded-lg border px-3 py-2'
                placeholder='Nombre, celular o ID'
              />
            </form>

            <div className='mb-3 rounded-lg bg-gray-50 p-3 text-xs text-gray-600'>
              <p>
                Niveles cargados:{' '}
                <strong>{rankings.length}</strong>
              </p>

              <p>
                Colección detectada:{' '}
                <strong>{rankingPath || 'No encontrada'}</strong>
              </p>

              <p className='mt-1'>
                Al agregar, el puntaje de temporada inicia en <strong>0</strong>.
              </p>
            </div>

            <div className='max-h-[34rem] overflow-auto pr-1'>
              {loadingRangers ? (
                <div className='py-4 text-sm text-gray-400'>Cargando motorizados...</div>
              ) : (
                availableRangers.map((ranger) => {
                  const ranking = resolveRanking(rankings, ranger.puntos_permanentes);

                  return (
                    <div
                      key={ranger.id}
                      className='mb-2 rounded-lg border bg-white p-3 hover:bg-gray-50'
                    >
                      <div className='flex items-center gap-3'>
                        {ranger.imagen ? (
                          <img
                            src={ranger.imagen}
                            alt={ranger.nombre}
                            className='h-11 w-11 rounded-full border object-cover'
                          />
                        ) : (
                          <div className='flex h-11 w-11 items-center justify-center rounded-full border bg-gray-100 text-xs text-gray-400'>
                            -
                          </div>
                        )}

                        <div className='min-w-0 flex-1'>
                          <p className='truncate font-semibold text-gray-800'>
                            {ranger.nombre}
                          </p>

                          <p className='text-xs text-gray-500'>
                            Permanentes: {ranger.puntos_permanentes}
                          </p>

                          <p className='text-xs text-gray-500'>
                            Nivel:{' '}
                            <strong>{ranking?.nombre ?? 'Sin nivel'}</strong>
                          </p>
                        </div>
                      </div>

                      <button
                        type='button'
                        disabled={loadingActionId === ranger.id || rankings.length === 0}
                        onClick={() => addRangerToSeason(ranger)}
                        className='btn btn-primary btn-sm mt-3 w-full'
                      >
                        {loadingActionId === ranger.id
                          ? 'Agregando...'
                          : 'Agregar a temporada'}
                      </button>
                    </div>
                  );
                })
              )}

              {!loadingRangers && availableRangers.length === 0 && (
                <div className='py-4 text-sm text-gray-400'>
                  No hay motorizados disponibles para agregar.
                </div>
              )}
            </div>
          </div>
        </div>

        <div className='card bg-white border col-span-2'>
          <div className='card-header border-b px-4 py-2'>
            <h3 className='font-bold'>Participantes</h3>
          </div>

          <div className='card-body overflow-auto'>
            <table className='w-full text-sm'>
              <thead>
                <tr className='border-b text-left'>
                  <th className='p-2'>Ranger</th>
                  <th className='p-2'>Nivel</th>
                  <th className='p-2'>Puntos Temporada</th>
                  <th className='p-2'>Puntos Permanentes</th>
                  <th className='p-2'>Estado</th>
                  <th className='p-2'>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {loadingParticipantes ? (
                  <tr>
                    <td colSpan={6} className='p-4 text-center text-gray-400'>
                      Cargando participantes...
                    </td>
                  </tr>
                ) : (
                  participantes.map((participante) => (
                    <tr key={participante.id} className='border-b'>
                      <td className='p-2'>
                        <div className='flex items-center gap-3'>
                          {participante.imagen_ranger ? (
                            <img
                              src={participante.imagen_ranger}
                              alt={participante.nombre}
                              className='h-10 w-10 rounded-full border object-cover'
                            />
                          ) : (
                            <div className='flex h-10 w-10 items-center justify-center rounded-full border bg-gray-100 text-xs text-gray-400'>
                              -
                            </div>
                          )}

                          <div>
                            <p className='font-semibold'>{participante.nombre}</p>
                            <p className='text-xs text-gray-400'>{participante.id}</p>
                          </div>
                        </div>
                      </td>

                      <td className='p-2'>
                        <div className='flex items-center gap-2'>
                          {participante.img_ranking ? (
                            <img
                              src={participante.img_ranking}
                              alt={participante.ranking_nombre || 'Nivel'}
                              className='h-8 w-8 rounded-full border object-cover'
                            />
                          ) : (
                            <div className='h-8 w-8 rounded-full border bg-gray-100' />
                          )}

                          <span>{participante.ranking_nombre || '-'}</span>
                        </div>
                      </td>

                      <td className='p-2 font-semibold'>{participante.puntos}</td>

                      <td className='p-2'>
                        {participante.puntos_permanentes_snapshot ?? 0}
                      </td>

                      <td className='p-2'>
                        <span
                          className={`rounded-full px-2 py-1 text-xs ${
                            participante.estado
                              ? 'bg-green-100 text-green-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {participante.estado ? 'Activo' : 'Inactivo'}
                        </span>
                      </td>

                      <td className='p-2'>
                        <div className='flex flex-wrap gap-2'>
                          <button
                            type='button'
                            disabled={loadingActionId === participante.id}
                            onClick={() => recalculateParticipantLevel(participante)}
                            className='btn btn-xs btn-info'
                          >
                            Recalcular nivel
                          </button>

                          <button
                            type='button'
                            disabled={loadingActionId === participante.id}
                            onClick={() => toggleEstado(participante)}
                            className='btn btn-xs btn-warning'
                          >
                            {participante.estado ? 'Desactivar' : 'Activar'}
                          </button>

                          <button
                            type='button'
                            disabled={loadingActionId === participante.id}
                            onClick={() => removeParticipante(participante)}
                            className='btn btn-xs btn-error'
                          >
                            Eliminar
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}

                {!loadingParticipantes && participantes.length === 0 && (
                  <tr>
                    <td colSpan={6} className='p-4 text-center text-gray-400'>
                      Aún no hay participantes registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Dashboard>
  );
};

export default ParticipantesTemporada;