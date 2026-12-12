import Link from 'next/link';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import jsCookie from 'js-cookie';
import { ReactNode, useEffect, useState } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import {
  FaBuilding,
  FaClipboardList,
  FaHandHoldingUsd,
  FaHome,
  FaListUl,
  FaMapMarkedAlt,
  FaMotorcycle,
  FaRandom,
  FaSignOutAlt,
  FaSquare,
  FaStore,
  FaTags,
  FaUsers,
} from 'react-icons/fa';
import { HiArrowLeft, HiMenu, HiX } from 'react-icons/hi';
import { useRouter } from 'next/router';

import { auth_client } from '../../firebase/client';
import { useRouteMatch } from '../../hooks/useRouteMatch';

interface Props {
  children: ReactNode | ReactNode[];
}

interface Menu {
  title: string;
  href: string;
  icon: JSX.Element;
  gap?: boolean;
}

export const Dashboard = ({ children }: Props) => {
  const [open, setOpen] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const [sessionEmail, setSessionEmail] = useState('');
  const router = useRouter();
  const searchPath = useRouteMatch();

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const syncLayout = () => {
      setIsMobile(mediaQuery.matches);
      setOpen(!mediaQuery.matches);
    };

    syncLayout();
    mediaQuery.addEventListener('change', syncLayout);
    return () => mediaQuery.removeEventListener('change', syncLayout);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth_client, (user) => {
      if (!user) {
        jsCookie.remove('token');
        setCheckingAuth(true);
        router.replace('/ingresar');
        return;
      }
      setSessionEmail(user.email || '');
      setCheckingAuth(false);
    });
    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (!isMobile || !open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.style.overflow = '';
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [isMobile, open]);

  useEffect(() => {
    const closeMobileMenu = () => {
      const scrollKey = `rangers-dashboard:scroll:${router.asPath.split('#')[0]}`;
      sessionStorage.setItem(scrollKey, String(window.scrollY));
      sessionStorage.setItem('rangers-dashboard:internal-navigation', 'true');
      if (isMobile) setOpen(false);
    };
    router.events.on('routeChangeStart', closeMobileMenu);
    return () => router.events.off('routeChangeStart', closeMobileMenu);
  }, [isMobile, router.events]);

  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }

    const scrollKey = `rangers-dashboard:scroll:${router.asPath.split('#')[0]}`;
    const savedScroll = Number(sessionStorage.getItem(scrollKey) || 0);
    if (savedScroll <= 0) return;

    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => window.scrollTo(0, savedScroll));
    });
    const finalAdjustment = window.setTimeout(() => {
      window.scrollTo(0, savedScroll);
    }, 150);

    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
      window.clearTimeout(finalAdjustment);
    };
  }, [router.asPath]);

  const menus: Menu[] = [
    { title: 'Usuarios', href: '/usuarios', icon: <FaUsers /> },
    { title: 'Motorizados', href: '/motorizados', icon: <FaMotorcycle /> },
    { title: 'Academia Rangers', href: '/academia', icon: <FaClipboardList /> },
    { title: 'Agencias', href: '/agencias', icon: <FaHome /> },
    { title: 'Fondo de Apoyo', href: '/fondo-apoyo', icon: <FaHandHoldingUsd /> },
    { title: 'Cotizador Pro', href: '/cotizador-pro', icon: <FaMapMarkedAlt /> },
    { title: 'Empresas', href: '/empresas', icon: <FaBuilding />, gap: true },
    { title: 'Sectores Económicos', href: '/sectores-economicos', icon: <FaListUl /> },
    { title: 'Categorías Principales', href: '/categorias_principales', icon: <FaClipboardList /> },
    { title: 'Restaurantes VeryGo', href: '/restaurantes-verygo', icon: <FaStore /> },
    { title: 'Promociones', href: '/promociones', icon: <FaTags /> },
    { title: 'Secciones', href: '/secciones', icon: <FaSquare /> },
  ];

  const isHomePage = router.pathname === '/' || router.pathname === '/dashboard';

  const closeSession = async () => {
    setSigningOut(true);
    try {
      await signOut(auth_client);
      jsCookie.remove('token');
      await router.replace('/ingresar');
    } catch {
      toast.error('No se pudo cerrar la sesión. Intenta nuevamente.');
      setSigningOut(false);
    }
  };

  const navigateBack = () => {
    const cameFromThisApp = Boolean(
      sessionStorage.getItem('rangers-dashboard:internal-navigation') === 'true' ||
      (document.referrer && new URL(document.referrer).origin === window.location.origin)
    );

    if (cameFromThisApp && window.history.length > 1) {
      router.back();
      return;
    }

    router.push('/');
  };

  if (checkingAuth) {
    return (
      <>
        <Toaster position="top-right" gutter={8} reverseOrder={false} toastOptions={{ duration: 5000 }} />
        <div className="flex min-h-screen items-center justify-center bg-gray-100 text-base font-semibold text-gray-900">
          Verificando sesión...
        </div>
      </>
    );
  }

  return (
    <>
      <Toaster position="top-right" gutter={8} reverseOrder={false} toastOptions={{ duration: 5000 }} />
      <div className="dashboard-shell flex min-h-screen">
        {isMobile && open && (
          <button type="button" aria-label="Cerrar menú" className="fixed inset-0 z-40 bg-slate-950/50 backdrop-blur-[1px]" onClick={() => setOpen(false)} />
        )}

        <aside
          aria-label="Navegación principal"
          className={`${isMobile
            ? `fixed inset-y-0 left-0 z-50 w-72 ${open ? 'translate-x-0' : '-translate-x-full'}`
            : open ? 'w-72' : 'w-20'
          } shrink-0 overflow-y-auto bg-dark-purple p-5 pt-8 duration-300 ease-out`}
        >
          <button
            type="button"
            aria-label={isMobile ? 'Cerrar menú' : open ? 'Contraer menú' : 'Expandir menú'}
            className="absolute right-3 top-5 flex h-10 w-10 items-center justify-center rounded-lg text-xl text-white transition hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-white/70"
            onClick={() => setOpen(!open)}
          >
            {isMobile ? <HiX /> : <HiMenu />}
          </button>

          <div className="flex items-center gap-x-4">
            <FaRandom className={`shrink-0 text-white duration-500 ${open ? 'rotate-[360deg]' : ''}`} />
            <h1 className={`origin-left pr-9 text-xl font-medium text-white duration-200 ${!open ? 'scale-0' : ''}`}>RangersDashboard</h1>
          </div>

          <ul className="pt-6">
            {menus.map((menu) => {
              const isActive = searchPath(menu.href.split('/')[1]);
              return (
                <li key={menu.href}>
                  <Link href={menu.href}>
                    <a
                      title={!open ? menu.title : undefined}
                      className={`flex items-center gap-x-4 rounded-md p-2 text-sm text-gray-300 hover:bg-light-white ${menu.gap ? 'mt-9' : 'mt-2'} ${isActive ? 'bg-light-white' : ''}`}
                    >
                      <span className="shrink-0">{menu.icon}</span>
                      <span className={`${!open ? 'hidden' : ''} origin-left duration-200`}>{menu.title}</span>
                    </a>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 border-t border-white/20 pt-4">
            {open && <p className="mb-2 break-all px-2 text-xs text-gray-300">{sessionEmail}</p>}
            <button
              type="button"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              disabled={signingOut}
              onClick={closeSession}
              className="flex w-full items-center gap-x-4 rounded-md p-2 text-sm text-gray-300 hover:bg-light-white disabled:opacity-50"
            >
              <FaSignOutAlt className="shrink-0" />
              {open && <span>{signingOut ? 'Cerrando sesión…' : 'Cerrar sesión'}</span>}
            </button>
          </div>
        </aside>

        <main className="dashboard-content min-w-0 flex-1 overflow-x-hidden px-4 pb-8 pt-20 sm:px-6 md:p-7">
          {isMobile && (
            <button
              type="button"
              aria-label="Abrir menú"
              aria-expanded={open}
              onClick={() => setOpen(true)}
              className="fixed left-4 top-4 z-30 flex h-11 w-11 items-center justify-center rounded-xl bg-dark-purple text-2xl text-white shadow-lg focus:outline-none focus:ring-2 focus:ring-purple-400"
            >
              <HiMenu />
            </button>
          )}
          {!isHomePage && (
            <div className={isMobile ? 'fixed left-[4.5rem] top-4 z-30' : 'mb-4'}>
              <button
                type="button"
                onClick={navigateBack}
                aria-label="Volver a la pantalla anterior"
                className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 font-semibold text-slate-700 shadow-sm transition hover:border-slate-300 hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-purple-400"
              >
                <HiArrowLeft className="text-xl" />
                <span className="hidden sm:inline">Volver</span>
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </>
  );
};
