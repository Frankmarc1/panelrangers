import { useRouter } from 'next/router';
import { RestaurantEditModal } from './RestaurantEditModal';

export const FormAgent = () => {
  const router = useRouter();
  const { idAgency } = router.query;
  if (typeof idAgency !== 'string') return <p>Cargando agencia…</p>;
  return <RestaurantEditModal agencyId={idAgency} onClose={() => router.replace(`/agencias/${idAgency}/agentes`)} />;
};
