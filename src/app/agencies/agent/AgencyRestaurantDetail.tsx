import { FormEvent, useEffect, useState } from 'react';
import { collection, doc, getDocs, onSnapshot } from 'firebase/firestore';
import Link from 'next/link';
import { db_client } from '../../../firebase/client';
import { businessCall, errorMessage } from '../../business/access/BusinessAccess';
import { RestaurantLocationPicker, RestaurantPoint } from './RestaurantLocationPicker';
import { CommerceOrdersAccess } from './CommerceOrdersAccess';

type Item = { id: string; [key: string]: any };
export function AgencyRestaurantDetail({ agencyId, restaurantId, tab, onClose }: { agencyId: string; restaurantId: string; tab: 'location' | 'link'; onClose: () => void }) {
  const [restaurant, setRestaurant] = useState<Item>(), [companies, setCompanies] = useState<Item[]>([]), [stores, setStores] = useState<Item[]>([]);
  const [companyId, setCompanyId] = useState(''), [shopId, setShopId] = useState(''), [linkedName, setLinkedName] = useState('');
  const [point, setPoint] = useState<RestaurantPoint | null>(null), [address, setAddress] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
  useEffect(() => onSnapshot(doc(db_client, 'empresas_agencia', agencyId, 'agencia_empresas', restaurantId), snapshot => {
    if (!snapshot.exists()) { setError('El restaurante ya no existe.'); setRestaurant(undefined); return; }
    const data = snapshot.data(), location = data.address?.location || data.location;
    const position = typeof location?.latitude === 'number' && typeof location?.longitude === 'number' ? { lat: location.latitude, lng: location.longitude } : null;
    setRestaurant({ ...data, id: snapshot.id }); setAddress(data.direccion || data.address?.address || ''); setPoint(position);
  }, e => setError(errorMessage(e))), [agencyId, restaurantId]);
  useEffect(() => { if (tab === 'link') getDocs(collection(db_client, 'empresas')).then(s => setCompanies(s.docs.map(d => ({ ...d.data(), id: d.id })))).catch(e => setError(errorMessage(e))); }, [tab]);
  useEffect(() => {
    let current = true; setStores([]); setShopId('');
    if (companyId) getDocs(collection(db_client, 'empresas', companyId, 'comercios')).then(s => { if (current) setStores(s.docs.map(d => ({ ...d.data(), id: d.id }))); }).catch(e => { if (current) setError(errorMessage(e)); });
    return () => { current = false; };
  }, [companyId]);
  const commercePath = restaurant?.comercio_ref?.path || '';
  const validCommercePath = /^empresas\/[^/]+\/comercios\/[^/]+$/.test(commercePath);
  const accessPath = commercePath ? validCommercePath ? commercePath : '' : companyId && shopId ? `empresas/${companyId}/comercios/${shopId}` : '';
  useEffect(() => {
    setLinkedName('');
    if (validCommercePath) return onSnapshot(doc(db_client, commercePath), s => setLinkedName(s.data()?.nombre || s.data()?.nickName || 'Comercio vinculado'), e => setError(errorMessage(e)));
  }, [commercePath, validCommercePath]);
  async function run(action: () => Promise<void>) { setBusy(true); setError(''); setMessage(''); try { await action(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); } }
  async function saveLocation(event: FormEvent) {
    event.preventDefault(); if (!point) { setError('Selecciona la ubicación real en Google Maps.'); return; }
    await run(async () => { await businessCall('updateAgencyRestaurantLocation', { agencyId, restaurantId, address, latitude: point.lat, longitude: point.lng }); setMessage('Ubicación del restaurante guardada.'); });
  }
  return <section className="mb-5 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
    <div className="flex justify-between items-start gap-3"><div><h2 className="text-xl font-bold">{restaurant?.nombre || 'Cargando restaurante…'} · {tab === 'location' ? 'Ubicación' : 'Comercio de empresa'}</h2><p className="text-sm text-slate-500">Trabajas sobre el registro existente de la agencia.</p></div><button className="btn btn-sm btn-ghost" disabled={busy} onClick={onClose}>Cerrar</button></div>
    {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800 break-all">{error}</p>}
    {message && <p role="status" className="rounded-lg bg-green-50 p-3 text-green-800 break-all">{message}</p>}
    {restaurant && tab === 'location' && <form onSubmit={saveLocation} className="space-y-3"><label className="block">Dirección del restaurante<input required maxLength={300} className="input input-bordered w-full" value={address} disabled={busy} onChange={e => setAddress(e.target.value)} /></label>
      <RestaurantLocationPicker value={point} address={address} onChange={setPoint} disabled={busy} />
      {commercePath && <p className="text-sm text-amber-800">Este restaurante tiene un comercio vinculado. Esta acción guarda su ubicación en la agencia; el origen del cotizador y la cobertura del comercio se conservan.</p>}
      <button className="btn btn-primary" disabled={busy || !point}>{busy ? 'Guardando…' : 'Guardar ubicación del restaurante'}</button></form>}
    {restaurant && tab === 'link' && <>
      <p>Vincula este restaurante con el comercio existente. El vínculo se comparte entre todos sus usuarios con rol Pedidos; los pedidos, puntos y temporadas permanecen en la agencia.</p>
      {commercePath ? validCommercePath ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2"><p className="font-semibold text-emerald-900">{linkedName || 'Cargando comercio…'} · Comercio vinculado</p><Link href={`/empresas/${commercePath.split('/')[1]}/tiendas`}><a className="link text-sm">Ver comercios de la empresa</a></Link></div> : <p role="alert" className="text-red-700">La referencia del comercio requiere revisión administrativa.</p> : <>
        <div className="grid gap-3 md:grid-cols-2"><label>Empresa<select className="select select-bordered w-full" value={companyId} disabled={busy} onChange={e => setCompanyId(e.target.value)}><option value="">Selecciona empresa existente</option>{companies.map(c => <option key={c.id} value={c.id}>{c.contentProfile?.nameComercial || c.id}</option>)}</select></label>
          <label>Comercio / sucursal<select className="select select-bordered w-full" value={shopId} disabled={busy || !companyId} onChange={e => setShopId(e.target.value)}><option value="">Selecciona comercio existente</option>{stores.map(s => <option key={s.id} value={s.id}>{s.nombre || s.nickName || s.id}</option>)}</select></label></div>
        {companyId && shopId && <p>Se vinculará con {stores.find(s => s.id === shopId)?.nombre || shopId}. Se conservarán las coordenadas de ese comercio.</p>}
        <button className="btn btn-primary" disabled={busy || !companyId || !shopId} onClick={() => run(async () => { await businessCall('linkBusinessAgencyRestaurant', { agencyId, restaurantId, companyId, shopId }); setMessage('Restaurante vinculado con el comercio seleccionado.'); })}>Confirmar vínculo</button>
      </>}
      {accessPath && <CommerceOrdersAccess key={accessPath} commercePath={accessPath} linked={validCommercePath} />}
    </>}
  </section>;
}
