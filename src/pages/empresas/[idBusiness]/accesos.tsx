import { useRouter } from 'next/router';
import { Dashboard } from '../../../layout/Dashboard/Dashboard';
import { BusinessAccess } from '../../../app/business/access/BusinessAccess';
export default function AccessPage() {
  const { idBusiness, shopId } = useRouter().query;
  return (
    <Dashboard>
      {typeof idBusiness === 'string' ? (
        <BusinessAccess
          key={idBusiness}
          companyId={idBusiness}
          initialShopId={typeof shopId === 'string' ? shopId : ''}
        />
      ) : (
        <p>Cargando empresa…</p>
      )}
    </Dashboard>
  );
}
