import { DateTime } from 'luxon';
import Link from 'next/link';
import { FaBuilding, FaMotorcycle, FaMedal } from 'react-icons/fa';
import { GiPerson } from "react-icons/gi";
import { MdOutlineSpeakerNotes} from "react-icons/md";
import { IoMedal } from "react-icons/io5";

import { Agency } from '../../types/agency';

export const RowAgencies = ({ values }: { values: Agency }) => {
  return (
    <tr>
      <td> {values.nombre} </td>
      <td> {values.departamento} </td>
      <td>{values.direccion}</td>
      <td> {values.estado ? 'Activo' : 'Inactivo'} </td>
      <td>
        {' '}
        {DateTime.fromSeconds(values.fecha_registro.seconds).toFormat(
          'dd/MM/yyyy'
        )}{' '}
      </td>
      <td>
        <div className='flex flex-wrap justify-end gap-2'>
        <Link href={`/agencias/${values.id}/motorizados`}>
          <a className='btn btn-primary btn-sm' title='Ver motorizados' aria-label='Ver motorizados'>
            <FaMotorcycle />
          </a>
        </Link>
        <Link href={`/agencias/${values.id}/agentes`}>
          <a className='btn btn-secondary btn-sm' title='Restaurantes de la agencia' aria-label='Restaurantes de la agencia'>
            <FaBuilding />
          </a>
        </Link>
        <Link href={`/agencias/${values.id}/medallas`}>
          <a className='btn btn-info btn-sm text-white' title='Ver medallas' aria-label='Ver medallas'>
            <FaMedal />
          </a>
        </Link>
        <Link href={`/agencias/${values.id}/rankings`}>
          <a className='btn btn-primary btn-sm text-white' title='Ver rankings' aria-label='Ver rankings'>
            <GiPerson />
          </a>
        </Link>
        <Link href={`/agencias/${values.id}/temporadas`}>
          <a className='btn btn-secondary btn-sm text-white font-bold' title='Ver temporadas' aria-label='Ver temporadas'>
            <IoMedal />
          </a>
        </Link>
        <Link href={`/agencias/${values.id}/sanciones`}>
          <a className='btn btn-success btn-sm text-white font-bold' title='Ver sanciones' aria-label='Ver sanciones'>
            <MdOutlineSpeakerNotes />
          </a>
        </Link>
        </div>
      </td>
    </tr>
  );
};
