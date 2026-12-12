import { doc, updateDoc } from 'firebase/firestore';
import { ChangeEvent, useState } from 'react';
import Link from 'next/link';
import { FaListUl } from 'react-icons/fa';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';

import { db_client } from '../../../firebase/client';
import { checkingCommerce } from '../../../components/Helpers/chekingComerce';
import { Store } from '../../../types/store';

import { CloneStore } from './CloneStore';
import { CotizadorStatusBadges } from './CotizadorProControl';

type StoreWithAgency = Store & {
  agencyId?: string;
  agencyName?: string;
};

type RowStoresProps = {
  onSelectCotizador?: (storeId: string) => void;
  selectedCotizadorStoreId?: string;
};

function getString(value: unknown): string {
  return String(value || '').trim();
}

export const RowStores = ({
  values,
  props,
}: {
  values: StoreWithAgency;
  props?: RowStoresProps;
}): JSX.Element => {
  const [loading, setLoading] = useState(false);
  const [loading2, setLoading2] = useState<boolean>(false);
  const [showModal, setShowModal] = useState<boolean>(false);
  const [idComerce, setIdComerce] = useState<string>('');

  const router = useRouter();
  const { idBusiness } = router.query;

  const agencyName = getString(values.agencyName);

  const handleStatusChange = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!idBusiness) {
      toast.error('No se pudo obtener la empresa.');
      return;
    }

    try {
      setLoading(true);

      await checkingCommerce(
        `/empresas/${idBusiness}/comercios/${values.id}`,
        e.target.checked
      );
    } catch (error) {
      console.error('CHECKING_COMMERCE_ERROR:', error);
      toast.error('No se pudo actualizar la verificación.');
    } finally {
      setLoading(false);
    }
  };

  const handleStatus = async (e: ChangeEvent<HTMLInputElement>) => {
    if (!idBusiness) {
      toast.error('No se pudo obtener la empresa.');
      return;
    }

    try {
      setLoading2(true);

      await updateDoc(
        doc(db_client, `/empresas/${idBusiness}/comercios/${values.id}`),
        {
          abierto: e.target.checked,
        }
      );

      e.target.checked ? toast.success('Atendiendo') : toast.success('Cerrado');
    } catch (error) {
      console.error('UPDATE_STORE_OPEN_STATUS_ERROR:', error);
      toast.error('No se pudo actualizar la atención.');
    } finally {
      setLoading2(false);
    }
  };

  return (
    <>
      <tr>
        <td>
          <div className="form-control">
            <label className="cursor-pointer label">
              <input type="checkbox" className="checkbox checkbox-secondary" />
            </label>
          </div>
        </td>

        <td>
          <img src={values.banner} width={64} height={64} alt={values.nombre} />
        </td>

        <td>
          {agencyName ? (
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700">
              {agencyName}
            </span>
          ) : (
            <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-700">
              Sin agencia
            </span>
          )}
        </td>

        <td>{values.nombre}</td>

        <td>
          {loading ? (
            <div
              className="spinner-border text-light spinner-border-sm"
              role="status"
            >
              <span className="visually-hidden">Loading...</span>
            </div>
          ) : (
            <input
              type="checkbox"
              className="toggle toggle-secondary h-[1.2rem]"
              checked={values.status}
              onChange={handleStatusChange}
            />
          )}
        </td>

        <td>
          <label className="label cursor-pointer">
            {loading2 ? (
              <p>loading...</p>
            ) : (
              <input
                type="checkbox"
                className="toggle toggle-secondary h-[1.2rem]"
                checked={values.abierto}
                onChange={handleStatus}
              />
            )}
          </label>
        </td>

        <td>
          <div className="flex flex-col items-start gap-2">
            <CotizadorStatusBadges store={values} compact />
            {props?.onSelectCotizador && (
              <button
                type="button"
                className={`btn btn-xs ${
                  props.selectedCotizadorStoreId === values.id
                    ? 'btn-primary'
                    : 'btn-outline btn-primary'
                }`}
                onClick={() => props.onSelectCotizador?.(values.id)}
              >
                {props.selectedCotizadorStoreId === values.id
                  ? 'Editando Cotizador'
                  : 'Gestionar Cotizador'}
              </button>
            )}
          </div>
        </td>

        <td>
          <div className="dropdown dropdown-left dropdown-hover dropdown-[1rem] m-0">
            <label tabIndex={0} className="btn m-1 btn-sm btn-primary">
              <FaListUl />
            </label>

            <ul
              tabIndex={0}
              className="dropdown-content bg-amber-200 menu p-2 shadow rounded-box w-25 border border-amber-400"
            >
              <li>
                <Link href={`/empresas/${idBusiness}/tiendas/${values.id}/areas/`}>
                  <a className="text-medium">Areas</a>
                </Link>
              </li>

              <li>
                <Link
                  href={`/empresas/${idBusiness}/tiendas/${values.id}/productos/`}
                >
                  <a className="text-medium">Productos</a>
                </Link>
              </li>

              <li>
                <Link
                  href={`/empresas/${idBusiness}/tiendas/${values.id}/horarios/`}
                >
                  <a className="text-medium">Horarios</a>
                </Link>
              </li>

              <li className="bg-amber-400 text-medium">
                <button
                  className="btn btn-sm bg-amber-400 border-amber-400 lowercase hover:bg-amber-400 hover:border-amber-400"
                  onClick={() => {
                    setShowModal(true);
                    setIdComerce(`${values.id}`);

                    const el = document.getElementById('modalClone');

                    if (el) {
                      el.dataset.id = values.id;
                    }
                  }}
                  id={values.id}
                >
                  Clonar
                </button>
              </li>
            </ul>
          </div>
        </td>
      </tr>

      <CloneStore
        id={idComerce}
        isVisible={showModal}
        onClose={() => setShowModal(false)}
      />
    </>
  );
};