import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  DocumentData,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  UpdateData,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Swal from 'sweetalert2';
import { toast } from 'react-toastify';
import { getAuth, sendPasswordResetEmail } from 'firebase/auth';
import { Dashboard } from '../../../../layout/Dashboard/Dashboard';
import { db_client } from '../../../../firebase/client';
import { RowStores } from '../../../../app/business/stores/RowStores';
import { CotizadorProControl } from '../../../../app/business/stores/CotizadorProControl';
import { FirebaseDataTable } from '../../../../components/FirebaseDataTable/FirebaseDataTable';
import { Commerce } from '../../../../types/comerce';

type MigrationStats = {
  storesChecked: number;
  productsChecked: number;
  productsUpdated: number;
  productsPending: number;
};

type SendPasswordAccessEmailResult = {
  ok: boolean;
  code?: string;
  message?: string;
};

type EmpresaAccountOption = {
  id: string;
  referenceProfile?: any;
  role?: any;
  status?: boolean;
  timeUp?: any;
  typeUser?: string;
  uid?: string;
  username?: string;
  email?: string;
};

type AccessMethod = 'PASSWORD' | 'GOOGLE';

type ReplaceEmpresaAccountAccessResponse = {
  ok: boolean;
  companyId: string;
  sourceUid: string;
  targetUid: string;
  targetEmail: string;
  username: string;
  created: boolean;
  accessMethod: AccessMethod;
  providers: string[];
  usesGoogle: boolean;
  usesPassword: boolean;
  passwordResetLink: string | null;
  emailWritten?: string;
  debugVersion?: string;
  sameAccount?: boolean;
  traceId?: string;
};

type CommerceOption = Commerce & {
  id: string;
  nombre?: string;
  name?: string;
  nickname?: string;
  name_comercio?: string;
};

type AgencyOption = {
  id: string;
  name?: string;
  nombre?: string;
  razonSocial?: string;
  city?: string;
  status?: boolean;
};

function getString(value: unknown): string {
  return String(value || '').trim();
}

function escapeHtml(value: unknown): string {
  return getString(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function getEmpresaAccountName(account: EmpresaAccountOption): string {
  return getString(account.username) || getString(account.uid) || account.id;
}

function getEmpresaAccountEmail(account: EmpresaAccountOption): string {
  return getString(account.email);
}

function getAccessMethodLabel(accessMethod: AccessMethod): string {
  return accessMethod === 'GOOGLE' ? 'Google' : 'Correo y contraseña';
}

function getAgencyName(agency: AgencyOption): string {
  return (
    getString(agency.nombre) ||
    getString(agency.name) ||
    getString(agency.razonSocial) ||
    agency.id
  );
}

function getCommerceName(commerce: CommerceOption): string {
  return (
    getString(commerce.nombre) ||
    getString(commerce.name) ||
    getString(commerce.nickname) ||
    getString(commerce.name_comercio) ||
    commerce.id
  );
}

function normalizeAvailability(product: any): string {
  const availability = getString(product.availability).toUpperCase();

  if (
    availability === 'DISPONIBLE' ||
    availability === 'AGOTADO' ||
    availability === 'INACTIVO'
  ) {
    return availability;
  }

  if (product.status === true) return 'DISPONIBLE';

  return 'INACTIVO';
}

function normalizeTypes(types: any[]): any[] {
  if (!Array.isArray(types) || types.length === 0) {
    return [
      {
        id: Date.now().toString(),
        name: '',
        price: 0,
        status: true,
        adicionales: [],
      },
    ];
  }

  return types.map((type, index) => ({
    ...type,
    id: getString(type.id) || `${Date.now()}_${index}`,
    name: getString(type.name),
    price: Number(type.price || 0),
    status: type.status !== false,
    adicionales: Array.isArray(type.adicionales) ? type.adicionales : [],
  }));
}

const Business = (): JSX.Element => {
  const router = useRouter();
  const { idBusiness, shopId: shopIdQuery } = router.query;

  const idBusinessValue = typeof idBusiness === 'string' ? idBusiness : '';
  const shopIdQueryValue = typeof shopIdQuery === 'string' ? shopIdQuery : '';
  const cotizadorSectionRef = useRef<HTMLDivElement>(null);

  const [empresaAccounts, setEmpresaAccounts] = useState<EmpresaAccountOption[]>([]);
  const [loadingEmpresaAccounts, setLoadingEmpresaAccounts] = useState(false);
  const [selectedSourceAccountUid, setSelectedSourceAccountUid] = useState('');
  const [targetAccountEmail, setTargetAccountEmail] = useState('');
  const [targetAccountUsername, setTargetAccountUsername] = useState('');
  const [targetAccessMethod, setTargetAccessMethod] =
    useState<AccessMethod>('PASSWORD');
  const [replacingAccountAccess, setReplacingAccountAccess] = useState(false);

  const [commerce, setCommerce] = useState<CommerceOption[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState('');
  const [loadingCommerce, setLoadingCommerce] = useState(false);
  const [migrating, setMigrating] = useState(false);

  const [agencies, setAgencies] = useState<AgencyOption[]>([]);
  const [selectedAgencyId, setSelectedAgencyId] = useState('');
  const [loadingAgencies, setLoadingAgencies] = useState(false);
  const [assigningAgency, setAssigningAgency] = useState(false);

  const selectedAgency = useMemo(() => {
    return agencies.find((item) => item.id === selectedAgencyId) || null;
  }, [agencies, selectedAgencyId]);

  const selectedStore = useMemo(() => {
    return commerce.find((item) => item.id === selectedStoreId) || null;
  }, [commerce, selectedStoreId]);

  const selectedSourceAccount = useMemo(() => {
    return (
      empresaAccounts.find((item) => item.id === selectedSourceAccountUid) ||
      null
    );
  }, [empresaAccounts, selectedSourceAccountUid]);

  const activeAccountsCount = useMemo(() => {
    return empresaAccounts.filter((item) => item.status === true).length;
  }, [empresaAccounts]);

  const inactiveAccountsCount = useMemo(() => {
    return empresaAccounts.filter((item) => item.status === false).length;
  }, [empresaAccounts]);

  const storesQuery = useMemo(() => {
    if (!idBusinessValue) return null;

    return query(
      collection(db_client, `empresas/${idBusinessValue}/comercios`),
      orderBy('id')
    );
  }, [idBusinessValue]);

  const loadEmpresaAccounts = useCallback(async () => {
    if (!idBusinessValue) return;

    try {
      setLoadingEmpresaAccounts(true);

      const companyRef = doc(db_client, 'empresas', idBusinessValue);

      const accountsSnap = await getDocs(
        query(
          collection(db_client, 'accounts/empresas/account_empresa'),
          where('referenceProfile', '==', companyRef)
        )
      );

      const accountsData = accountsSnap.docs
        .map((document) => {
          const data = document.data() as EmpresaAccountOption;

          return {
            ...data,
            id: document.id,
          };
        })
        .sort((a, b) => {
          const statusA = a.status === true ? 0 : 1;
          const statusB = b.status === true ? 0 : 1;

          if (statusA !== statusB) return statusA - statusB;

          return getEmpresaAccountName(a).localeCompare(getEmpresaAccountName(b));
        });

      setEmpresaAccounts(accountsData);

      setSelectedSourceAccountUid((current) => {
        const currentAccount = accountsData.find(
          (item) => item.id === current && item.status === true
        );

        if (currentAccount) return current;

        return accountsData.find((item) => item.status === true)?.id || '';
      });
    } catch (error) {
      console.error('LOAD_EMPRESA_ACCOUNTS_ERROR:', error);
      toast.error('No se pudieron cargar las cuentas de acceso de esta empresa.');
    } finally {
      setLoadingEmpresaAccounts(false);
    }
  }, [idBusinessValue]);

  useEffect(() => {
    let active = true;

    const loadAgencies = async () => {
      try {
        setLoadingAgencies(true);

        const agenciesSnap = await getDocs(
          collection(db_client, 'empresas_agencia')
        );

        if (!active) return;

        const agenciesData = agenciesSnap.docs
          .map((document) => {
            const data = document.data() as AgencyOption;

            return {
              ...data,
              id: document.id,
            };
          })
          .filter((agency) => agency.status !== false)
          .sort((a, b) => getAgencyName(a).localeCompare(getAgencyName(b)));

        setAgencies(agenciesData);
      } catch (error) {
        console.error('LOAD_AGENCIES_ERROR:', error);
        toast.error('No se pudieron cargar las agencias.');
      } finally {
        if (active) {
          setLoadingAgencies(false);
        }
      }
    };

    loadAgencies();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadEmpresaAccounts();
  }, [loadEmpresaAccounts]);

  useEffect(() => {
    if (!selectedStore) {
      setSelectedAgencyId('');
      return;
    }

    const currentAgencyId =
      getString(selectedStore.agencyId) ||
      getString((selectedStore.referenceAgencia as any)?.id);

    setSelectedAgencyId(currentAgencyId);
  }, [selectedStore]);

  useEffect(() => {
    if (!idBusinessValue) return;

    let active = true;

    const loadCommerce = async () => {
      try {
        setLoadingCommerce(true);

        const commerceSnap = await getDocs(
          query(
            collection(db_client, `empresas/${idBusinessValue}/comercios`),
            orderBy('id')
          )
        );

        if (!active) return;

        const commerceData = commerceSnap.docs.map((document) => {
          const data = document.data() as CommerceOption;

          return {
            ...data,
            id: data.id || document.id,
          };
        });

        setCommerce(commerceData);
        setSelectedStoreId((current) => {
          if (shopIdQueryValue && commerceData.some((item) => item.id === shopIdQueryValue)) {
            return shopIdQueryValue;
          }
          if (current && commerceData.some((item) => item.id === current)) {
            return current;
          }
          if (commerceData.length === 1) {
            return commerceData[0].id;
          }
          return current;
        });
      } catch (error) {
        console.error('LOAD_COMMERCE_ERROR:', error);
        toast.error('No se pudieron cargar los comercios.');
      } finally {
        if (active) {
          setLoadingCommerce(false);
        }
      }
    };

    loadCommerce();

    return () => {
      active = false;
    };
  }, [idBusinessValue, shopIdQueryValue]);

  const handleSelectCotizadorStore = useCallback((storeId: string) => {
    setSelectedStoreId(storeId);
    window.requestAnimationFrame(() => {
      cotizadorSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    });
  }, []);

  const tableHeaders = useMemo(
    () => [
      ` `,
      'Imagen',
      'Agencia Ranger',
      'Nombre',
      'Verificación',
      'Atención',
      'Cotizador Pro',
      'ACCIONES',
    ],
    []
  );

  const storeRowProps = useMemo(
    () => ({
      onSelectCotizador: handleSelectCotizadorStore,
      selectedCotizadorStoreId: selectedStoreId,
    }),
    [handleSelectCotizadorStore, selectedStoreId]
  );

  const sendPasswordAccessEmail = async (
  email: string
): Promise<SendPasswordAccessEmailResult> => {
  try {
    console.info('[REPLACE_ACCESS][PASSWORD_EMAIL_START]', { email });

    const auth = getAuth();

    await sendPasswordResetEmail(auth, email);

    console.info('[REPLACE_ACCESS][PASSWORD_EMAIL_SENT]', { email });

    return {
      ok: true,
    };
  } catch (error: any) {
    console.error('SEND_PASSWORD_ACCESS_EMAIL_ERROR:', {
      code: error?.code,
      message: error?.message,
      name: error?.name,
      error,
    });

    return {
      ok: false,
      code: error?.code || error?.name || 'unknown-error',
      message: error?.message || String(error) || 'Error desconocido',
    };
  }
};

  const replaceEmpresaAccountAccess = async () => {
    if (!idBusinessValue) {
      toast.error('No se pudo obtener la empresa.');
      return;
    }

    if (!selectedSourceAccountUid || !selectedSourceAccount) {
      toast.error('Selecciona la cuenta modelo que será reemplazada.');
      return;
    }

    if (selectedSourceAccount.status !== true) {
      toast.error('La cuenta seleccionada está inactiva. Selecciona una cuenta activa.');
      return;
    }

    const cleanEmail = targetAccountEmail.trim().toLowerCase();
    const cleanUsername = targetAccountUsername.trim();

    if (!cleanEmail) {
      toast.error('Ingresa el correo nuevo del restaurante.');
      return;
    }

    if (!cleanUsername) {
      toast.error('Ingresa el nombre del nuevo usuario.');
      return;
    }

    const sourceName = getEmpresaAccountName(selectedSourceAccount);

    const result = await Swal.fire({
      icon: 'warning',
      title: '¿Reemplazar acceso?',
      html: `
        <div style="text-align:left">
          <p><b>Empresa:</b> ${escapeHtml(idBusinessValue)}</p>
          <p><b>Cuenta actual:</b> ${escapeHtml(sourceName)}</p>
          <p><b>UID actual:</b> ${escapeHtml(selectedSourceAccountUid)}</p>
          <br/>
          <p><b>Nuevo correo:</b> ${escapeHtml(cleanEmail)}</p>
          <p><b>Nuevo usuario:</b> ${escapeHtml(cleanUsername)}</p>
          <p><b>Método de acceso:</b> ${escapeHtml(getAccessMethodLabel(targetAccessMethod))}</p>
          <br/>
          <p style="color:#b45309">
            ${
              targetAccessMethod === 'GOOGLE'
                ? 'Para Google, el restaurante debe haber iniciado sesión antes con ese correo. No se creará una cuenta Google desde el panel.'
                : 'Se creará o usará el usuario destino y se entregará un enlace para crear o cambiar contraseña.'
            }
          </p>
          <p style="color:#b45309">
            La cuenta actual quedará inactiva.
          </p>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Sí, reemplazar acceso',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#dc2626',
    });

    if (!result.isConfirmed) return;

    try {
      setReplacingAccountAccess(true);

      const traceId = `client-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 10)}`;

      const requestPayload = {
        companyId: idBusinessValue,
        sourceUid: selectedSourceAccountUid,
        targetEmail: cleanEmail,
        targetUsername: cleanUsername,
        accessMethod: targetAccessMethod,
        traceId,
      };

      console.group(`[REPLACE_ACCESS][${traceId}]`);
      console.info('1. Datos que se enviarán a la función', requestPayload);

      const functions = getFunctions(undefined, 'us-central1');
      const callable = httpsCallable(functions, 'replaceEmpresaAccountAccess');

      console.info('2. Llamando replaceEmpresaAccountAccess...');
      const response = await callable(requestPayload);

      const data = response.data as ReplaceEmpresaAccountAccessResponse;

      console.info('3. Respuesta recibida de la función', data);
      console.table({
        traceIdEnviado: traceId,
        traceIdRecibido: data.traceId || 'NO DEVUELTO',
        versionFuncion: data.debugVersion || 'NO DEVUELTA',
        emailEnviado: cleanEmail,
        emailDevuelto: data.targetEmail || 'NO DEVUELTO',
        emailConfirmadoFirestore: data.emailWritten || 'NO DEVUELTO',
        targetUid: data.targetUid || 'NO DEVUELTO',
      });

      try {
        const targetAccountRef = doc(
          db_client,
          'accounts/empresas/account_empresa',
          data.targetUid
        );
        const targetAccountSnap = await getDoc(targetAccountRef);
        const targetAccountData = targetAccountSnap.data() as
          | EmpresaAccountOption
          | undefined;

        console.info('4. Lectura directa del documento desde el navegador', {
          path: targetAccountRef.path,
          exists: targetAccountSnap.exists(),
          email: targetAccountData?.email || null,
          uid: targetAccountData?.uid || null,
          username: targetAccountData?.username || null,
          status: targetAccountData?.status,
          data: targetAccountData || null,
        });
      } catch (readbackError: any) {
        console.warn('4. No se pudo leer el documento desde el navegador', {
          traceId,
          targetUid: data.targetUid,
          code: readbackError?.code,
          message: readbackError?.message,
          error: readbackError,
        });
      }

      console.groupEnd();

      const effectiveAccessMethod: AccessMethod =
  data.accessMethod === 'GOOGLE' || data.accessMethod === 'PASSWORD'
    ? data.accessMethod
    : targetAccessMethod;

let passwordEmailResult: SendPasswordAccessEmailResult = {
  ok: false,
  code: 'not-executed',
  message: 'El envío automático no se ejecutó.',
};

if (effectiveAccessMethod === 'PASSWORD') {
  passwordEmailResult = await sendPasswordAccessEmail(data.targetEmail);
}

      await loadEmpresaAccounts();

      setSelectedSourceAccountUid('');
      setTargetAccountEmail('');
      setTargetAccountUsername('');
      setTargetAccessMethod('PASSWORD');

      const providers = Array.isArray(data.providers) ? data.providers : [];

      const providerLabel =
        providers.length > 0
          ? providers.join(', ')
          : effectiveAccessMethod === 'GOOGLE'
            ? 'google.com'
            : 'password';

      const accessMessage =
        effectiveAccessMethod === 'GOOGLE'
          ? `
            <div style="padding:10px; border:1px solid #dbeafe; border-radius:8px; background:#eff6ff; color:#1e40af;">
              El restaurante debe ingresar con Google usando este correo.
            </div>
          `
         : passwordEmailResult.ok
            ? `
              <div style="padding:10px; border:1px solid #bbf7d0; border-radius:8px; background:#f0fdf4; color:#166534;">
                Se envió automáticamente un correo para crear o cambiar contraseña a:
                <br/>
                <b>${escapeHtml(data.targetEmail)}</b>
              </div>
            `
            : `
  <div style="padding:10px; border:1px solid #fed7aa; border-radius:8px; background:#fff7ed; color:#9a3412;">
    No se pudo enviar el correo automáticamente.
    <br/>
    <b>Código:</b> ${escapeHtml(passwordEmailResult.code || 'unknown-error')}
    <br/>
    <b>Detalle:</b> ${escapeHtml(passwordEmailResult.message || 'Error desconocido')}
    <br/><br/>
    Copia este enlace y envíalo manualmente:
  </div>
  <textarea
    readonly
    style="margin-top:8px;width:100%; min-height:110px; padding:8px; border:1px solid #ddd; border-radius:8px; font-size:12px;"
  >${escapeHtml(data.passwordResetLink || '')}</textarea>
`;

      await Swal.fire({
        icon: 'success',
        title: 'Acceso reemplazado',
        html: `
          <div style="text-align:left">
            <p><b>Usuario:</b> ${escapeHtml(data.username)}</p>
            <p><b>Correo:</b> ${escapeHtml(data.targetEmail)}</p>
            <p><b>UID nuevo:</b> ${escapeHtml(data.targetUid)}</p>
            <p><b>Método elegido:</b> ${escapeHtml(
             getAccessMethodLabel(effectiveAccessMethod)
            )}</p>
            <p><b>Proveedor Auth:</b> ${escapeHtml(providerLabel)}</p>
            <br/>
            ${accessMessage}
          </div>
        `,
        confirmButtonText: 'Entendido',
      });
    } catch (error: any) {
  console.groupEnd();
  console.error('REPLACE_EMPRESA_ACCOUNT_ACCESS_ERROR:', error);

  const code = getString(error?.code);
  const rawMessage =
    getString(error?.details) ||
    getString(error?.message) ||
    'No se pudo reemplazar el acceso de empresa.';

  let friendlyMessage = rawMessage
    .replace('FirebaseError:', '')
    .replace('functions/already-exists', '')
    .replace('functions/failed-precondition', '')
    .trim();

  if (code === 'functions/already-exists') {
    friendlyMessage =
      'El correo destino ya tiene otra cuenta empresa activa. Usa otro correo o desactiva primero el acceso anterior de ese usuario.';
  }

  await Swal.fire({
    icon: 'error',
    title: 'No se pudo reemplazar el acceso',
    html: `
      <div style="text-align:left">
        <p>${escapeHtml(friendlyMessage)}</p>
        <br/>
        <p style="font-size:12px;color:#64748b">
          Código: ${escapeHtml(code || 'sin-código')}
        </p>
      </div>
    `,
    confirmButtonText: 'Entendido',
    confirmButtonColor: '#dc2626',
  });
} finally {
  setReplacingAccountAccess(false);
}
  };

  const assignAgencyToSelectedStore = async () => {
    if (!idBusinessValue) {
      toast.error('No se pudo obtener la empresa.');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Selecciona un comercio antes de asignar agencia.');
      return;
    }

    if (!selectedAgencyId || !selectedAgency) {
      toast.error('Selecciona una agencia Ranger.');
      return;
    }

    const storeName = selectedStore
      ? getCommerceName(selectedStore)
      : selectedStoreId;

    const agencyName = getAgencyName(selectedAgency);

    const result = await Swal.fire({
      icon: 'question',
      title: '¿Asignar agencia a la sucursal?',
      html: `
        <div style="text-align:left">
          <p><b>Comercio:</b> ${escapeHtml(storeName)}</p>
          <p><b>Agencia:</b> ${escapeHtml(agencyName)}</p>
          <br/>
          <p>Se vinculará el restaurante de la agencia para registrar pedidos manuales y se guardará la asignación logística.</p>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Asignar y vincular',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#4f46e5',
    });

    if (!result.isConfirmed) return;

    try {
      setAssigningAgency(true);

      const assign = httpsCallable<
        { companyId: string; shopId: string; agencyId: string },
        { agencyId: string; agencyName: string; restaurantId: string; created: boolean }
      >(getFunctions(undefined, 'us-central1'), 'assignBusinessAgencyRestaurant');
      const { data } = await assign({
        companyId: idBusinessValue,
        shopId: selectedStoreId,
        agencyId: selectedAgencyId,
      });
      const agencyRef = doc(db_client, 'empresas_agencia', data.agencyId);

      setCommerce((current) =>
        current.map((item) =>
          item.id === selectedStoreId
            ? {
                ...item,
                referenceAgencia: agencyRef,
                agencyId: data.agencyId,
                agencyName: data.agencyName,
                agencyDisplayName: data.agencyName,
                empresa_agencia_ref: doc(agencyRef, 'agencia_empresas', data.restaurantId),
              }
            : item
        )
      );

      toast.success(data.created ? 'Agencia asignada y restaurante creado.' : 'Agencia asignada y restaurante vinculado.');
    } catch (error) {
      console.error('ASSIGN_AGENCY_TO_STORE_ERROR:', error);
      toast.error(error instanceof Error ? error.message : 'No se pudo asignar la agencia a la sucursal.');
    } finally {
      setAssigningAgency(false);
    }
  };

  const migrateSelectedStoreProductsToPendingReview = async () => {
    if (!idBusinessValue) {
      toast.error('No se pudo obtener la empresa.');
      return;
    }

    if (!selectedStoreId) {
      toast.error('Selecciona un comercio antes de adaptar productos.');
      return;
    }

    const storeName = selectedStore
      ? getCommerceName(selectedStore)
      : selectedStoreId;

    const result = await Swal.fire({
      icon: 'warning',
      title: '¿Adaptar productos de este comercio?',
      html: `
        <div style="text-align:left">
          <p>Se adaptarán únicamente los productos del comercio:</p>
          <p><b>${escapeHtml(storeName)}</b></p>
          <br/>
          <p><b>Reglas:</b></p>
          <ul>
            <li>Todos sus productos quedarán como <b>pendientes de revisión</b>.</li>
            <li>Ningún producto antiguo quedará aprobado automáticamente.</li>
            <li>Rangers deberá revisar y aprobar cada producto desde el panel.</li>
            <li>Se agregará <b>verificationSort: 0</b> para ordenarlos arriba.</li>
            <li>El índice de VeryGo se actualizará mediante tus triggers.</li>
          </ul>
          <br/>
          <p style="color:#b45309"><b>Recomendación:</b> usa este botón solo para el comercio que vas a revisar.</p>
        </div>
      `,
      showCancelButton: true,
      confirmButtonText: 'Adaptar productos',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#4f46e5',
    });

    if (!result.isConfirmed) return;

    try {
      setMigrating(true);

      const stats: MigrationStats = {
        storesChecked: 1,
        productsChecked: 0,
        productsUpdated: 0,
        productsPending: 0,
      };

      const productsRef = collection(
        db_client,
        `empresas/${idBusinessValue}/comercios/${selectedStoreId}/productos`
      );

      const productsSnap = await getDocs(productsRef);

      let batch = writeBatch(db_client);
      let batchOperations = 0;

      const commitBatchIfNeeded = async (force = false) => {
        if (batchOperations === 0) return;

        if (force || batchOperations >= 450) {
          await batch.commit();
          batch = writeBatch(db_client);
          batchOperations = 0;
        }
      };

      for (const productDoc of productsSnap.docs) {
        stats.productsChecked++;

        const product = productDoc.data() as any;

        const availability = normalizeAvailability(product);
        const normalizedTypes = normalizeTypes(product.tipos || []);

        const updatePayload: UpdateData<DocumentData> = {
          id: getString(product.id) || productDoc.id,

          availability,
          status: product.status === true,

          verified: false,
          verfied: false,
          validationStatus: 'PENDING',
          verificationSort: 0,
          validationSource: 'RANGERS_MIGRATION_FORCE_PENDING',
          rejectedReason: null,

          tipos: normalizedTypes,

          updatedAt: serverTimestamp(),
          migratedAt: serverTimestamp(),
        };

        if (!product.createdAt) {
          updatePayload.createdAt = product.timeUp || serverTimestamp();
        }

        if (!product.categoria && product.categoryId) {
          updatePayload.categoria = product.categoryId;
        }

        batch.update(productDoc.ref, updatePayload);

        batchOperations++;
        stats.productsUpdated++;
        stats.productsPending++;

        await commitBatchIfNeeded();
      }

      await commitBatchIfNeeded(true);

      await Swal.fire({
        icon: 'success',
        title: 'Productos adaptados',
        html: `
          <div style="text-align:left">
            <p><b>Comercio:</b> ${escapeHtml(storeName)}</p>
            <p><b>Productos revisados:</b> ${stats.productsChecked}</p>
            <p><b>Productos actualizados:</b> ${stats.productsUpdated}</p>
            <p><b>Pendientes de revisión:</b> ${stats.productsPending}</p>
          </div>
        `,
        confirmButtonText: 'Entendido',
      });
    } catch (error) {
      console.error('MIGRATE_SELECTED_STORE_PRODUCTS_ERROR:', error);
      toast.error('No se pudieron adaptar los productos del comercio.');
    } finally {
      setMigrating(false);
    }
  };

  if (!idBusinessValue) {
    return (
      <Dashboard>
        <div className="p-6">
          <div className="rounded-2xl bg-white p-5 text-sm font-bold text-slate-600 shadow">
            Cargando empresa...
          </div>
        </div>
      </Dashboard>
    );
  }

  return (
    <Dashboard>
      <div className="space-y-5">
        <Link href={`/empresas/${idBusinessValue}/accesos`}><a className="btn btn-primary">Dueño, acceso móvil y vínculo de restaurante</a></Link>
        <section className="overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 bg-gradient-to-r from-slate-950 via-slate-900 to-slate-800 px-5 py-5 text-white">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-[11px] font-black uppercase tracking-[0.25em] text-orange-300">
                  VeryGo · Accesos
                </p>

                <h2 className="mt-1 text-xl font-black">
                  Reemplazar cuenta empresa
                </h2>

                <p className="mt-1 max-w-2xl text-sm font-medium text-slate-300">
                  Crea la cuenta real del restaurante y desactiva la cuenta modelo
                  vinculada a esta empresa.
                </p>
              </div>

              <button
                className="btn btn-sm border-white/15 bg-white/10 text-white hover:bg-white/20"
                type="button"
                onClick={loadEmpresaAccounts}
                disabled={loadingEmpresaAccounts || replacingAccountAccess}
              >
                {loadingEmpresaAccounts ? 'Actualizando...' : 'Actualizar cuentas'}
              </button>
            </div>
          </div>

          <div className="grid gap-4 p-5 xl:grid-cols-[1.1fr_1.9fr]">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-black uppercase tracking-[0.16em] text-slate-500">
                Resumen
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <p className="text-[11px] font-bold text-slate-400">
                    Cuentas activas
                  </p>
                  <p className="mt-1 text-2xl font-black text-emerald-600">
                    {activeAccountsCount}
                  </p>
                </div>

                <div className="rounded-2xl bg-white p-4 shadow-sm">
                  <p className="text-[11px] font-bold text-slate-400">
                    Inactivas
                  </p>
                  <p className="mt-1 text-2xl font-black text-slate-700">
                    {inactiveAccountsCount}
                  </p>
                </div>
              </div>

              <div className="mt-4 rounded-2xl border border-orange-100 bg-orange-50 p-4 text-xs font-semibold leading-relaxed text-orange-800">
                Esta acción no mueve tiendas, productos ni pedidos. Solo cambia
                qué usuario puede administrar la empresa seleccionada.
              </div>

              {selectedSourceAccount && (
                <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-sm">
                  <p className="font-black text-slate-800">
                    Cuenta seleccionada
                  </p>
                  <p className="mt-1 font-semibold">
  {getEmpresaAccountName(selectedSourceAccount)}
</p>

<p className="mt-1 text-[11px] font-semibold text-slate-500">
  {getEmpresaAccountEmail(selectedSourceAccount) || 'Sin email registrado'}
</p>
                  <p className="mt-2 break-all font-mono text-[11px] text-slate-500">
                    {selectedSourceAccount.id}
                  </p>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <div className="grid gap-3 lg:grid-cols-2">
                <label className="form-control">
                  <span className="label pb-1">
                    <span className="label-text text-xs font-black text-slate-600">
                      Cuenta modelo a reemplazar
                    </span>
                  </span>

                  <select
                    className="select select-bordered w-full"
                    value={selectedSourceAccountUid}
                    onChange={(event) =>
                      setSelectedSourceAccountUid(event.target.value)
                    }
                    disabled={loadingEmpresaAccounts || replacingAccountAccess}
                  >
                    <option value="">
                      {loadingEmpresaAccounts
                        ? 'Cargando cuentas...'
                        : 'Selecciona cuenta actual'}
                    </option>

                    {empresaAccounts.map((account) => (
                      <option
                        key={account.id}
                        value={account.id}
                        disabled={account.status !== true}
                      >
                        {getEmpresaAccountName(account)}
{getEmpresaAccountEmail(account)
  ? ` — ${getEmpresaAccountEmail(account)}`
  : ' — sin email'}
{account.status === true ? ' — activa' : ' — inactiva'}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="form-control">
                  <span className="label pb-1">
                    <span className="label-text text-xs font-black text-slate-600">
                      Nombre del nuevo usuario
                    </span>
                  </span>

                  <input
                    className="input input-bordered w-full"
                    type="text"
                    placeholder="Ej. Pollería Menfis"
                    value={targetAccountUsername}
                    onChange={(event) =>
                      setTargetAccountUsername(event.target.value)
                    }
                    disabled={replacingAccountAccess}
                  />
                </label>

                <div className="lg:col-span-2">
                  <p className="mb-2 text-xs font-black text-slate-600">
                    Método de acceso del restaurante
                  </p>

                  <div className="grid gap-3 md:grid-cols-2">
                    <button
                      className={`rounded-2xl border p-4 text-left transition ${
                        targetAccessMethod === 'PASSWORD'
                          ? 'border-orange-300 bg-orange-50 shadow-sm'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                      type="button"
                      onClick={() => setTargetAccessMethod('PASSWORD')}
                      disabled={replacingAccountAccess}
                    >
                      <p className="text-sm font-black text-slate-800">
                        Correo y contraseña
                      </p>
                      <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-500">
                        Si no existe, Firebase Auth lo crea y se genera un enlace
                        para crear contraseña.
                      </p>
                    </button>

                    <button
                      className={`rounded-2xl border p-4 text-left transition ${
                        targetAccessMethod === 'GOOGLE'
                          ? 'border-blue-300 bg-blue-50 shadow-sm'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                      type="button"
                      onClick={() => setTargetAccessMethod('GOOGLE')}
                      disabled={replacingAccountAccess}
                    >
                      <p className="text-sm font-black text-slate-800">
                        Google
                      </p>
                      <p className="mt-1 text-xs font-semibold leading-relaxed text-slate-500">
                        El restaurante debe haber iniciado sesión antes con Google.
                        La función solo valida y asigna acceso.
                      </p>
                    </button>
                  </div>
                </div>

                <label className="form-control lg:col-span-2">
                  <span className="label pb-1">
                    <span className="label-text text-xs font-black text-slate-600">
                      Correo nuevo del restaurante
                    </span>
                  </span>

                  <input
                    className="input input-bordered w-full"
                    type="email"
                    placeholder="restaurante@gmail.com"
                    value={targetAccountEmail}
                    onChange={(event) => setTargetAccountEmail(event.target.value)}
                    disabled={replacingAccountAccess}
                  />
                </label>
              </div>

              {empresaAccounts.length === 0 && !loadingEmpresaAccounts && (
                <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-700">
                  No se encontraron cuentas empresa vinculadas a esta empresa.
                </div>
              )}

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                <p className="max-w-xl text-xs font-semibold leading-relaxed text-slate-500">
                  Al confirmar, se valida el método elegido. Con contraseña se puede
                  crear el usuario; con Google debe existir previamente en Firebase Auth.
                </p>

                <button
                  className="btn btn-error"
                  type="button"
                  onClick={replaceEmpresaAccountAccess}
                  disabled={
                    replacingAccountAccess ||
                    !selectedSourceAccountUid ||
                    !targetAccountEmail.trim() ||
                    !targetAccountUsername.trim()
                  }
                >
                  {replacingAccountAccess
                    ? 'Reemplazando acceso...'
                    : 'Crear y reemplazar acceso'}
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-[24px] border border-slate-200 bg-white p-4 shadow-sm">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-400">
                Operación de comercios
              </p>

              <h3 className="text-lg font-black text-slate-800">
                Agencia y productos
              </h3>
            </div>

            <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2 text-xs font-semibold text-amber-700">
              Botón temporal: deja productos antiguos como pendientes de revisión.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              className="select select-bordered select-sm min-w-[260px]"
              value={selectedStoreId}
              onChange={(event) => setSelectedStoreId(event.target.value)}
              disabled={loadingCommerce || migrating || assigningAgency}
            >
              <option value="">
                {loadingCommerce
                  ? 'Cargando comercios...'
                  : 'Selecciona un comercio'}
              </option>

              {commerce.map((item) => (
                <option key={item.id} value={item.id}>
                  {getCommerceName(item)}
                </option>
              ))}
            </select>

            <select
              className="select select-bordered select-sm min-w-[260px]"
              value={selectedAgencyId}
              onChange={(event) => setSelectedAgencyId(event.target.value)}
              disabled={loadingAgencies || assigningAgency || !selectedStoreId}
            >
              <option value="">
                {loadingAgencies
                  ? 'Cargando agencias...'
                  : 'Selecciona una agencia'}
              </option>

              {agencies.map((agency) => (
                <option key={agency.id} value={agency.id}>
                  {getAgencyName(agency)}
                </option>
              ))}
            </select>

            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={assignAgencyToSelectedStore}
              disabled={assigningAgency || !selectedStoreId || !selectedAgencyId}
            >
              {assigningAgency
                ? 'Asignando agencia...'
                : 'Asignar agencia y vincular'}
            </button>

            <button
              className="btn btn-warning btn-sm"
              type="button"
              onClick={migrateSelectedStoreProductsToPendingReview}
              disabled={migrating || assigningAgency || !selectedStoreId}
            >
              {migrating
                ? 'Adaptando productos...'
                : 'Adaptar productos'}
            </button>
          </div>
          {selectedStore && (
            <div className="mt-4 space-y-2 text-sm text-slate-600">
              <p>
                Los pedidos manuales requieren un restaurante activo en la agencia del motorizado o del coordinador.
              </p>
              <p>
                {selectedStore.empresa_agencia_ref
                  ? `Restaurante vinculado${selectedStore.agencyDisplayName ? ` en ${selectedStore.agencyDisplayName}` : ''}.`
                  : 'Esta sucursal aún no tiene un restaurante de agencia vinculado.'}
              </p>
              {selectedAgency && (
                <Link href={`/agencias/${selectedAgency.id}/agentes`}>
                  <a className="link link-primary">Abrir restaurantes de {getAgencyName(selectedAgency)}</a>
                </Link>
              )}
            </div>
          )}
        </section>

        <div ref={cotizadorSectionRef}>
          {selectedStoreId ? (
            <CotizadorProControl
              key={`${idBusinessValue}/${selectedStoreId}`}
              companyId={idBusinessValue}
              shopId={selectedStoreId}
            />
          ) : (
            <section className="rounded-[24px] border border-dashed border-slate-300 bg-white/80 p-5 text-sm font-semibold text-slate-600">
              Selecciona un comercio arriba o haz clic en <span className="font-bold text-slate-800">Gestionar Cotizador</span> en la tabla para configurar <span className="font-bold text-slate-800">Cotizador Pro</span> y <span className="font-bold text-slate-800">Pagaré después</span>.
            </section>
          )}
        </div>

        {storesQuery && (
          <FirebaseDataTable
            headers={tableHeaders}
            RowComponent={RowStores}
            rowProps={storeRowProps}
            qi={storesQuery}
          />
        )}
      </div>
    </Dashboard>
  );
};

export default Business;
