import { DocumentReference, GeoPoint, Timestamp } from 'firebase/firestore';

export interface Agent {
  agencia: DocumentReference;
  direccion: string;
  estado: boolean;
  eliminado?: boolean;
  updatedAt?: Timestamp;
  fecha_registro: Timestamp;
  id: string;
  logo: string;
  nombre: string;
  reference_agencia: DocumentReference;
  comercio_ref?: DocumentReference;
  location?: GeoPoint;
  address?: { address?: string; location?: GeoPoint };
}
