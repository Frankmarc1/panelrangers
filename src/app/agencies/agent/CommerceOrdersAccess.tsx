import { useEffect, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { FiUsers } from 'react-icons/fi';
import { db_client } from '../../../firebase/client';
import { errorMessage } from '../../business/access/BusinessAccess';

type Member = { id: string; [key: string]: any };
export function CommerceOrdersAccess({ commercePath, linked }: { commercePath: string; linked: boolean }) {
  const [members, setMembers] = useState<Member[]>([]), [loading, setLoading] = useState(true), [error, setError] = useState('');
  const [, companyId, , shopId] = commercePath.split('/');
  useEffect(() => {
    setLoading(true); setMembers([]); setError('');
    return onSnapshot(query(collection(db_client, 'accounts/empresas/account_empresa'), where('referenceProfile', '==', doc(db_client, commercePath))), snapshot => {
      setMembers(snapshot.docs.map(d => ({ ...d.data(), id: d.id })).filter((a: Member) => a.roleName === 'pedidos'));
      setLoading(false);
    }, e => { setError(errorMessage(e)); setLoading(false); });
  }, [commercePath]);
  const valid = (a: Member) => a.typeUser === 'comercio' && a.companyId === companyId && a.shopId === shopId && a.referenceProfile?.path === commercePath;
  return <section className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
    <h3 className="flex items-center gap-2 font-bold text-slate-900"><FiUsers className="text-indigo-600" /> Acceso por rol Pedidos del comercio</h3>
    <p className="mt-2 text-sm text-slate-700">{linked ? 'Este vínculo corresponde al comercio completo.' : 'Al confirmar, el vínculo corresponderá al comercio completo.'} Todos sus usuarios activos con rol Pedidos y asignación válida pueden iniciar sesión con sus propias credenciales. Los nuevos usuarios con ese rol y asignación usarán el mismo vínculo.</p>
    <p className="mt-2 text-xs text-slate-500">No se selecciona un correo ni se crea una cuenta de dueño para vincular. El acceso del dueño se gestiona por separado.</p>
    {loading ? <p role="status" className="mt-4 text-sm text-slate-500">Consultando usuarios Pedidos…</p> : error ? <p role="alert" className="mt-4 text-sm text-red-700">{error}</p> : <>
      <p className="mt-4 text-sm font-semibold">{members.filter(a => a.status === true && valid(a)).length} cuentas activas con asignación válida</p>
      {members.length ? <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">{members.map(a => <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"><div><p className="break-all text-sm font-semibold">{a.email || a.username || a.id}</p><p className="mt-1 text-xs text-slate-500">Pedidos · Este comercio</p></div><span className={`rounded-full px-3 py-1 text-xs font-semibold ${!valid(a) ? 'bg-amber-50 text-amber-800' : a.status === true ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{!valid(a) ? 'Revisar asignación' : a.status === true ? 'Activa · alcance válido' : 'Desactivada'}</span></li>)}</ul> : <p className="mt-3 text-sm text-slate-600">Este comercio no tiene cuentas con rol Pedidos registradas. El vínculo puede guardarse; los usuarios se administran desde el equipo de la empresa.</p>}
    </>}
    <p className="mt-4 text-xs text-slate-500">Esta lista verifica la asignación registrada. La prueba de inicio de sesión y los permisos efectivos se comprueban en Rangers Delivery; los históricos de agencia siguen pendientes de la liberación del backend.</p>
  </section>;
}
