import {
  collection,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import Head from 'next/head';
import { useMemo, useState } from 'react';

import { RowMotorized } from '../../app/motorized/RowMotorized';
import { FirebaseDataTable } from '../../components/FirebaseDataTable/FirebaseDataTable';
import { MotorizedTabs } from '../../components/MotorizedTabs/MotorizedTabs';
import { db_client } from '../../firebase/client';
import { Dashboard } from '../../layout/Dashboard/Dashboard';
import { Motorized } from '../../types/motorized';
import {
  getSupportCalculationState,
  toSafeNumber,
} from '../../app/supportFund/rangerSupport';
import { normalizePeruPhoneForSearch } from '../../utils/phone';

const normalizeUpperText = (value: string): string => {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, ' ');
};

const inputStyle = {
  width: '100%',
  maxWidth: 260,
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid #d1d5db',
  outline: 'none',
  fontSize: 14,
} as const;

const Motorizados = () => {
  const [phoneSearch, setPhoneSearch] = useState('');
  const [nameSearch, setNameSearch] = useState('');
  const [lastNameSearch, setLastNameSearch] = useState('');
  const [supportFilter, setSupportFilter] = useState<'TODOS' | 'DISPONIBLE' | 'PENDIENTE'>('TODOS');
  const [amountSort, setAmountSort] = useState<'NINGUNO' | 'MAYOR' | 'MENOR'>('NINGUNO');

  const normalizedPhoneSearch = useMemo(() => {
    return normalizePeruPhoneForSearch(phoneSearch);
  }, [phoneSearch]);

  const normalizedNameSearch = useMemo(() => {
    return normalizeUpperText(nameSearch);
  }, [nameSearch]);

  const normalizedLastNameSearch = useMemo(() => {
    return normalizeUpperText(lastNameSearch);
  }, [lastNameSearch]);

  const tableKey = useMemo(() => {
    return [
      normalizedPhoneSearch,
      normalizedNameSearch,
      normalizedLastNameSearch,
      supportFilter,
      amountSort,
    ].join('-');
  }, [
    normalizedPhoneSearch,
    normalizedNameSearch,
    normalizedLastNameSearch,
    supportFilter,
    amountSort,
  ]);

  const motorizedQuery = useMemo(() => {
    const motorizedRef = collection(db_client, 'users_motorizados');

    if (normalizedPhoneSearch.length > 0) {
      return query(
        motorizedRef,
        orderBy('phoneSearch'),
        where('phoneSearch', '>=', normalizedPhoneSearch),
        where('phoneSearch', '<=', `${normalizedPhoneSearch}\uf8ff`)
      );
    }

    if (normalizedNameSearch.length > 0) {
      return query(
        motorizedRef,
        orderBy('profile.name'),
        where('profile.name', '>=', normalizedNameSearch),
        where('profile.name', '<=', `${normalizedNameSearch}\uf8ff`)
      );
    }

    if (normalizedLastNameSearch.length > 0) {
      return query(
        motorizedRef,
        orderBy('profile.lastName'),
        where('profile.lastName', '>=', normalizedLastNameSearch),
        where('profile.lastName', '<=', `${normalizedLastNameSearch}\uf8ff`)
      );
    }

    return query(
      motorizedRef,
      orderBy('timeUp', 'desc')
    );
  }, [
    normalizedPhoneSearch,
    normalizedNameSearch,
    normalizedLastNameSearch,
  ]);

  const clearFilters = () => {
    setPhoneSearch('');
    setNameSearch('');
    setLastNameSearch('');
    setSupportFilter('TODOS');
    setAmountSort('NINGUNO');
  };

  const hasFilters =
    phoneSearch.trim().length > 0 ||
    nameSearch.trim().length > 0 ||
    lastNameSearch.trim().length > 0 ||
    supportFilter !== 'TODOS' ||
    amountSort !== 'NINGUNO';
  const hasSupportTableControls =
    supportFilter !== 'TODOS' || amountSort !== 'NINGUNO';

  const supportDataFilter = useMemo(() => {
    if (supportFilter === 'TODOS') return undefined;

    return (ranger: Motorized) => {
      const state = getSupportCalculationState(ranger.support);

      if (supportFilter === 'DISPONIBLE') return state === 'AVAILABLE';

      return state === 'PENDING';
    };
  }, [supportFilter]);

  const supportDataSorter = useMemo(() => {
    if (amountSort === 'NINGUNO') return undefined;

    return (a: Motorized, b: Motorized) => {
      const amountA = toSafeNumber(a.support?.availableAmount);
      const amountB = toSafeNumber(b.support?.availableAmount);
      const diff = amountA - amountB;

      if (diff !== 0) return amountSort === 'MAYOR' ? -diff : diff;

      return String(a.id || '').localeCompare(String(b.id || ''));
    };
  }, [amountSort]);

  return (
    <Dashboard>
      <Head>
        <title>Motorizados</title>
      </Head>

      <div
        style={{
          width: '100%',
          overflowX: 'auto',
          marginBottom: 16,
        }}
      >
        <MotorizedTabs />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          marginBottom: 18,
          flexWrap: 'wrap',
          width: '100%',
        }}
      >
        <input
          type="text"
          value={phoneSearch}
          onChange={(event) => {
            setPhoneSearch(event.target.value);
            setNameSearch('');
            setLastNameSearch('');
          }}
          placeholder="Buscar por teléfono..."
          style={inputStyle}
        />

        <input
          type="text"
          value={nameSearch}
          onChange={(event) => {
            setNameSearch(event.target.value);
            setPhoneSearch('');
            setLastNameSearch('');
          }}
          placeholder="Buscar por nombre..."
          style={inputStyle}
        />

        <input
          type="text"
          value={lastNameSearch}
          onChange={(event) => {
            setLastNameSearch(event.target.value);
            setPhoneSearch('');
            setNameSearch('');
          }}
          placeholder="Buscar por apellido..."
          style={inputStyle}
        />

        {hasFilters && (
          <button
            type="button"
            onClick={clearFilters}
            style={{
              width: '100%',
              maxWidth: 160,
              padding: '10px 14px',
              borderRadius: 8,
              border: '1px solid #d1d5db',
              background: '#ffffff',
              cursor: 'pointer',
              fontWeight: 600,
            }}
          >
            Limpiar
          </button>
        )}

        <select
          value={supportFilter}
          onChange={(event) =>
            setSupportFilter(event.target.value as 'TODOS' | 'DISPONIBLE' | 'PENDIENTE')
          }
          style={inputStyle}
        >
          <option value="TODOS">Todos los fondos</option>
          <option value="DISPONIBLE">Monto mayor a cero</option>
          <option value="PENDIENTE">Pendientes de cálculo</option>
        </select>

        <select
          value={amountSort}
          onChange={(event) =>
            setAmountSort(event.target.value as 'NINGUNO' | 'MAYOR' | 'MENOR')
          }
          style={inputStyle}
        >
          <option value="NINGUNO">Orden original</option>
          <option value="MAYOR">Mayor fondo disponible</option>
          <option value="MENOR">Menor fondo disponible</option>
        </select>
      </div>

      <div
        style={{
          width: '100%',
          overflowX: 'auto',
          WebkitOverflowScrolling: 'touch',
        }}
      >
        <div
          style={{
            minWidth: 1160,
          }}
        >
          <FirebaseDataTable
            key={tableKey}
            qi={motorizedQuery}
            headers={[
              'D.N.I',
              'TELEFONO',
              'NOMBRE Y APELLIDOS',
              'ACCESO FONDO',
              'FONDO DISPONIBLE',
              'ESTADO DE CÁLCULO',
              'PERIODO EVALUADO',
              'ACTUALIZADO',
              'FECHA DE REGISTRO',
              'ACCIONES',
            ]}
            RowComponent={RowMotorized}
            dataFilter={supportDataFilter}
            dataSorter={supportDataSorter}
            emptyMessage='No hay Rangers que coincidan con los filtros.'
            disablePagination={hasSupportTableControls}
          />
        </div>
      </div>
    </Dashboard>
  );
};

export default Motorizados;
