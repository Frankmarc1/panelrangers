import { Status, Wrapper } from '@googlemaps/react-wrapper';
import { useEffect, useRef, useState } from 'react';
import { googleMapsApiKey } from '../../../firebase/maps';

export type RestaurantPoint = { lat: number; lng: number };
type Props = { value: RestaurantPoint | null; address: string; disabled: boolean; onChange: (point: RestaurantPoint) => void };
function Picker({ value, address, disabled, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null), map = useRef<google.maps.Map>(), marker = useRef<google.maps.Marker>();
  const change = useRef(onChange), locked = useRef(disabled);
  const [error, setError] = useState(''), [searching, setSearching] = useState(false);
  change.current = onChange; locked.current = disabled;
  useEffect(() => {
    if (!host.current) return;
    // The initial view is only a map center. No point is selected/saved until a user chooses it.
    const instance = new google.maps.Map(host.current, { center: value || { lat: -5.19, lng: -80.63 }, zoom: value ? 18 : 12, streetViewControl: false });
    const pin = new google.maps.Marker({ map: instance, draggable: !disabled });
    map.current = instance; marker.current = pin;
    const click = instance.addListener('click', (event: google.maps.MapMouseEvent) => { if (!locked.current && event.latLng) change.current(event.latLng.toJSON()); });
    const drag = pin.addListener('dragend', (event: google.maps.MapMouseEvent) => { if (!locked.current && event.latLng) change.current(event.latLng.toJSON()); });
    return () => { click.remove(); drag.remove(); pin.setMap(null); marker.current = undefined; map.current = undefined; };
  }, []);
  useEffect(() => {
    marker.current?.setDraggable(!disabled);
    marker.current?.setVisible(!!value);
    if (value) { marker.current?.setPosition(value); map.current?.panTo(value); }
  }, [value, disabled]);
  async function search() {
    setSearching(true); setError('');
    try {
      const result = await new google.maps.Geocoder().geocode({ address: address.trim(), bounds: map.current?.getBounds(), region: 'PE' });
      const first = result.results[0];
      if (!first) throw new Error('No se encontró la dirección. Selecciona el lugar en el mapa.');
      if (!locked.current) { change.current(first.geometry.location.toJSON()); map.current?.fitBounds(first.geometry.viewport); }
    } catch { setError('No se pudo ubicar esa dirección. Añade distrito y ciudad o selecciona el lugar en el mapa.'); }
    finally { setSearching(false); }
  }
  return <div className="space-y-2"><button type="button" className="btn btn-sm btn-outline" disabled={disabled || searching || !address.trim()} onClick={search}>{searching ? 'Buscando…' : 'Buscar dirección en Google Maps'}</button>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    <div ref={host} className="h-80 w-full rounded-xl border" aria-label="Selecciona la ubicación del restaurante en Google Maps" />
    <p className="text-sm text-slate-600">Haz clic en el lugar exacto o arrastra el marcador. {value ? `Latitud ${value.lat.toFixed(6)} · Longitud ${value.lng.toFixed(6)}` : 'Aún no hay ubicación seleccionada.'}</p>
  </div>;
}
export function RestaurantLocationPicker(props: Props) {
  return <Wrapper apiKey={googleMapsApiKey} render={status => <p role="status">{status === Status.FAILURE ? 'No se pudo cargar Google Maps. Revisa la clave y las restricciones del dominio.' : 'Cargando Google Maps…'}</p>}><Picker {...props} /></Wrapper>;
}
