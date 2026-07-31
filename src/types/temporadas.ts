import { DocumentReference, Timestamp } from 'firebase/firestore';

export interface MusicTemporada {
  nombre: string;
  url: string;
  storagePath?: string;
}

export interface TemporadaRanking {
  id?: string;
  banner: string;
  detalle: string;
  estado: boolean;
  fecha_registro?: Timestamp;
  imagen_insignia: string;
  nombre: string;
  nombre_insignia: string;
  imagen_top: string;
  music: MusicTemporada[];
}

export interface TemporadaPremio {
  id?: string;
  detalle: string;
  thisRef?: DocumentReference;
  imagen: string;
  nombre: string;
  precio: number;
  stock: number;
  puesto: number;
  estado: boolean;
}

export interface TemporadaParticipante {
  id?: string;
  estado: boolean;
  img_ranking: string;
  nombre: string;
  imagen_ranger: string;
  puntos: number;
  ref_ranger: DocumentReference;
  intentos_game: number;
  bloqueo: boolean;
  publi: number;
}