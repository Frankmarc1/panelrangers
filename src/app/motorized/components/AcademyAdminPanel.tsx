import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { auth_client, db_client } from '../../../firebase/client';

type Data = Record<string, any>;
export const academyCall = async (name: string, input: Data = {}): Promise<Data> => {
  if (!auth_client.currentUser) throw new Error('Inicia sesión para consultar Academia.');
  const response = await httpsCallable(getFunctions(db_client.app, 'us-central1'), name)(input);
  return response.data as Data;
};
export const academyDate = (value: unknown): string => typeof value === 'number'
  ? new Intl.DateTimeFormat('es-PE', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' }).format(value) : 'Sin registro';
const shifts: Record<string, string> = { MORNING: 'Mañana · 10:00–14:00', MIDDAY: 'Mediodía · 11:00–15:00', AFTERNOON: 'Tarde · 16:00–20:00', EVENING: 'Tarde-noche · 17:00–21:00', NIGHT: 'Noche · 18:00 en adelante' };
const status = (value?: string) => ({ NOT_STARTED: 'Sin iniciar', NOT_SUBMITTED: 'Sin evidencia', APPROVED: 'Aprobado', OBSERVED: 'Observado', REJECTED: 'Rechazado', PENDING_REVIEW: 'Pendiente de revisión', NOT_APPLICABLE: 'No aplicable', WAITING_FOR_AGENCY: 'Esperando agencia', LINKED: 'Agencia vinculada', COMPLETED: 'Completado', ADMIN_REVIEW_PENDING: 'Revisión administrativa pendiente', IN_PROGRESS: 'En curso', EVALUATION_PENDING: 'Evaluación pendiente', TRAINING_COMPLETED: 'Capacitación completada', NOT_INTERESTED: 'Sin interés por ahora' }[value || ''] || value || 'Pendiente');
const buttonClass = 'rounded-lg border border-emerald-200 bg-white px-3 py-2 text-sm text-emerald-800 disabled:opacity-50';

export function AcademyAdminPanel({ uid }: { uid: string }) {
  const [detail, setDetail] = useState<Data | null>(null);
  const [slots, setSlots] = useState<Data[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState<{ id: string; src: string } | null>(null);
  const [agencyId, setAgencyId] = useState('');
  const [shiftId, setShiftId] = useState('MORNING');
  const [capacity, setCapacity] = useState('1');
  const [accepting, setAccepting] = useState(true);
  const [selectedSlot, setSelectedSlot] = useState('');
  const generation = useRef(0);
  const operations = useRef(new Map<string, string>());
  const load = useCallback(async () => {
    const current = ++generation.current;
    const [record, configurations] = await Promise.all([
      academyCall('getRangerAcademyAdminDetail', { uid }), academyCall('listRangerAcademySlotConfigurations', { uid }),
    ]);
    if (current === generation.current) {
      setDetail(record); setSlots(configurations.items || []);
      if (configurations.truncated) setNotice('Hay más configuraciones de las que se muestran. Refina la gestión antes de vincular.');
    }
  }, [uid]);
  useEffect(() => {
    setDetail(null); setPreview(null); setSelectedSlot(''); setError('');
    const unsubscribe = onAuthStateChanged(auth_client, user => {
      if (user) {
        setBusy(true);
        load().catch(e => setError(e.message)).finally(() => setBusy(false));
      } else { generation.current++; setDetail(null); setPreview(null); }
    });
    return () => { generation.current++; unsubscribe(); };
  }, [load]);
  const action = async (name: string, data: Data = {}, operation = false) => {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    const key = `${uid}:${name}:${JSON.stringify(data)}`;
    try {
      if (operation && !operations.current.has(key)) operations.current.set(key, crypto.randomUUID());
      await academyCall(name, { uid, ...data, ...(operation ? { operationId: operations.current.get(key) } : {}) });
      operations.current.delete(key);
      await load(); setNotice('Acción confirmada por el servidor.');
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo completar la acción.'); }
    finally { setBusy(false); }
  };
  const readEvidence = async (id: string) => {
    setBusy(true); setError('');
    try {
      const file = await academyCall('readRangerAcademyEvidence', { uid, evidenceId: id });
      if (file.mime !== 'image/jpeg' || typeof file.dataBase64 !== 'string') throw new Error('Formato de evidencia inválido.');
      setPreview({ id, src: `data:image/jpeg;base64,${file.dataBase64}` });
    } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo abrir la evidencia.'); }
    finally { setBusy(false); }
  };
  const review = (evidence: Data, decision: string) => {
    const reason = window.prompt(decision === 'APPROVED' ? 'Comentario de aprobación (opcional)' : 'Motivo y corrección solicitada');
    if (reason === null || (decision !== 'APPROVED' && !reason.trim())) return;
    void action('reviewRangerAcademyEvidence', { evidenceId: evidence.id, decision, reason: reason.trim() });
  };
  const academy = detail?.academy || {};
  const profile = detail?.profile || {};
  const reviews = academy.reviews || {};
  return <section className="my-5 rounded-xl border border-emerald-200 bg-emerald-50 p-5" aria-label="Academia Rangers">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-xl font-bold">Academia Rangers Delivery</h2>
      <button type="button" className={buttonClass} disabled={busy} onClick={() => { setBusy(true); load().catch(e => setError(e.message)).finally(() => setBusy(false)); }}>Actualizar</button>
    </div>
    {busy && <p role="status">Consultando al servidor…</p>}
    {error && <p role="alert" className="my-3 text-red-700">{error}</p>}
    {notice && <p role="status" className="my-3 text-emerald-800">{notice}</p>}
    {!detail ? <p className="my-3">Consulta disponible con una sesión administrativa autorizada.</p> : <>
      <p className="my-3">{profile.name || uid} · {profile.mobility?.tipo || 'Vehículo sin definir'} · {profile.mobility?.placa || 'Sin placa'}</p>
      <p>Fase: {profile.phaseName || (profile.phasePath?.endsWith('/05OtR0WH3NaGLA6yJhI4') ? 'Ranger apto' : 'Pendiente')} · Agencia: {profile.agencyName || (profile.agencyPath ? 'Agencia vinculada' : 'Independiente')}</p>
      <div className="my-4 grid gap-3 md:grid-cols-2">
        {[['onboarding', 'Capacitación general'], ['agencyOnboarding', 'Capacitación de agencia']].map(([key, title]) => <article key={key} className="rounded-lg bg-white p-4">
          <h3 className="font-bold">{title}</h3><p>{status(academy[key]?.status)}</p>
          <p>{academy[key]?.completedLessons?.length || 0} lecciones revisadas · contenido v{academy[key]?.contentVersion || 1}</p>
          <p>Aceptación: {academyDate(academy[key]?.acceptance?.acceptedAt)}</p>
          <p>Evaluación: {academy[key]?.evaluation ? `${academy[key].evaluation.score}/${academy[key].evaluation.total} · ${academy[key].evaluation.passed ? 'Aprobada' : 'Requiere reintento'}` : 'Pendiente'}</p>
          {key === 'agencyOnboarding' && <p>Turno: {shifts[academy[key]?.selectedShiftId] || 'Sin seleccionar'}</p>}
        </article>)}
      </div>
      <h3 className="font-bold">Requisitos y revisión</h3>
      <div className="my-3 grid gap-3 md:grid-cols-3">{[['photo', 'Fotografía'], ['equipment', 'Equipamiento'], ['administrative', 'Documentos']].map(([key, title]) => <div key={key} className="rounded-lg bg-white p-3"><strong>{title}</strong><p>{status(reviews[key]?.status)}</p><p>{reviews[key]?.reason || ''}</p></div>)}</div>
      {academy.onboarding?.equipmentAssistance?.needsAssistance && <p>El Ranger solicita orientación para conseguir una mochila. Puede seguir capacitándose.</p>}
      <div className="my-3 flex flex-wrap gap-2">
        {profile.photoUrl && <button type="button" disabled={busy} className={buttonClass} onClick={() => setPreview({ id: 'profile', src: profile.photoUrl })}>Ver foto registrada</button>}
        {[['REUSE_PROFILE_PHOTO', 'Reutilizar foto registrada revisada'], ['APPROVE_DOCUMENTS', 'Confirmar documentos revisados'], ['VERIFY_CAR_EXEMPTION', 'Validar exoneración por automóvil']].map(([actionId, label]) => <button type="button" key={actionId} disabled={busy} className={buttonClass} onClick={() => {
          if (window.confirm(`${label}. Confirma que revisaste los datos y evidencias vigentes del perfil.`)) void action('reviewRangerAcademyRequirements', { action: actionId }, true);
        }}>{label}</button>)}
      </div>
      <h3 className="font-bold">Evidencias privadas · últimas 20</h3>
      {(detail.evidence || []).map((evidence: Data) => <article key={evidence.id} className="my-3 rounded-lg bg-white p-3">
        <p>{evidence.type === 'photo' ? 'Fotografía' : 'Equipamiento'} · {status(evidence.status)} · {academyDate(evidence.submittedAt)}</p>
        <p>{evidence.reason || ''}</p>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => void readEvidence(evidence.id)}>Abrir evidencia</button>
        {reviews[evidence.type]?.evidenceId === evidence.id && <span className="ml-2 inline-flex flex-wrap gap-2">{[['APPROVED', 'Aprobar'], ['OBSERVED', 'Observar / solicitar corrección'], ['REJECTED', 'Rechazar']].map(([decision, label]) => <button type="button" key={decision} className={buttonClass} disabled={busy || preview?.id !== evidence.id} onClick={() => review(evidence, decision)}>{label}</button>)}</span>}
      </article>)}
      {preview && <div className="my-4 rounded-lg bg-white p-3"><img src={preview.src} alt="Evidencia seleccionada para revisión" className="max-h-[70vh] w-full object-contain" /><button type="button" className={buttonClass} onClick={() => setPreview(null)}>Cerrar imagen</button></div>}
      <details className="my-4"><summary>Intentos ({detail.totalAttempts || 0}) e historial reciente</summary>
        {(detail.attempts || []).map((attempt: Data) => <p key={attempt.id}>{academyDate(attempt.createdAt)} · {attempt.type === 'GENERAL_ONBOARDING' ? 'General' : 'Agencia'} · {attempt.result ? `${attempt.result.score}/${attempt.result.total}` : 'En curso'}</p>)}
        {(detail.history || []).map((item: Data) => <p key={item.id}>{academyDate(item.reviewedAt || item.createdAt)} · {item.action || item.type || 'Revisión'} · {status(item.status)} · {item.reason || ''} · {item.reviewedBy || item.actorUid || ''}</p>)}
      </details>
      <details className="my-4"><summary className="font-bold">Turnos y cupos para la ciudad del Ranger</summary>
        <p className="my-2">Configura únicamente cupos reales de una agencia activa. La capacidad incluye incorporaciones ya confirmadas.</p>
        <div className="grid gap-2 md:grid-cols-4">
          <label>Agencia (ID)<input className="w-full rounded border p-2" value={agencyId} onChange={e => setAgencyId(e.target.value)} /></label>
          <label>Turno<select className="w-full rounded border p-2" value={shiftId} onChange={e => setShiftId(e.target.value)}>{Object.entries(shifts).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
          <label>Capacidad total<input type="number" min="0" max="10000" className="w-full rounded border p-2" value={capacity} onChange={e => setCapacity(e.target.value)} /></label>
          <label><input type="checkbox" checked={accepting} onChange={e => setAccepting(e.target.checked)} /> Recibe incorporaciones</label>
        </div>
        <button type="button" className={buttonClass} disabled={busy || !agencyId.trim()} onClick={() => void action('configureRangerAcademyShift', { agencyId: agencyId.trim(), shiftId, city: profile.city || {}, capacity: Number(capacity), accepting })}>Guardar cupos reales</button>
        {slots.map(slot => <div key={slot.id} className="my-2 rounded border bg-white p-3"><p>{slot.agencyRef} · {shifts[slot.shiftId]} · {slot.used}/{slot.capacity} ocupados · {slot.accepting ? 'Recibe' : 'Cerrado'}</p><button type="button" className={buttonClass} onClick={() => { setAgencyId(String(slot.agencyRef).split('/').pop() || ''); setShiftId(slot.shiftId); setCapacity(String(slot.capacity)); setAccepting(slot.accepting === true); }}>Editar configuración</button></div>)}
      </details>
      {detail.application && <div className="my-4 rounded-lg bg-white p-4"><h3 className="font-bold">Solicitud de incorporación</h3><p>{status(detail.application.status)}</p><p>Turno: {shifts[detail.application.selectedShiftId] || 'Sin seleccionar'} · {academyDate(detail.application.requestedAt)}</p>
        {detail.application.status === 'WAITING_FOR_AGENCY' && <>
          <label>Confirmar cupo<select className="my-2 w-full rounded border p-2" value={selectedSlot} onChange={e => setSelectedSlot(e.target.value)}><option value="">Selecciona una agencia y turno disponible</option>{slots.filter(slot => slot.accepting && slot.shiftId === detail.application.selectedShiftId && slot.capacity > slot.used).map(slot => <option key={slot.id} value={slot.id}>{slot.agencyRef} · {shifts[slot.shiftId]} · {slot.capacity - slot.used} disponibles</option>)}</select></label>
          <button type="button" className={buttonClass} disabled={busy || !selectedSlot} onClick={() => { if (window.confirm('¿Confirmar la vinculación a esta agencia y ocupar el cupo seleccionado?')) void action('confirmRangerAgencyApplication', { slotId: selectedSlot }, true); }}>Confirmar incorporación</button>
        </>}
      </div>}
    </>}
  </section>;
}
