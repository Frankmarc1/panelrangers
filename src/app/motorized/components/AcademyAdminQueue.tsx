import React, { useState } from 'react';
import { academyCall } from './AcademyAdminPanel';

const categories = { GENERAL_PENDING: 'Capacitación general pendiente', NO_BAG: 'Sin mochila', EVIDENCE_PENDING: 'Evidencias pendientes', OBSERVED: 'Observados o rechazados', QUALIFIED: 'Ranger apto', AGENCY_INTERESTED: 'Interesados en agencia', AGENCY_IN_PROGRESS: 'Capacitación de agencia en curso', AGENCY_PASSED: 'Evaluación de agencia aprobada', WAITING_FOR_AGENCY: 'Pendiente de vinculación' };
const shifts = { MORNING: 'Mañana · 10:00–14:00', MIDDAY: 'Mediodía · 11:00–15:00', AFTERNOON: 'Tarde · 16:00–20:00', EVENING: 'Tarde-noche · 17:00–21:00', NIGHT: 'Noche · 18:00 en adelante' };
export function AcademyAdminQueue({ onSelect }: { onSelect: (uid: string) => void }) {
  const [category, setCategory] = useState('GENERAL_PENDING');
  const [city, setCity] = useState('');
  const [shiftId, setShiftId] = useState('');
  const [availability, setAvailability] = useState('');
  const [items, setItems] = useState<Record<string, any>[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [applied, setApplied] = useState({ category, city, shiftId, availability });
  const load = async (after: string | null = null) => {
    if (busy) return;
    setBusy(true); setError(''); setSearched(true);
    const filters = after ? applied : { category, city: city.trim(), shiftId, availability };
    try {
      const page = await academyCall('listRangerAcademyCandidates', { ...filters, after, limit: 20 });
      setApplied(filters); setItems(current => after ? [...current, ...page.items] : page.items); setCursor(page.nextCursor);
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo consultar.'); }
    finally { setBusy(false); }
  };
  return <section className="my-5 rounded-xl border p-4"><h2 className="mb-3 text-xl font-bold">Validación y capacitación Ranger</h2>
    <form className="grid gap-3 md:grid-cols-4" onSubmit={event => { event.preventDefault(); void load(); }}>
      <label>Estado<select className="w-full rounded border p-2" value={category} onChange={e => setCategory(e.target.value)}>{Object.entries(categories).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Ciudad o distrito<input className="w-full rounded border p-2" value={city} maxLength={100} onChange={e => setCity(e.target.value)} /></label>
      <label>Turno<select className="w-full rounded border p-2" value={shiftId} onChange={e => setShiftId(e.target.value)}><option value="">Todos</option>{Object.entries(shifts).map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
      <label>Disponibilidad<select className="w-full rounded border p-2" value={availability} onChange={e => setAvailability(e.target.value)}><option value="">Sin filtrar</option><option value="AVAILABLE">Disponible</option><option value="LAST_SLOTS">Últimos cupos</option><option value="FULL">Sin cupos</option><option value="PENDING_CONFIRMATION">Sujeto a confirmación</option></select></label>
      <button disabled={busy} className="rounded bg-emerald-800 p-2 text-white disabled:opacity-50">Aplicar filtros</button>
    </form>
    <p className="my-3 text-sm text-slate-600">Se revisan hasta 20 registros por página. Si una página no contiene coincidencias, puedes continuar. Disponibilidad usa el turno elegido o el solicitado por cada Ranger.</p>
    {busy && <p role="status">Consultando…</p>}{error && <p role="alert" className="text-red-700">{error}</p>}
    {searched && !busy && !error && !items.length && <p>No hay coincidencias en las páginas consultadas.</p>}
    {items.map(item => <article key={item.uid} className="my-2 rounded border p-3"><strong>{item.profile?.name || item.uid}</strong><p>{item.profile?.phone || ''} · {item.profile?.city?.locality || ''} · {item.profile?.mobility?.tipo || ''} · {item.profile?.mobility?.placa || ''}</p><p>General: {item.onboarding?.completedLessons || 0}/13 · Agencia: {item.agencyOnboarding?.completedLessons || 0}/7 · {shifts[item.agencyOnboarding?.selectedShiftId as keyof typeof shifts] || 'Sin turno'}</p><button type="button" className="mt-2 rounded border px-3 py-2 text-emerald-800" onClick={() => onSelect(item.uid)}>Revisar validación y requisitos</button></article>)}
    {cursor && <button type="button" className="mt-3 rounded border p-2" disabled={busy} onClick={() => void load(cursor)}>Consultar siguientes registros</button>}
  </section>;
}
