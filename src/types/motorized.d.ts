import { DocumentReference, GeoPoint, Timestamp } from 'firebase/firestore';

interface Points {
  cantidad: number;
  create_at: Timestamp;
  create_by: DocumentReference;
  detalle: string;
}

interface Medal {
  fecha_registro: Timestamp;
  image: string;
  reference: DocumentReference;
}

export interface RangerSupportEligibility {
  totalDeliveries?: number;
  totalReportValue?: number;
  baseAmount?: number;
  percentage?: number;
  periodStart?: Timestamp | Date | null;
  periodEnd?: Timestamp | Date | null;
  calculatedAt?: Timestamp | Date | null;
  calculatedByUid?: string | null;
  calculatedByName?: string | null;
}

export interface RangerSupport {
  activeRequestRef?: DocumentReference | null;
  status?: string | null;
  updatedAt?: Timestamp | Date | null;
  availableAmount?: number;
  eligibility?: RangerSupportEligibility | null;
}

export interface Motorized {
  activo: boolean;
  address: {
    label: null;
    location: GeoPoint;
    name: string;
  };
  city: {
    admin: string;
    countryCode: string;
    locality: string;
    subadmin: string;
  };
  fcm: string;
  id: string;
  historial_puntos: Points[];
  medallas: Medal[];
  movilidad: {
    color: string;
    expiracionBrevete: string;
    expiracionSoat: string;
    marca: string;
    placa: string;
  };
  phone: string;
  porcentaje: number;
  profile: {
    dni: string;
    img: string;
    lastName: string;
    name: string;
  };
  puntos_acumulados: number;
  puntos_permanentes: number;
  ranking_agencia: DocumentReference;
  ranking_imagen_agencia: string;
  ref_temporada: DocumentReference;
  reference_agencia: DocumentReference;
  reference_fase: DocumentReference;
  reference_master: DocumentReference;
  status: string;
  support?: RangerSupport | null;
  timeUp: Timestamp;
  timeUpdate: Timestamp;
  updated_at?: Timestamp;
  tipo_ranger: string;
}
