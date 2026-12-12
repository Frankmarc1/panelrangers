import { FormEvent, useCallback, useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import Link from 'next/link';
import { auth_client, db_client } from '../../../firebase/client';
import { CotizadorProControl } from '../stores/CotizadorProControl';

export type StoreFields = { name: string; phone: string; address: string; latitude: string; longitude: string; admin: string; subadmin: string; locality: string; countryCode: string };
export const emptyStore: StoreFields = { name: '', phone: '', address: '', latitude: '', longitude: '', admin: '', subadmin: '', locality: '', countryCode: 'PE' };
export function storePayload(form: StoreFields) {
  if (!form.latitude.trim() || !form.longitude.trim()) throw new Error('Indica la ubicación real del local.');
  return { name: form.name, phone: form.phone, address: form.address, latitude: Number(form.latitude), longitude: Number(form.longitude),
    city: { admin: form.admin, subadmin: form.subadmin, locality: form.locality, countryCode: form.countryCode } };
}
export async function businessCall<T = any>(name: string, data: unknown): Promise<T> {
  const result = await httpsCallable<unknown, T>(getFunctions(undefined, 'us-central1'), name)(data);
  return result.data;
}
export function errorMessage(error: any): string {
  if (error?.code === 'functions/not-found') return 'Este servicio todavía debe desplegarse en el backend.';
  if (error?.code === 'functions/permission-denied' && error?.message?.includes('administrador del panel activo')) {
    const user = auth_client.currentUser;
    return `${error.message} Sesión usada: ${user?.email || user?.uid || 'sin sesión'}. Si no corresponde a tu cuenta administrativa, cierra sesión e ingresa nuevamente con ella.`;
  }
  const conflict = error?.details;
  return (error?.message || 'No se pudo completar la operación.') + (conflict?.commerce ? ` Local: ${conflict.commerce}. Restaurante: ${conflict.restaurant}. Enlace del local: ${conflict.forward || 'ninguno'}. Enlace inverso: ${conflict.reverse || 'ninguno'}.` : '');
}
export function StoreFormFields({ value, onChange, disabled }: { value: StoreFields; onChange: (value: StoreFields) => void; disabled: boolean }) {
  const labels: Record<keyof StoreFields, string> = { name: 'Nombre del local', phone: 'Teléfono del local', address: 'Dirección real', latitude: 'Latitud', longitude: 'Longitud', admin: 'Departamento', subadmin: 'Provincia', locality: 'Distrito', countryCode: 'País (código de 2 letras)' };
  return <div className="grid gap-3 md:grid-cols-2">{(Object.keys(labels) as (keyof StoreFields)[]).map(key => <label key={key} className="form-control">
    <span className="label-text mb-1">{labels[key]}</span>
    <input className="input input-bordered w-full" required disabled={disabled} value={value[key]} maxLength={key === 'address' ? 300 : key === 'countryCode' ? 2 : 160}
      type={key === 'latitude' || key === 'longitude' ? 'number' : key === 'phone' ? 'tel' : 'text'}
      step={key === 'latitude' || key === 'longitude' ? 'any' : undefined}
      min={key === 'latitude' ? -90 : key === 'longitude' ? -180 : undefined} max={key === 'latitude' ? 90 : key === 'longitude' ? 180 : undefined}
      onChange={event => onChange({ ...value, [key]: event.target.value })} />
  </label>)}</div>;
}
type Item = { id: string; [field: string]: any };
export function BusinessAccess({ companyId, initialShopId = '' }: { companyId: string; initialShopId?: string }) {
  const [accounts, setAccounts] = useState<Item[]>([]), [stores, setStores] = useState<Item[]>([]), [agencies, setAgencies] = useState<Item[]>([]);
  const [restaurants, setRestaurants] = useState<Item[]>([]), [companyName, setCompanyName] = useState('');
  const [ownerUid, setOwnerUid] = useState(''), [shopId, setShopId] = useState(initialShopId), [agencyId, setAgencyId] = useState(''), [restaurantId, setRestaurantId] = useState('');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  const [confirmedOwner, setConfirmedOwner] = useState(false), [form, setForm] = useState(emptyStore), [requestId, setRequestId] = useState('');
  const load = useCallback(async () => {
    const company = doc(db_client, 'empresas', companyId);
    const [a, s, agenciesSnap, c] = await Promise.all([
      getDocs(query(collection(db_client, 'accounts/empresas/account_empresa'), where('referenceProfile', '==', company))),
      getDocs(collection(company, 'comercios')), getDocs(collection(db_client, 'empresas_agencia')), getDoc(company)]);
    setAccounts(a.docs.map(d => ({ ...d.data(), id: d.id }))); setStores(s.docs.map(d => ({ ...d.data(), id: d.id })));
    setAgencies(agenciesSnap.docs.map(d => ({ ...d.data(), id: d.id }))); setCompanyName(c.data()?.contentProfile?.nameComercial || companyId);
  }, [companyId]);
  useEffect(() => { setOwnerUid(''); setShopId(initialShopId); setAgencyId(''); setRestaurantId(''); setConfirmedOwner(false); setMessage(''); setError(''); setRequestId('');
    load().catch(e => setError(errorMessage(e))); }, [load, initialShopId]);
  useEffect(() => {
    let current = true; setRestaurants([]); setRestaurantId('');
    if (agencyId) getDocs(collection(db_client, 'empresas_agencia', agencyId, 'agencia_empresas')).then(s => {
      if (current) setRestaurants(s.docs.map(d => ({ ...d.data(), id: d.id })));
    }).catch(e => { if (current) setError(errorMessage(e)); });
    return () => { current = false; };
  }, [agencyId]);
  const owner = accounts.find(a => a.id === ownerUid), store = stores.find(s => s.id === shopId);
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); await load(); } catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
  }
  async function createStore(event: FormEvent) {
    event.preventDefault(); const key = requestId || (stores.length === 0 ? 'first-store' : crypto.randomUUID()); setRequestId(key);
    await run(async () => { const result = await businessCall('adminCreateBusinessStore', { companyId, requestId: key, ...storePayload(form) });
      setMessage(`Local creado: ${result.shopId}. VeryGo pendiente de revisión.`); setForm(emptyStore); setRequestId(''); });
  }
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Accesos de {companyName}</h1><p>Empresa: <span className="font-mono">{companyId}</span></p></div>
      <button className="btn btn-sm" disabled={busy} onClick={() => run(async () => { setMessage('Datos actualizados desde el servidor.'); })}>Actualizar</button></div>
    {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-800 break-all">{error}</p>}
    {message && <p role="status" className="rounded-xl bg-green-50 p-4 text-green-800 break-all">{message}</p>}
    <section className="rounded-xl border bg-white p-5 space-y-4"><h2 className="text-lg font-bold">Habilitar Rangers Delivery al dueño existente</h2>
      <p>Conserva su cuenta general y contraseña. Puede operar sin restaurante de agencia vinculado.</p>
      <select className="select select-bordered w-full" disabled={busy} value={ownerUid} onChange={e => { setOwnerUid(e.target.value); setConfirmedOwner(false); }}>
        <option value="">Selecciona una cuenta empresarial asignada</option>{accounts.map(a => <option key={a.id} value={a.id}>{a.email || a.username || a.id} · {a.status === true ? 'Activa' : 'Inactiva'} · {a.createdBy ? 'Equipo' : 'Cuenta original'}</option>)}
      </select>
      {owner && <div className="rounded-lg bg-slate-50 p-3 break-all"><p>UID: {owner.id}</p><p>Correo: {owner.email || 'No registrado'}</p><p>Alcance: {owner.referenceProfile?.path}</p><p>Acceso móvil: {owner.mobileAccess?.enabled === true ? 'Habilitado' : 'Deshabilitado'}</p>
        {owner.status !== true && <p className="text-red-700">Cuenta inactiva: resuelve administrativamente el motivo antes de habilitar móvil.</p>}</div>}
      <label className="flex items-start gap-2"><input type="checkbox" className="checkbox" disabled={busy} checked={confirmedOwner} onChange={e => setConfirmedOwner(e.target.checked)} />Verifiqué que es el dueño original de esta empresa y que conserva su referencia general.</label>
      <button className="btn btn-primary" disabled={busy || !owner || owner.status !== true || !confirmedOwner || !!owner.createdBy} onClick={() => run(async () => {
        await businessCall('enableBusinessOwnerMobileAccess', { companyId, ownerUid, confirmOriginalOwner: true }); setMessage('Acceso móvil habilitado. Se conservaron los demás campos de la cuenta.');
      })}>Habilitar Rangers Delivery al dueño</button>
    </section>
    <section className="rounded-xl border bg-white p-5 space-y-4"><h2 className="text-lg font-bold">Vincular restaurante de agencia</h2>
      <p>La afiliación del restaurante es opcional y se valida por local. La agencia logística se configura por separado.</p>
      <select className="select select-bordered w-full" disabled={busy} value={shopId} onChange={e => setShopId(e.target.value)}><option value="">Selecciona local</option>{stores.map(s => <option key={s.id} value={s.id}>{s.nombre || s.nickName || s.id} · {s.empresa_agencia_ref ? s.agencyDisplayName || 'Agencia vinculada' : 'Sin agencia'} · VeryGo {s.veryGo?.status || 'legado'}</option>)}</select>
      {store && <p className="font-mono text-xs break-all">Vínculo actual: {store.empresa_agencia_ref?.path || 'Sin agencia'}</p>}
      <div className="grid gap-3 md:grid-cols-2"><select className="select select-bordered" disabled={busy} value={agencyId} onChange={e => setAgencyId(e.target.value)}><option value="">Selecciona agencia</option>{agencies.map(a => <option key={a.id} value={a.id}>{a.nombre || a.id}</option>)}</select>
        <select className="select select-bordered" disabled={busy || !agencyId} value={restaurantId} onChange={e => setRestaurantId(e.target.value)}><option value="">Selecciona restaurante existente</option>{restaurants.map(r => <option key={r.id} value={r.id}>{r.nombre || r.id} · {r.id}</option>)}</select></div>
      {shopId && restaurantId && <div className="rounded-lg bg-slate-50 p-3 font-mono text-xs break-all"><p>empresas/{companyId}/comercios/{shopId}</p><p>empresas_agencia/{agencyId}/agencia_empresas/{restaurantId}</p><p>Enlace inverso actual: {restaurants.find(r => r.id === restaurantId)?.comercio_ref?.path || 'Sin vínculo'}</p></div>}
      <button className="btn btn-primary" disabled={busy || !shopId || !restaurantId} onClick={() => run(async () => { await businessCall('linkBusinessAgencyRestaurant', { companyId, shopId, agencyId, restaurantId }); setMessage('Ambos vínculos verificados y guardados.'); })}>Confirmar vínculo de este local</button>
      {store?.empresa_agencia_ref && <button className="btn btn-outline ml-2" disabled={busy} onClick={() => run(async () => { await businessCall('unlinkBusinessAgencyRestaurant', { companyId, shopId }); setMessage('Local sin agencia. Se conservaron el restaurante y su historial.'); })}>Desvincular restaurante de este local</button>}
    </section>
    {shopId && <CotizadorProControl key={`${companyId}/${shopId}`} companyId={companyId} shopId={shopId} />}
    <section className="rounded-xl border bg-white p-5 space-y-4"><h2 className="text-lg font-bold">Crear {stores.length ? 'otra sucursal' : 'local inicial'}</h2>
      <p>El local quedará pendiente, cerrado y sin publicar. Completa sector, catálogo y cobertura en el portal antes de activar VeryGo.</p>
      <form onSubmit={createStore} className="space-y-4"><StoreFormFields value={form} onChange={setForm} disabled={busy} /><button className="btn btn-primary" disabled={busy}>{busy ? 'Procesando…' : 'Crear local'}</button></form>
    </section>
    <Link href={`/empresas/${companyId}/tiendas`}><a className="link">Volver a tiendas y reemplazo de accesos</a></Link>
  </div>;
}
