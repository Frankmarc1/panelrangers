import { faMagnifyingGlass, faXmark } from '@fortawesome/free-solid-svg-icons';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { collection, getDocs, query, where } from 'firebase/firestore';
import {
  ChangeEventHandler,
  FormEvent,
  FormEventHandler,
  useRef,
  useState,
} from 'react';
import { useRouter } from 'next/router';
import { toast } from 'react-hot-toast';

import { db_client } from '../../../firebase/client';
import { Company } from '../../../components/types/Company';
import { validateRuc } from './components/utils/validateRuc';
import { cloneStore } from './components/helpers/cloneStore';
import { FloatingInput } from '../../../components/Inputs/FloatingInput';

type Props = {
  id: string;
  isVisible: boolean;
  onClose: () => void;
  children?: React.ReactNode;
};

export const CloneStore = ({ id, isVisible, onClose, children }: Props) => {
  const router = useRouter();
  const { idBusiness, idComercio } = router.query;

  const [loading, setLoading] = useState(false);
  const [loadingClone, setLoadingClone] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [selectedCompanies, setSelectedCompanies] = useState<string[]>([]);

  const ref = useRef<HTMLInputElement>(null);

  if (!isVisible) return null;

  const idBusinessValue = typeof idBusiness === 'string' ? idBusiness : '';
  const idComercioValue =
    typeof idComercio === 'string' ? idComercio : id;

  const handleClose = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;

    if (target.id === 'modalClone') {
      onClose();
    }
  };

  const handleSubmit: FormEventHandler = async (event: FormEvent) => {
    event.preventDefault();

    const value = ref.current?.value?.trim() || '';

    if (!value) {
      toast.error('Valor no válido');
      document.getElementById('clone')?.focus();
      return;
    }

    const isRuc = value.length === 11 && /^\d+$/.test(value);

    if (isRuc && !validateRuc(value)) {
      toast.error('R.U.C no es válido');
      return;
    }

    try {
      setLoading(true);
      setCompanies([]);
      setSelectedCompanies([]);

      const colRef = collection(db_client, 'empresas');

      const finalQuery = isRuc
        ? query(colRef, where('dataSunat.ruc', '==', value))
        : query(
            colRef,
            where('contentProfile.nameComercial', '==', value.toUpperCase())
          );

      const snap = await getDocs(finalQuery);

      const companiesData = snap.docs.map((document) => {
        const data = document.data() as Company;

        return {
          ...data,
          id: data.id || document.id,
        };
      });

      setCompanies(companiesData);
    } catch (error) {
      console.error('SEARCH_COMPANIES_TO_CLONE_ERROR:', error);
      toast.error('No se pudo buscar la empresa.');
    } finally {
      setLoading(false);
    }
  };

  const handleSelect: ChangeEventHandler<HTMLInputElement> = (event) => {
    const companyId = event.target.value;
    const checked = event.target.checked;

    setSelectedCompanies((current) => {
      if (checked) {
        return current.includes(companyId)
          ? current
          : [...current, companyId];
      }

      return current.filter((item) => item !== companyId);
    });
  };

  const handleClone = async () => {
    if (!idBusinessValue || !idComercioValue) {
      toast.error('No se pudo obtener la empresa o comercio origen.');
      return;
    }

    if (selectedCompanies.length === 0) {
      toast.error('Selecciona una empresa para empezar a clonar.');
      return;
    }

    try {
      setLoadingClone(true);

      const pathToStore = `empresas/${idBusinessValue}/comercios/${idComercioValue}`;

      await Promise.all(
        selectedCompanies.map((companyId) =>
          cloneStore(companyId, pathToStore)
        )
      );

      toast.success('Se clonó el comercio correctamente');

      setSelectedCompanies([]);
      setCompanies([]);
      onClose();
    } catch (error) {
      console.error('CLONE_STORE_ERROR:', error);
      toast.error('No se pudo clonar el comercio.');
    } finally {
      setLoadingClone(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-center bg-black/20"
      id="modalClone"
      onClick={handleClose}
    >
      <div className="mt-4 h-fit w-[min(560px,92vw)] rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h5 className="text-sm font-black text-slate-800">
            Clonar comercio
          </h5>

          <button
            className="btn btn-ghost btn-sm text-slate-600"
            type="button"
            onClick={onClose}
          >
            <FontAwesomeIcon icon={faXmark} />
          </button>
        </div>

        <div className="p-5">
          <form onSubmit={handleSubmit} autoComplete="off">
            <div className="flex gap-3">
              <div className="flex-1">
                <FloatingInput
                  type="text"
                  id="clone"
                  ref={ref}
                  placeholder="Buscar R.U.C o nombre"
                />
              </div>

              <button
                className="btn btn-primary"
                type="submit"
                disabled={loading}
              >
                <FontAwesomeIcon icon={faMagnifyingGlass} />
              </button>
            </div>
          </form>

          <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-4">
            {loading ? (
              <p className="text-center text-sm font-semibold text-slate-500">
                Buscando...
              </p>
            ) : companies.length === 0 ? (
              <p className="text-center text-sm font-semibold text-slate-400">
                Sin resultados
              </p>
            ) : (
              <ul className="space-y-2">
                {companies.map((company) => {
                  const checkboxId = `company-item-${company.id}`;

                  return (
                    <li key={company.id}>
                      <label
                        className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm"
                        htmlFor={checkboxId}
                      >
                        <input
                          className="checkbox checkbox-primary checkbox-sm"
                          type="checkbox"
                          value={company.id}
                          id={checkboxId}
                          checked={selectedCompanies.includes(company.id)}
                          onChange={handleSelect}
                        />

                        <span>
                          {company.contentProfile?.nameComercial || company.id}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <button
            className="btn btn-primary mt-4 w-full"
            onClick={handleClone}
            type="button"
            disabled={loadingClone || selectedCompanies.length === 0}
          >
            {loadingClone ? 'Clonando...' : 'Clonar comercio'}
          </button>
        </div>
      </div>

      {children}
    </div>
  );
};