import { useEffect, useRef, useState } from 'react';
import { squareCropBounds } from './squareCrop';

export function SquareImageCropper({ source, onConfirm, onCancel }: { source: File; onConfirm: (file: File) => void; onCancel: () => void }) {
  const [image, setImage] = useState<HTMLImageElement>(), [url, setUrl] = useState('');
  const [zoom, setZoom] = useState(1), [x, setX] = useState(.5), [y, setY] = useState(.5);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const drag = useRef<{ startX: number; startY: number; x: number; y: number }>();
  useEffect(() => {
    let current = true;
    const objectUrl = URL.createObjectURL(source), loaded = new Image();
    setImage(undefined); setZoom(1); setX(.5); setY(.5); setError(''); setBusy(false);
    setUrl(objectUrl);
    loaded.onload = () => { if (current) setImage(loaded); };
    loaded.onerror = () => { if (current) setError('No se pudo abrir la imagen. Selecciona otra.'); };
    loaded.src = objectUrl;
    return () => { current = false; URL.revokeObjectURL(objectUrl); };
  }, [source]);
  const crop = image ? squareCropBounds(image.naturalWidth, image.naturalHeight, zoom, x, y) : null;
  async function confirm() {
    if (!image || !crop) return;
    setBusy(true); setError('');
    try {
      const canvas = document.createElement('canvas'); canvas.width = 640; canvas.height = 640;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error();
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, 640, 640);
      ctx.drawImage(image, crop.left, crop.top, crop.size, crop.size, 0, 0, 640, 640);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error()), 'image/jpeg', .9));
      onConfirm(new File([blob], 'restaurante-cuadrado.jpg', { type: 'image/jpeg' }));
    } catch { setError('No se pudo preparar el recorte. Intenta con otra imagen.'); setBusy(false); }
  }
  return <section aria-label="Recortar imagen del restaurante" className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5">
    <h3 className="font-bold text-slate-900">Ajusta tu imagen cuadrada</h3><p className="mt-1 text-sm text-slate-600">Arrastra la imagen para encuadrarla o usa los controles. Se guardará en formato 1:1.</p>
    {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    <div className="mt-4 grid items-start gap-5 sm:grid-cols-2">
      <div className="mx-auto aspect-square w-full max-w-xs touch-none overflow-hidden rounded-xl border-2 border-white bg-slate-900 shadow-md" style={{ cursor: 'grab' }}
        onPointerDown={e => { if (!crop || busy) return; e.currentTarget.setPointerCapture(e.pointerId); drag.current = { startX: e.clientX, startY: e.clientY, x, y }; }}
        onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}
        onPointerMove={e => {
          if (!drag.current || !image || !crop || busy) return;
          const frame = e.currentTarget.getBoundingClientRect().width;
          const overflowX = (image.naturalWidth / crop.size - 1) * frame, overflowY = (image.naturalHeight / crop.size - 1) * frame;
          if (overflowX > 0) setX(Math.max(0, Math.min(1, drag.current.x - (e.clientX - drag.current.startX) / overflowX)));
          if (overflowY > 0) setY(Math.max(0, Math.min(1, drag.current.y - (e.clientY - drag.current.startY) / overflowY)));
        }}>
        {image && crop ? <svg viewBox={`0 0 ${crop.size} ${crop.size}`} className="h-full w-full" role="img" aria-label="Vista previa del recorte cuadrado"><image href={url} x={-crop.left} y={-crop.top} width={image.naturalWidth} height={image.naturalHeight} /></svg> : <p className="p-5 text-sm text-white">Cargando imagen…</p>}
      </div>
      <fieldset disabled={!image || busy} className="space-y-5 pt-2">
        <label className="block text-sm font-semibold">Acercamiento<input type="range" min="1" max="4" step=".01" value={zoom} onChange={e => setZoom(Number(e.target.value))} className="mt-3 w-full accent-indigo-600" /></label>
        <label className="block text-sm font-semibold">Posición horizontal<input type="range" min="0" max="1" step=".01" value={x} onChange={e => setX(Number(e.target.value))} className="mt-3 w-full accent-indigo-600" /></label>
        <label className="block text-sm font-semibold">Posición vertical<input type="range" min="0" max="1" step=".01" value={y} onChange={e => setY(Number(e.target.value))} className="mt-3 w-full accent-indigo-600" /></label>
        <p className="text-xs text-slate-500">Imagen final: 640 × 640 píxeles.</p>
      </fieldset>
    </div>
    <div className="mt-5 flex justify-end gap-3"><button type="button" disabled={busy} onClick={onCancel} className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold">Cancelar recorte</button><button type="button" disabled={!image || busy} onClick={confirm} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy ? 'Preparando…' : 'Usar imagen cuadrada'}</button></div>
  </section>;
}
