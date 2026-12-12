import { DocumentReference, GeoPoint, Timestamp } from 'firebase/firestore';

export interface Commerce {
  abierto: boolean;
  address: {
    address: string;
    location: GeoPoint;
  };
  areas?: Area[];
  banner: string;
  bannerHome: string;
  city: {
    admin: string;
    countryCode: string;
    locality: string;
    subadmin: string;
  };
  daysAtention?: DaysAtention;
  id: string;
  idSectorEconomico: string;
  logo: string;
  nickName: string;
  nombre: string;
  phone: string;
  referenceEmpresa: DocumentReference;
  empresa_agencia_ref?: DocumentReference;
  agencyDisplayName?: string;
  veryGo?: { status: 'pending' | 'active'; activatedBy?: string; activatedAt?: Timestamp };
  referenceAgencia?: DocumentReference;
  agencyId?: string;
  agencyName?: string;
  agencyAssignedAt?: Timestamp;
  agencyAssignedBySource?: 'RANGERS_PANEL' | 'RANGERS_ADMIN';
  score: number;
  sectorEconomico: DocumentReference;
  status: boolean;
  timeUp: Timestamp;
  typeBussines: 'ALIADO' | 'COLABORADOR';
  views?: number;
  cotizadorIlimitadoHabilitado?: boolean;
  cotizadorConsultasSinEntrega?: number;
  cotizadorBloqueado?: boolean;
  cotizadorUltimaConsultaAt?: Timestamp;
  cotizadorActivadoAt?: Timestamp;
  cotizadorActivadoPorUid?: string;
  pagosAcumuladosHabilitado?: boolean;
  pagosAcumuladosSolicitudEstado?: 'PENDIENTE' | 'APROBADO' | 'RECHAZADO' | 'INACTIVO' | string;
  pagosAcumuladosSolicitadoAt?: Timestamp;
  pagosAcumuladosSolicitadoPorUid?: string;
  pagosAcumuladosSolicitadoPorNombre?: string;
  pagosAcumuladosActualizadoAt?: Timestamp;
  pagosAcumuladosActualizadoPorUid?: string;
  pagosAcumuladosActualizadoPorNombre?: string;
  pagosAcumuladosMotivoRechazo?: string | null;
}
  

