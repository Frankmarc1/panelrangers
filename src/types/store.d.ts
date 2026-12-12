import { DocumentReference, GeoPoint, Timestamp } from 'firebase/firestore';

export interface Store {
    abierto: boolean;
    banner: string;
    id: string;
    idSectorEconomico: string;
    logo: string;
    nickName?: string;
    nombre: string;
    sectorEconomico: DocumentReference;
    status: boolean;
    empresa_agencia_ref?: DocumentReference;
    agencyDisplayName?: string;
    agencyId?: string;
    agencyName?: string;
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
