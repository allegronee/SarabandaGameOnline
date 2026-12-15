import { useEffect, useState } from 'react';
import { HomeView } from './views/HomeView';
import { HostView } from './views/HostView';
import { PlayerView } from './views/PlayerView';
import { DirectorView } from './views/DirectorView';

type AppRoute =
  | { view: 'home' }
  | { view: 'host' }
  | { view: 'play'; room?: string }
  | { view: 'director'; room?: string; pin?: string };

function parseRouteFromLocation(): AppRoute {
  const hash = window.location.hash || '';
  const queryPart = hash.includes('?')
    ? hash.slice(hash.indexOf('?') + 1)
    : window.location.search.replace(/^\?/, '');

  const params = new URLSearchParams(queryPart);
  const mode = (params.get('mode') || '').toLowerCase();
  const room = params.get('room') || undefined;
  const pin = params.get('pin') || undefined;

  if (mode === 'host') return { view: 'host' };
  if (mode === 'play') return { view: 'play', room };
  if (mode === 'director') return { view: 'director', room, pin };
  return { view: 'home' };
}

export function App() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());

  useEffect(() => {
    const onHashChange = () => setRoute(parseRouteFromLocation());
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
    }
  };

  if (route.view === 'host') {
    return <HostView onExitHome={() => navigate({ view: 'home' })} />;
  }

  if (route.view === 'play') {
    return <PlayerView initialRoomCode={route.room} onExitHome={() => navigate({ view: 'home' })} />;
  }

  if (route.view === 'director') {
    return (
      <DirectorView
        initialRoomCode={route.room}
        initialPin={route.pin}
        onExitHome={() => navigate({ view: 'home' })}
      />
    );
  }

  return (
    <HomeView
      onSelectMode={(mode) => {
        if (mode === 'host') navigate({ view: 'host' });
        else if (mode === 'play') navigate({ view: 'play' });
        else navigate({ view: 'director' });
      }}
    />
  );
}

export default App;
