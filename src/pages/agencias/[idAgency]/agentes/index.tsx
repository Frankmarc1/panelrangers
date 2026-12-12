import { collection, orderBy, query } from 'firebase/firestore';
import { useRouter } from 'next/router';
import { useMemo, useState } from 'react';
import { IoIosAddCircle } from 'react-icons/io';

import { RowAgent } from '../../../../app/agencies/agent/RowAgent';
import { AgencyRestaurantDetail } from '../../../../app/agencies/agent/AgencyRestaurantDetail';
import { RestaurantEditModal } from '../../../../app/agencies/agent/RestaurantEditModal';
import { FirebaseDataTable } from '../../../../components/FirebaseDataTable/FirebaseDataTable';
import { db_client } from '../../../../firebase/client';
import { Dashboard } from '../../../../layout/Dashboard/Dashboard';

const Agents = () => {
  const router = useRouter();
  const [editingId, setEditingId] = useState('');
  const [creating, setCreating] = useState(false);
  const [totalVersion, setTotalVersion] = useState(0);
  const { idAgency } = router.query;
  const restaurantsQuery = useMemo(() => typeof idAgency === 'string' ? query(collection(db_client, `empresas_agencia/${idAgency}/agencia_empresas`), orderBy('nombre', 'asc')) : null, [idAgency]);
  const headers = useMemo(() => ['Logo', 'Nombre', 'Dirección', 'Estado', 'Datos y comercio'], []);
  if (typeof idAgency !== 'string' || !restaurantsQuery) return <Dashboard><p>Cargando agencia…</p></Dashboard>;
  const selectedId = typeof router.query.restaurante === 'string' ? router.query.restaurante : '';
  const tab = router.query.vista === 'location' ? 'location' : 'link';
  const onSelect = (id: string, view: 'location' | 'link') => {
    router.replace({ pathname: router.pathname, query: { idAgency, restaurante: id, vista: view } }, undefined, { shallow: true });
  };

  return (
    <Dashboard>
      <div className='mx-[1rem]'>
        <h1 className='text-2xl font-bold mb-2'>Restaurantes de la agencia</h1>
        <p className='mb-4 text-slate-600'>Estos son los agentes ya registrados. Actualiza su ubicación o vincúlalos con un comercio de empresa desde cada fila.</p>
        {editingId && <RestaurantEditModal agencyId={idAgency} restaurantId={editingId} onClose={() => setEditingId('')} />}
        {creating && <RestaurantEditModal agencyId={idAgency} onClose={() => setCreating(false)} onCreated={() => setTotalVersion(v => v + 1)} />}
        {selectedId && <AgencyRestaurantDetail key={`${idAgency}/${selectedId}`} agencyId={idAgency} restaurantId={selectedId} tab={tab} onClose={() => router.replace({ pathname: router.pathname, query: { idAgency } }, undefined, { shallow: true })} />}
        <div className='flex justify-end mb-3'>
            <button type='button' className='btn btn-primary btn-sm' onClick={() => setCreating(true)}>
              <span className='text-xl mr-2'>
                <IoIosAddCircle />
              </span>
              Agregar restaurante
            </button>
        </div>
        <div>
          <FirebaseDataTable
            RowComponent={RowAgent}
            rowProps={{ agencyId: idAgency, onSelect, onEdit: setEditingId }}
            headers={headers}
            qi={restaurantsQuery}
            refreshTotalKey={totalVersion}
          />
        </div>
      </div>
    </Dashboard>
  );
};

export default Agents;
