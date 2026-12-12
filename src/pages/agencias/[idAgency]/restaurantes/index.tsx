import { useEffect } from 'react';
import { useRouter } from 'next/router';
export default function AgencyRestaurantsRedirect() {
  const router = useRouter();
  useEffect(() => {
    if (typeof router.query.idAgency === 'string') {
      router.replace({ pathname: '/agencias/[idAgency]/agentes', query: router.query });
    }
  }, [router.isReady, router.query.idAgency]);
  return <p>Abriendo los restaurantes existentes de la agencia…</p>;
}
