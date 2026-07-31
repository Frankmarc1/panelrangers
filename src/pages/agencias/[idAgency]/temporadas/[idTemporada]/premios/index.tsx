import { FormEvent, useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';

import { db_client } from '../../../../../../firebase/client';
import { Dashboard } from '../../../../../../layout/Dashboard/Dashboard';
import { TemporadaPremio } from '../../../../../../types/temporadas';

function safeFileName(file: File) {
  const extension = file.name.split('.').pop() ?? 'file';
  return `${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
}

async function uploadImage(file: File, path: string) {
  const storage = getStorage();
  const fileRef = ref(storage, `${path}/${safeFileName(file)}`);
  await uploadBytes(fileRef, file);
  return getDownloadURL(fileRef);
}

const PremiosTemporada = () => {
  const router = useRouter();

  const idAgency = Array.isArray(router.query.idAgency)
    ? router.query.idAgency[0]
    : router.query.idAgency;

  const idTemporada = Array.isArray(router.query.idTemporada)
    ? router.query.idTemporada[0]
    : router.query.idTemporada;

  const [premios, setPremios] = useState<TemporadaPremio[]>([]);
  const [saving, setSaving] = useState(false);

  const [nombre, setNombre] = useState('');
  const [detalle, setDetalle] = useState('');
  const [precio, setPrecio] = useState('');
  const [stock, setStock] = useState('');
  const [puesto, setPuesto] = useState('');
  const [estado, setEstado] = useState(true);
  const [imagenFile, setImagenFile] = useState<File | null>(null);

  useEffect(() => {
    if (!idAgency || !idTemporada) return;

    const premiosRef = collection(
      db_client,
      `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}/premios`
    );

    const q = query(premiosRef, orderBy('puesto', 'asc'));

    const unsubscribe = onSnapshot(q, (snap) => {
      const data = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<TemporadaPremio, 'id'>),
      }));

      setPremios(data);
    });

    return () => unsubscribe();
  }, [idAgency, idTemporada]);

  const resetForm = () => {
    setNombre('');
    setDetalle('');
    setPrecio('');
    setStock('');
    setPuesto('');
    setEstado(true);
    setImagenFile(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    if (!idAgency || !idTemporada) return;

    if (!nombre.trim()) return alert('Ingresa el nombre del premio.');
    if (!detalle.trim()) return alert('Ingresa el detalle del premio.');
    if (!imagenFile) return alert('Agrega una imagen del premio.');

    try {
      setSaving(true);

      const premiosRef = collection(
        db_client,
        `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}/premios`
      );

      const premioRef = doc(premiosRef);

      const imagen = await uploadImage(
        imagenFile,
        `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}/premios/${premioRef.id}`
      );

      await setDoc(premioRef, {
        detalle: detalle.trim(),
        thisRef: premioRef,
        imagen,
        nombre: nombre.trim(),
        precio: Number(precio) || 0,
        stock: Number(stock) || 0,
        puesto: Number(puesto) || 0,
        estado,
      });

      resetForm();
    } catch (error) {
      console.error(error);
      alert('No se pudo guardar el premio.');
    } finally {
      setSaving(false);
    }
  };

  const toggleEstado = async (premio: TemporadaPremio) => {
    if (!idAgency || !idTemporada || !premio.id) return;

    await updateDoc(
      doc(
        db_client,
        `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}/premios/${premio.id}`
      ),
      {
        estado: !premio.estado,
      }
    );
  };

  const removePremio = async (premio: TemporadaPremio) => {
    if (!idAgency || !idTemporada || !premio.id) return;

    const ok = confirm(`¿Eliminar premio "${premio.nombre}"?`);
    if (!ok) return;

    await deleteDoc(
      doc(
        db_client,
        `empresas_agencia/${idAgency}/temporadas_ranking/${idTemporada}/premios/${premio.id}`
      )
    );
  };

  return (
    <Dashboard>
      <div className='mx-4 grid grid-cols-3 gap-4'>
        <div className='card bg-white border col-span-1'>
          <div className='card-header border-b px-4 py-2'>
            <h3 className='font-bold'>Agregar Premio</h3>
          </div>

          <form onSubmit={handleSubmit} className='card-body grid gap-3'>
            <input
              type='text'
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className='rounded-lg border px-3 py-2'
              placeholder='Nombre'
            />

            <textarea
              value={detalle}
              onChange={(e) => setDetalle(e.target.value)}
              className='rounded-lg border px-3 py-2'
              placeholder='Detalle'
              rows={4}
            />

            <div className='grid grid-cols-3 gap-2'>
              <input
                type='number'
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                className='rounded-lg border px-3 py-2'
                placeholder='Precio'
              />

              <input
                type='number'
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className='rounded-lg border px-3 py-2'
                placeholder='Stock'
              />

              <input
                type='number'
                value={puesto}
                onChange={(e) => setPuesto(e.target.value)}
                className='rounded-lg border px-3 py-2'
                placeholder='Puesto'
              />
            </div>

            <input
              type='file'
              accept='image/*'
              onChange={(e) => setImagenFile(e.target.files?.[0] ?? null)}
              className='rounded-lg border px-3 py-2'
            />

            <label className='flex items-center gap-2 text-sm'>
              <input
                type='checkbox'
                checked={estado}
                onChange={(e) => setEstado(e.target.checked)}
              />
              Premio activo
            </label>

            <button type='submit' disabled={saving} className='btn btn-primary'>
              {saving ? 'Guardando...' : 'Guardar Premio'}
            </button>
          </form>
        </div>

        <div className='card bg-white border col-span-2'>
          <div className='card-header border-b px-4 py-2'>
            <h3 className='font-bold'>Premios de la Temporada</h3>
          </div>

          <div className='card-body overflow-auto'>
            <table className='w-full text-sm'>
              <thead>
                <tr className='border-b text-left'>
                  <th className='p-2'>Imagen</th>
                  <th className='p-2'>Premio</th>
                  <th className='p-2'>Puesto</th>
                  <th className='p-2'>Stock</th>
                  <th className='p-2'>Estado</th>
                  <th className='p-2'>Acciones</th>
                </tr>
              </thead>

              <tbody>
                {premios.map((premio) => (
                  <tr key={premio.id} className='border-b'>
                    <td className='p-2'>
                      {premio.imagen ? (
                        <img
                          src={premio.imagen}
                          alt={premio.nombre}
                          className='h-12 w-12 rounded object-cover border'
                        />
                      ) : (
                        '-'
                      )}
                    </td>

                    <td className='p-2'>
                      <p className='font-semibold'>{premio.nombre}</p>
                      <p className='text-xs text-gray-500'>{premio.detalle}</p>
                    </td>

                    <td className='p-2'>{premio.puesto}</td>
                    <td className='p-2'>{premio.stock}</td>

                    <td className='p-2'>
                      <span
                        className={`rounded-full px-2 py-1 text-xs ${
                          premio.estado
                            ? 'bg-green-100 text-green-700'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {premio.estado ? 'Activo' : 'Inactivo'}
                      </span>
                    </td>

                    <td className='p-2'>
                      <div className='flex gap-2'>
                        <button
                          type='button'
                          onClick={() => toggleEstado(premio)}
                          className='btn btn-xs btn-warning'
                        >
                          {premio.estado ? 'Desactivar' : 'Activar'}
                        </button>

                        <button
                          type='button'
                          onClick={() => removePremio(premio)}
                          className='btn btn-xs btn-error'
                        >
                          Eliminar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {premios.length === 0 && (
                  <tr>
                    <td colSpan={6} className='p-4 text-center text-gray-400'>
                      Aún no hay premios registrados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </Dashboard>
  );
};

export default PremiosTemporada;