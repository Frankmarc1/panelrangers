import { FormEvent, useState } from 'react';
import { useRouter } from 'next/router';
import {
  collection,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { BsFillCheckCircleFill } from 'react-icons/bs';
import { RiAddLine } from 'react-icons/ri';
import { TiDelete } from 'react-icons/ti';

import styles from './../../../../../components/FirebaseDataTable/styles/index.module.css';
import { db_client } from '../../../../../firebase/client';
import { Dashboard } from '../../../../../layout/Dashboard/Dashboard';
import { MusicTemporada } from '../../../../../types/temporadas';

type MusicInput = {
  id: string;
  nombre: string;
  file: File | null;
};

function safeFileName(file: File) {
  const extension = file.name.split('.').pop() ?? 'file';
  return `${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
}

async function uploadFile(file: File, path: string) {
  const storage = getStorage();
  const fileRef = ref(storage, `${path}/${safeFileName(file)}`);
  await uploadBytes(fileRef, file);
  const url = await getDownloadURL(fileRef);

  return {
    url,
    storagePath: fileRef.fullPath,
  };
}

const TemporadaAdd = () => {
  const router = useRouter();
  const rawIdAgency = router.query.idAgency;
  const idAgency = Array.isArray(rawIdAgency) ? rawIdAgency[0] : rawIdAgency;

  const [nombre, setNombre] = useState('');
  const [detalle, setDetalle] = useState('');
  const [estado, setEstado] = useState(true);
  const [nombreInsignia, setNombreInsignia] = useState('');

  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [imagenTopFile, setImagenTopFile] = useState<File | null>(null);
  const [imagenInsigniaFile, setImagenInsigniaFile] = useState<File | null>(null);

  const [music, setMusic] = useState<MusicInput[]>([
    {
      id: crypto.randomUUID(),
      nombre: '',
      file: null,
    },
  ]);

  const [saving, setSaving] = useState(false);

  const addMusicRow = () => {
    setMusic((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        nombre: '',
        file: null,
      },
    ]);
  };

  const removeMusicRow = (id: string) => {
    setMusic((prev) => prev.filter((item) => item.id !== id));
  };

  const updateMusicName = (id: string, value: string) => {
    setMusic((prev) =>
      prev.map((item) => (item.id === id ? { ...item, nombre: value } : item))
    );
  };

  const updateMusicFile = (id: string, file: File | null) => {
    setMusic((prev) =>
      prev.map((item) => (item.id === id ? { ...item, file } : item))
    );
  };

  const validate = () => {
    if (!idAgency) return 'No se encontró la agencia.';
    if (!nombre.trim()) return 'Ingresa el nombre de la temporada.';
    if (!detalle.trim()) return 'Ingresa el detalle de la temporada.';
    if (!nombreInsignia.trim()) return 'Ingresa el nombre de la insignia.';
    if (!bannerFile) return 'Agrega el banner de fondo.';
    if (!imagenTopFile) return 'Agrega la imagen top.';
    if (!imagenInsigniaFile) return 'Agrega la imagen de insignia.';

    const validMusic = music.filter((m) => m.nombre.trim() && m.file);

    if (validMusic.length === 0) {
      return 'Agrega al menos una música con nombre y archivo.';
    }

    return null;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const error = validate();

    if (error) {
      alert(error);
      return;
    }

    if (!idAgency || !bannerFile || !imagenTopFile || !imagenInsigniaFile) return;

    try {
      setSaving(true);

      const temporadasRef = collection(
        db_client,
        `empresas_agencia/${idAgency}/temporadas_ranking`
      );

      const temporadaRef = doc(temporadasRef);
      const basePath = `empresas_agencia/${idAgency}/temporadas_ranking/${temporadaRef.id}`;

      const [banner, imagenTop, imagenInsignia] = await Promise.all([
        uploadFile(bannerFile, `${basePath}/banner`),
        uploadFile(imagenTopFile, `${basePath}/imagen_top`),
        uploadFile(imagenInsigniaFile, `${basePath}/imagen_insignia`),
      ]);

      const musicToUpload = music.filter((m) => m.nombre.trim() && m.file);

      const uploadedMusic: MusicTemporada[] = await Promise.all(
        musicToUpload.map(async (item) => {
          const uploaded = await uploadFile(item.file as File, `${basePath}/music`);

          return {
            nombre: item.nombre.trim(),
            url: uploaded.url,
            storagePath: uploaded.storagePath,
          };
        })
      );

      /**
       * Si la nueva temporada nace activa, apagamos las anteriores.
       */
      if (estado) {
        const currentSnap = await getDocs(temporadasRef);
        const batch = writeBatch(db_client);

        currentSnap.docs.forEach((d) => {
          batch.update(d.ref, { estado: false });
        });

        batch.set(temporadaRef, {
          banner: banner.url,
          detalle: detalle.trim(),
          estado: true,
          fecha_registro: serverTimestamp(),
          imagen_insignia: imagenInsignia.url,
          imagen_top: imagenTop.url,
          nombre: nombre.trim(),
          nombre_insignia: nombreInsignia.trim(),
          music: uploadedMusic,
        });

        await batch.commit();
      } else {
        await setDoc(temporadaRef, {
          banner: banner.url,
          detalle: detalle.trim(),
          estado: false,
          fecha_registro: serverTimestamp(),
          imagen_insignia: imagenInsignia.url,
          imagen_top: imagenTop.url,
          nombre: nombre.trim(),
          nombre_insignia: nombreInsignia.trim(),
          music: uploadedMusic,
        });
      }

      router.push(`/agencias/${idAgency}/temporadas`);
    } catch (error) {
      console.error(error);
      alert('No se pudo guardar la temporada.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dashboard>
      <div className='card bg-white pb-2 border'>
        <div className='card-header border-b'>
          <h3 className='ml-[2rem] font-bold my-2 card-title'>Agregar Temporada</h3>
        </div>

        <div className={`card-body overflow-auto max-h-[32rem] ${styles.scroll}`}>
          <form onSubmit={handleSubmit}>
            <div className='grid grid-cols-3 gap-4 mb-4'>
              <div className='grid col-span-2'>
                <div className='w-full mb-4'>
                  <label
                    htmlFor='banner-file'
                    className='flex flex-col justify-center items-center w-full h-[9rem] bg-gray-50 rounded-lg border-2 border-gray-300 border-dashed cursor-pointer hover:bg-gray-100'
                  >
                    <div className='flex flex-col justify-center items-center pt-5 pb-6'>
                      <p className='text-md text-gray-500 card-title'>
                        {bannerFile ? bannerFile.name : 'Agregar Banner de Fondo'}
                      </p>
                      <small className='text-gray-400'>Se mostrará como fondo en la app</small>
                    </div>

                    <input
                      id='banner-file'
                      type='file'
                      accept='image/*'
                      className='hidden'
                      onChange={(e) => setBannerFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>

              <div className='grid grid-cols-1'>
                <div className='w-full'>
                  <label
                    htmlFor='imagen-top-file'
                    className='flex flex-col justify-center items-center w-full h-[9rem] bg-gray-50 rounded-lg border-2 border-gray-300 border-dashed cursor-pointer hover:bg-gray-100'
                  >
                    <div className='flex flex-col justify-center items-center pt-5 pb-6'>
                      <p className='text-md text-gray-500 card-title'>
                        {imagenTopFile ? imagenTopFile.name : 'Agregar Imagen Top'}
                      </p>
                      <small className='text-gray-400'>Adorno superior animado</small>
                    </div>

                    <input
                      id='imagen-top-file'
                      type='file'
                      accept='image/*'
                      className='hidden'
                      onChange={(e) => setImagenTopFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>

              <div className='mb-5 grid col-span-2'>
                <label htmlFor='nombre' className='mb-2 font-semibold'>
                  Nombre
                </label>
                <input
                  type='text'
                  id='nombre'
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className='w-full rounded-lg border border-slate-400 px-2 py-1 hover:border-blue-500 focus:outline-none focus:ring focus:ring-blue-500/40'
                  placeholder='Ej: Temporada Legend'
                />
              </div>

              <div className='container mx-auto grid grid-cols-1 mb-4'>
                <div className='flex justify-center'>
                  <div className='mb-3 xl:w-full'>
                    <label
                      htmlFor='detalle'
                      className='form-label inline-block mb-2 text-gray-700'
                    >
                      Detalles de la Temporada
                    </label>

                    <textarea
                      id='detalle'
                      value={detalle}
                      onChange={(e) => setDetalle(e.target.value)}
                      rows={5}
                      placeholder='Describe la temporada, reglas o motivación...'
                      className='form-control block w-full px-3 py-1.5 text-base font-normal text-gray-700 bg-white border border-solid border-gray-300 rounded transition focus:text-gray-700 focus:bg-white focus:border-blue-600 focus:outline-none'
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className='grid grid-cols-4 gap-4 mb-4'>
              <div className='container mx-auto grid col-span-3'>
                <div className='mb-5 grid col-span-2'>
                  <div className='flex items-center justify-between mb-3'>
                    <h4 className='card-title font-semibold'>Listado de Música</h4>

                    <button
                      type='button'
                      className='flex items-center'
                      onClick={addMusicRow}
                    >
                      <span className='text-primary text-[24px]'>
                        <RiAddLine />
                      </span>
                      <span className='text-primary'>Agregar Música</span>
                    </button>
                  </div>

                  {music.map((item, index) => (
                    <div key={item.id} className='grid grid-cols-3 gap-4 mb-3'>
                      <div>
                        <input
                          type='text'
                          value={item.nombre}
                          onChange={(e) => updateMusicName(item.id, e.target.value)}
                          className='w-full rounded-lg border border-slate-400 px-2 py-1 hover:border-blue-500 focus:outline-none focus:ring focus:ring-blue-500/40'
                          placeholder={`Nombre música ${index + 1}`}
                        />
                      </div>

                      <div>
                        <input
                          className='text-wrap w-full text-md text-gray-800 bg-gray-50 rounded-lg border border-gray-300 cursor-pointer focus:outline-none'
                          type='file'
                          accept='audio/*'
                          onChange={(e) =>
                            updateMusicFile(item.id, e.target.files?.[0] ?? null)
                          }
                        />
                      </div>

                      <div className='flex items-center'>
                        <span
                          className={`text-[22px] mr-3 ${
                            item.nombre.trim() && item.file
                              ? 'text-green-500'
                              : 'text-gray-300'
                          }`}
                        >
                          <BsFillCheckCircleFill />
                        </span>

                        {music.length > 1 && (
                          <button
                            type='button'
                            onClick={() => removeMusicRow(item.id)}
                            className='text-[30px] text-red-500'
                          >
                            <TiDelete />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className='container mx-auto grid grid-cols-1 mb-4'>
                <div className='flex justify-center items-center w-full'>
                  <label
                    htmlFor='imagen-insignia-file'
                    className='flex flex-col justify-center items-center w-full h-[8rem] bg-gray-50 rounded-lg border-2 border-gray-300 border-dashed cursor-pointer hover:bg-gray-100'
                  >
                    <div className='flex flex-col justify-center items-center pt-5 pb-6'>
                      <p className='text-md text-gray-500 card-title text-center'>
                        {imagenInsigniaFile ? imagenInsigniaFile.name : 'Agregar Insignia'}
                      </p>
                      <small className='text-gray-400'>Imagen inferior / insignia</small>
                    </div>

                    <input
                      id='imagen-insignia-file'
                      type='file'
                      accept='image/*'
                      className='hidden'
                      onChange={(e) => setImagenInsigniaFile(e.target.files?.[0] ?? null)}
                    />
                  </label>
                </div>
              </div>
            </div>

            <div className='mb-[5rem] h-[2rem] w-full grid'>
              <div className='justify-self-end w-[18.9rem]'>
                <label htmlFor='nombre-insignia' className='mb-2 font-semibold w-[10rem]'>
                  Nombre de Insignia
                </label>

                <input
                  type='text'
                  id='nombre-insignia'
                  value={nombreInsignia}
                  onChange={(e) => setNombreInsignia(e.target.value)}
                  className='w-full rounded-lg border border-slate-400 px-2 py-1 hover:border-blue-500 focus:outline-none focus:ring focus:ring-blue-500/40'
                  placeholder='Ej: Ranger Legend'
                />
              </div>
            </div>

            <div className='mb-4 flex items-center justify-end gap-2'>
              <input
                id='estado'
                type='checkbox'
                checked={estado}
                onChange={(e) => setEstado(e.target.checked)}
                className='h-4 w-4'
              />
              <label htmlFor='estado' className='text-sm font-semibold text-gray-700'>
                Activar esta temporada al guardar
              </label>
            </div>

            <button
              type='submit'
              disabled={saving}
              className='w-full btn btn-primary btn-md'
            >
              {saving ? 'Guardando temporada...' : 'Guardar Temporada'}
            </button>
          </form>
        </div>
      </div>
    </Dashboard>
  );
};

export default TemporadaAdd;