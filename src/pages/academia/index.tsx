import React, { FormEvent, useEffect, useState } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { onAuthStateChanged } from 'firebase/auth';
import { AcademyAdminPanel, academyCall } from '../../app/motorized/components/AcademyAdminPanel';
import { AcademyAdminQueue } from '../../app/motorized/components/AcademyAdminQueue';
import { auth_client } from '../../firebase/client';
import { Dashboard } from '../../layout/Dashboard/Dashboard';

export default function AcademyPage() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const [uid, setUid] = useState('');
  const [status, setStatus] = useState('WAITING_FOR_AGENCY');
  const [items, setItems] = useState<Record<string, any>[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (typeof router.query.uid === 'string') { setUid(router.query.uid); setSearch(router.query.uid); } }, [router.query.uid]);
  const load = async (after: string | null = null) => {
    setBusy(true); setError('');
    try {
      const page = await academyCall('listRangerAcademyApplications', { status, after, limit: 20 });
      setItems(current => after ? [...current, ...page.items] : page.items); setCursor(page.nextCursor);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo consultar.'); }
    finally { setBusy(false); }
  };
  useEffect(() => onAuthStateChanged(auth_client, user => { if (user) void load(); else { setItems([]); setUid(''); } }), [status]);
  const select = (value: string) => { setUid(value); setSearch(value); void router.replace({ pathname: '/academia', query: { uid: value } }, undefined, { shallow: true }); };
  return <Dashboard><Head><title>Academia Rangers Delivery</title></Head><h1 className="my-4 text-2xl font-bold">Academia Rangers Delivery</h1>
    <form className="my-4 flex flex-wrap gap-2" onSubmit={(event: FormEvent) => { event.preventDefault(); if (search.trim()) select(search.trim()); }}><label>UID del Ranger<input className="ml-2 rounded border p-2" value={search} onChange={e => setSearch(e.target.value)} required maxLength={128} /></label><button className="rounded bg-emerald-800 px-4 py-2 text-white">Consultar capacitación</button></form>
    <AcademyAdminQueue onSelect={select} />
    {uid && <AcademyAdminPanel key={uid} uid={uid} />}
    <h2 className="my-3 text-xl font-bold">Solicitudes de agencia</h2>
    <select className="rounded border p-2" value={status} disabled={busy} onChange={e => setStatus(e.target.value)}><option value="WAITING_FOR_AGENCY">Pendientes de incorporación</option><option value="LINKED">Vinculadas</option></select>
    <button className="ml-2 rounded border px-3 py-2" disabled={busy} onClick={() => void load()}>Actualizar solicitudes</button>
    {error && <p role="alert" className="my-3 text-red-700">{error}</p>}
    {busy && <p role="status">Consultando…</p>}
    {!busy && !error && !items.length && <p className="my-4">No hay solicitudes en este estado.</p>}
    {items.map(item => <article className="my-3 rounded-lg border p-4" key={item.uid}><strong>{item.profile?.name || item.uid}</strong><p>{item.profile?.phone || ''} · {item.profile?.city?.locality || ''}</p><button className="mt-2 rounded border px-3 py-2" onClick={() => select(item.uid)}>Revisar solicitud y capacitación</button></article>)}
    {cursor && <button className="rounded border p-2" disabled={busy} onClick={() => void load(cursor)}>Cargar siguientes</button>}
  </Dashboard>;
}
