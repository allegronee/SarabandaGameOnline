import { useEffect, useState } from 'react';
import { HomeView } from './views/HomeView';
import { HostView } from './views/HostView';
import { PlayerView } from './views/PlayerView';
import { DirectorView } from './views/DirectorView';
import { AdminView } from './views/AdminView';
import { clearHostSession } from './utils/session';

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

export function App() {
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
    return <AdminView onExitHome={() => navigate({ view: 'home' })} />;
  }

  if (route.view === 'host') {
    return (
      <HostView
        resumeSavedSession={Boolean(route.resumeSession)}
        onExitHome={() => navigate({ view: 'home' })}
      />
    );
  }

  if (route.view === 'play') {
    return (
      <PlayerView
        initialRoomCode={route.room}
        autoResume={Boolean(route.autoResume)}
        onExitHome={() => navigate({ view: 'home' })}
      />
    );
  }

  if (route.view === 'director') {
    return (
      <DirectorView
        initialRoomCode={route.room}
        initialPin={route.pin}
        autoResume={Boolean(route.autoResume)}
        onExitHome={() => navigate({ view: 'home' })}
      />
    );
  }

  return (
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
  );
}

export default App;
