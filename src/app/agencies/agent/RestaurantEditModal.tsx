import { FormEvent, useEffect, useRef, useState } from 'react';
import Modal from 'react-modal';
import { collection, doc, getDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { FiAlertTriangle, FiCamera, FiCheck, FiMapPin, FiSave, FiTrash2, FiX } from 'react-icons/fi';
import toast from 'react-hot-toast';
import { db_client, storage_client } from '../../../firebase/client';
import { businessCall, errorMessage } from '../../business/access/BusinessAccess';
import { RestaurantLocationPicker, RestaurantPoint } from './RestaurantLocationPicker';
import { SquareImageCropper } from './SquareImageCropper';

export function RestaurantEditModal({ agencyId, restaurantId: existingId, onClose, onCreated }: { agencyId: string; restaurantId?: string; onClose: () => void; onCreated?: () => void }) {
  const creating = !existingId;
  const [restaurantId] = useState(() => existingId || doc(collection(db_client, 'empresas_agencia', agencyId, 'agencia_empresas')).id);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [name, setName] = useState(''), [address, setAddress] = useState(''), [logo, setLogo] = useState('');
  const [active, setActive] = useState(creating), [deleted, setDeleted] = useState(false), [linked, setLinked] = useState(false);
  const [point, setPoint] = useState<RestaurantPoint | null>(null), [version, setVersion] = useState<number | null>(null);
  const [file, setFile] = useState<File | null>(null), [preview, setPreview] = useState(''), [confirmDelete, setConfirmDelete] = useState(false);
  const [cropSource, setCropSource] = useState<File | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const savedUpload = useRef<{ file: File; url: string }>();
  useEffect(() => {
    if (creating) { setLoading(false); return; }
    let current = true;
    getDoc(doc(db_client, 'empresas_agencia', agencyId, 'agencia_empresas', restaurantId)).then(s => {
      if (!s.exists()) throw new Error('El restaurante ya no existe.');
      if (!current) return;
      const data = s.data(), location = data.address?.location || data.location;
      setName(data.nombre || ''); setAddress(data.direccion || data.address?.address || ''); setLogo(data.logo || '');
      setActive(data.estado === true); setDeleted(data.eliminado === true); setLinked(!!data.comercio_ref);
      setPoint(typeof location?.latitude === 'number' && typeof location?.longitude === 'number' ? { lat: location.latitude, lng: location.longitude } : null);
      setVersion(data.updatedAt?.toMillis?.() || null); setLoading(false);
    }).catch(e => { if (current) { setError(errorMessage(e)); setLoading(false); } });
    return () => { current = false; };
  }, [agencyId, restaurantId, creating]);
  useEffect(() => {
    if (!file) { setPreview(logo); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file, logo]);
  function chooseImage(image?: File) {
    if (!image) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(image.type) || image.size > 3 * 1024 * 1024) {
      setError('Selecciona una imagen JPG, PNG o WebP de hasta 3 MB.'); return;
    }
    setError(''); setCropSource(image);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    if (cropSource) { setError('Confirma primero el recorte cuadrado de la imagen.'); return; }
    if (!file && !logo.trim()) { setError('La imagen del restaurante es obligatoria. Selecciona una y confirma su recorte cuadrado.'); return; }
    if (creating && !point) { setError('Selecciona la ubicación real del restaurante en Google Maps antes de crearlo.'); return; }
    setBusy(true); setError('');
    let uploaded: ReturnType<typeof ref> | undefined;
    try {
      let imageUrl = logo;
      if (file && savedUpload.current?.file === file) imageUrl = savedUpload.current.url;
      else if (file) {
        uploaded = ref(storage_client, `agencias/${agencyId}/restaurantes/${restaurantId}/${crypto.randomUUID()}`);
        await uploadBytes(uploaded, file, { contentType: file.type }); imageUrl = await getDownloadURL(uploaded);
        savedUpload.current = { file, url: imageUrl };
      }
      await businessCall(creating ? 'createAgencyRestaurant' : 'updateAgencyRestaurant', { agencyId, restaurantId, action: 'save', name, address, logo: imageUrl, active,
        location: point ? { latitude: point.lat, longitude: point.lng } : null, expectedUpdatedAt: version });
      toast.success(creating ? 'Restaurante creado en la agencia' : 'Datos del restaurante guardados');
      if (creating) onCreated?.();
      onClose();
    } catch (e) {
      if (uploaded && ['functions/permission-denied', 'functions/unauthenticated', 'functions/invalid-argument', 'functions/aborted', 'functions/failed-precondition'].includes((e as any)?.code)) { await deleteObject(uploaded).catch(() => undefined); savedUpload.current = undefined; }
      setError(errorMessage(e)); setBusy(false);
    }
  }
  async function remove() {
    setBusy(true); setError('');
    try {
      await businessCall('updateAgencyRestaurant', { agencyId, restaurantId, action: 'delete', expectedUpdatedAt: version });
      toast.success('Restaurante marcado como eliminado'); onClose();
    } catch (e) { setError(errorMessage(e)); setBusy(false); }
  }
  const fieldClass = 'mt-2 w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 disabled:bg-slate-50';
  return <Modal isOpen bodyOpenClassName="overflow-hidden" appElement={typeof document !== 'undefined' ? document.getElementById('__next')! : undefined}
    onRequestClose={() => !busy && onClose()} shouldCloseOnOverlayClick={!busy} shouldCloseOnEsc={!busy}
    contentLabel={creating ? 'Agregar restaurante' : 'Datos del restaurante'} aria={{ labelledby: 'restaurant-dialog-title' }}
    style={{ overlay: { zIndex: 100, backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 },
      content: { position: 'relative', inset: 'auto', padding: 0, border: 'none', borderRadius: 24, maxWidth: 960, width: '100%', maxHeight: '92vh', overflow: 'auto', boxShadow: '0 24px 80px rgba(15,23,42,.3)' } }}>
    <form onSubmit={save} className="bg-white text-slate-800">
      <header className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-slate-100 bg-white px-6 py-5 sm:px-8">
        <div><p className="mb-1 text-xs font-bold uppercase tracking-widest text-indigo-600">Restaurante de agencia</p><h2 id="restaurant-dialog-title" className="text-2xl font-bold">{creating ? 'Agregar restaurante' : 'Datos del restaurante'}</h2><p className="mt-1 text-sm text-slate-500">{creating ? 'Registra sus datos y marca el lugar exacto. Luego podrás vincularlo con un comercio de empresa.' : 'Revisa y actualiza la información registrada.'}</p></div>
        <button type="button" aria-label="Cerrar datos del restaurante" disabled={busy} onClick={onClose} className="rounded-full bg-slate-100 p-2.5 text-slate-500 hover:bg-slate-200 focus:ring-2 focus:ring-indigo-500"><FiX size={20} /></button>
      </header>
      <div className="space-y-6 px-6 py-6 sm:px-8">
        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
        {loading ? <p role="status" className="py-12 text-center text-slate-500">Cargando datos registrados…</p> : <>
          {deleted && <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">Este restaurante está eliminado. Al guardar sus datos se restaurará con el estado que selecciones.</p>}
          <fieldset disabled={busy} className="grid gap-6 md:grid-cols-[220px_1fr]">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 text-center">
              <div className="mx-auto flex h-32 w-32 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-white">
                {preview ? <img src={preview} alt="Imagen del restaurante" className="h-full w-full object-cover" /> : <FiCamera size={36} className="text-slate-300" />}
              </div>
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" aria-label="Seleccionar imagen del restaurante" onChange={e => { chooseImage(e.target.files?.[0]); e.target.value = ''; }} />
              <button type="button" onClick={() => fileInput.current?.click()} className="mt-4 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold hover:border-indigo-400"><FiCamera /> {creating && !preview ? 'Agregar imagen' : 'Cambiar imagen'}</button>
              <p className="mt-2 text-xs text-slate-500">Obligatoria · Recorte cuadrado<br />JPG, PNG o WebP · Máx. 3 MB</p>
            </div>
            <div className="space-y-5">
              <label className="block text-sm font-semibold">Nombre comercial<input required maxLength={160} value={name} onChange={e => setName(e.target.value)} className={fieldClass} placeholder="Nombre del restaurante" /></label>
              <label className="block text-sm font-semibold">Dirección<input required maxLength={300} value={address} onChange={e => setAddress(e.target.value)} className={fieldClass} placeholder="Avenida, número, distrito y ciudad" /></label>
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-slate-200 p-4"><span><span className="block text-sm font-semibold">Restaurante activo</span><span className="mt-1 block text-xs text-slate-500">{active ? 'Habilitado en la agencia' : 'Inactivo en la agencia'}</span></span><input type="checkbox" role="switch" checked={active} onChange={e => setActive(e.target.checked)} className="toggle toggle-primary" /></label>
            </div>
          </fieldset>
          {cropSource && <SquareImageCropper source={cropSource} onConfirm={image => { setFile(image); setCropSource(null); savedUpload.current = undefined; setError(''); }} onCancel={() => setCropSource(null)} />}
          <section className="rounded-2xl border border-slate-200 p-4 sm:p-5"><h3 className="mb-1 flex items-center gap-2 font-bold"><FiMapPin className="text-indigo-600" /> Ubicación en el mapa</h3><p className="mb-4 text-sm text-slate-500">Busca la dirección y ajusta el marcador hasta el lugar exacto.</p>
            <RestaurantLocationPicker value={point} address={address} onChange={setPoint} disabled={busy} />
            {linked && <p className="mt-3 rounded-lg bg-indigo-50 p-3 text-xs text-indigo-800">Los cambios se aplican a este restaurante de la agencia. El comercio vinculado conserva sus datos y cobertura.</p>}
          </section>
          {!creating && <section className="rounded-2xl border border-red-100 bg-red-50/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="text-sm font-bold text-red-900">Eliminar restaurante</h3><p className="mt-1 text-xs text-red-800">Se conservarán los pedidos, puntos, temporadas y vínculos existentes.</p></div><button type="button" disabled={busy || deleted} onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-40"><FiTrash2 /> Eliminar</button></div>
            {confirmDelete && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-white p-4"><p className="flex items-center gap-2 text-sm font-semibold text-red-900"><FiAlertTriangle /> ¿Eliminar «{name}» de la operación de la agencia?</p><p className="mt-2 text-xs text-slate-600">Se marcará como eliminado. Podrás restaurarlo desde este formulario.</p><div className="mt-3 flex gap-3"><button type="button" disabled={busy} onClick={remove} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Sí, eliminar restaurante</button><button type="button" disabled={busy} onClick={() => setConfirmDelete(false)} className="rounded-lg border px-4 py-2 text-sm">Cancelar</button></div></div>}
          </section>}
        </>}
      </div>
      <footer className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-white px-6 py-4 sm:px-8"><span className="flex items-center gap-1.5 text-xs text-slate-500"><FiCheck />{creating ? 'Nombre, imagen, dirección y ubicación obligatorios' : 'Cambios protegidos por permisos de administrador'}</span><div className="flex gap-3"><button type="button" disabled={busy} onClick={onClose} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold">Cancelar</button><button type="submit" disabled={busy || loading || confirmDelete || !!cropSource} className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"><FiSave />{busy ? 'Guardando…' : creating ? 'Crear restaurante' : 'Guardar cambios'}</button></div></footer>
    </form>
  </Modal>;
}
