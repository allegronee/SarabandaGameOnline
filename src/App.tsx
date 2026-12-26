import { lazy, Suspense, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { HomeView } from './views/HomeView';
import { clearHostSession } from './utils/session';
import { useI18n } from './i18n/I18nContext';

// Route-level code splitting so smartphones scanning QR for Buzzer only download the lightweight Player bundle!
const HostView = lazy(() => import('./views/HostView').then((m) => ({ default: m.HostView })));
const PlayerView = lazy(() => import('./views/PlayerView').then((m) => ({ default: m.PlayerView })));
const DirectorView = lazy(() => import('./views/DirectorView').then((m) => ({ default: m.DirectorView })));
const AdminView = lazy(() => import('./views/AdminView').then((m) => ({ default: m.AdminView })));

type AppRoute =
  | { view: 'home' }
  | { view: 'host'; resumeSession?: boolean }
  | { view: 'play'; room?: string; autoResume?: boolean }
  | { view: 'director'; room?: string; pin?: string; autoResume?: boolean }
  | { view: 'admin' };

function parseRouteFromLocation(isInitialLoad: boolean): AppRoute {
  const hash = window.location.hash || '';
  const queryPart = hash.includes('?')
    ? hash.slice(hash.indexOf('?') + 1)
    : window.location.search.replace(/^\?/, '');

  const params = new URLSearchParams(queryPart);
  const mode = (params.get('mode') || '').toLowerCase();
  const room = params.get('room') || undefined;
  const pin = params.get('pin') || undefined;

  if (mode === 'host') return { view: 'host', resumeSession: isInitialLoad };
  if (mode === 'play') return { view: 'play', room, autoResume: isInitialLoad };
  if (mode === 'director') return { view: 'director', room, pin, autoResume: isInitialLoad };
  if (mode === 'admin') return { view: 'admin' };
  return { view: 'home' };
}

function ViewLoader({ label }: { label: string }) {
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-3 p-6 text-center">
      <Loader2 className="w-8 h-8 text-fuchsia-400 animate-spin" />
      <div className="font-display text-sm font-bold uppercase tracking-widest text-white/70">{label}</div>
    </div>
  );
}

export function App() {
  const { t } = useI18n();
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation(true));

  useEffect(() => {
    const onHashChange = () => setRoute(parseRouteFromLocation(true));
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    if (next.view === 'home') {
      window.history.replaceState(null, '', `${window.location.pathname}#/`);
    } else if (next.view === 'host') {
      window.history.replaceState(null, '', `${window.location.pathname}#/?mode=host`);
    } else if (next.view === 'play') {
      const qs = next.room ? `&room=${encodeURIComponent(next.room)}` : '';
      window.history.replaceState(null, '', `${window.location.pathname}#/?mode=play${qs}`);
    } else if (next.view === 'director') {
      const qs = `${next.room ? `&room=${encodeURIComponent(next.room)}` : ''}${
        next.pin ? `&pin=${encodeURIComponent(next.pin)}` : ''
      }`;
      window.history.replaceState(null, '', `${window.location.pathname}#/?mode=director${qs}`);
    } else if (next.view === 'admin') {
      window.history.replaceState(null, '', `${window.location.pathname}#/?mode=admin`);
    }
  };

  if (route.view === 'admin') {
    return (
      <div key="view-admin" className="animate-view-enter">
        <Suspense fallback={<ViewLoader label={t('loader.admin')} />}>
          <AdminView onExitHome={() => navigate({ view: 'home' })} />
        </Suspense>
      </div>
    );
  }

  if (route.view === 'host') {
    return (
      <div key="view-host" className="animate-view-enter">
        <Suspense fallback={<ViewLoader label={t('loader.host')} />}>
          <HostView
            resumeSavedSession={Boolean(route.resumeSession)}
            onExitHome={() => navigate({ view: 'home' })}
          />
        </Suspense>
      </div>
    );
  }

  if (route.view === 'play') {
    return (
      <div key="view-play" className="animate-view-enter">
        <Suspense fallback={<ViewLoader label={t('loader.player')} />}>
          <PlayerView
            initialRoomCode={route.room}
            autoResume={Boolean(route.autoResume)}
            onExitHome={() => navigate({ view: 'home' })}
          />
        </Suspense>
      </div>
    );
  }

  if (route.view === 'director') {
    return (
      <div key="view-director" className="animate-view-enter">
        <Suspense fallback={<ViewLoader label={t('loader.director')} />}>
          <DirectorView
            initialRoomCode={route.room}
            initialPin={route.pin}
            autoResume={Boolean(route.autoResume)}
            onExitHome={() => navigate({ view: 'home' })}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div key="view-home" className="animate-view-enter">
      <HomeView
      onSelectMode={(mode) => {
        if (mode === 'host') {
          clearHostSession();
          navigate({ view: 'host', resumeSession: false });
        } else if (mode === 'play') {
          navigate({ view: 'play', autoResume: false });
        } else {
          navigate({ view: 'director', autoResume: false });
        }
      }}
      onJoinRoomCode={(code) => {
        navigate({ view: 'play', room: code.trim().toUpperCase(), autoResume: false });
      }}
      onOpenAdmin={() => navigate({ view: 'admin' })}
      onResumeSession={(session) => {
        if (session.role === 'host') {
          navigate({ view: 'host', resumeSession: true });
        } else if (session.role === 'player') {
          navigate({ view: 'play', room: session.roomCode, autoResume: true });
        } else {
          navigate({ view: 'director', room: session.roomCode, pin: session.pin, autoResume: true });
        }
      }}
    />
    </div>
  );
}

export default App;
