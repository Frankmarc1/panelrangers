import { getFunctions, httpsCallable } from 'firebase/functions';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import toast from 'react-hot-toast';
import { db_client, storage_client } from '../../../firebase/client';
import type { MotorizedFields } from '../../../pages/motorizados/[idMotorized]/editar';
import type { Motorized } from '../../../types/motorized';

export const editMotorized = async (motorized: MotorizedFields, initialValues: Motorized) => {
  try {
    if (!initialValues.id) {
      toast.error('No se encontró el ID del motorizado.');
      return;
    }
    const operationId = crypto.randomUUID();
    let photo = initialValues.profile?.img ?? '';
    if (motorized.photo?.[0]) {
      // A failed metadata transaction leaves the previous photograph intact.
      const photoRef = ref(storage_client, `users_motorizados/${initialValues.id}/fotos/${operationId}`);
      await uploadBytes(photoRef, motorized.photo[0]);
      photo = await getDownloadURL(photoRef);
    }
    const update = httpsCallable(getFunctions(db_client.app, 'us-central1'), 'updateRangerAcademyConfiguration');
    await update({
      uid: initialValues.id,
      operationId,
      agencyId: motorized.agency || null,
      phaseId: motorized.phase || null,
      percentage: Number(motorized.percent || 0),
      contractType: motorized.type_contract,
      phone: motorized.phone.trim(),
      recordEditorAsMaster: true,
      profilePatch: {
        dni: motorized.dni.trim(),
        lastName: motorized.lastName.toUpperCase().trim(),
        name: motorized.name.toUpperCase().trim(),
        img: photo,
      },
      mobilityPatch: {
        color: motorized.color.trim(),
        expiracionBrevete: motorized.date_exp_license,
        expiracionSoat: motorized.date_exp_soat,
        marca: motorized.brand.trim(),
        placa: motorized.license_plate.trim(),
      },
    });
    toast.success('Actualizado correctamente.');
  } catch (error) {
    toast.error(error instanceof Error ? error.message : 'No se pudo actualizar la configuración.');
  }
};
