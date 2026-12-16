import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Clock,
  Crown,
  Download,
  Flame,
  Home,
  KeyRound,
  Lock,
  Radio,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Timer,
  Trash2,
  Tv,
  Users,
  Zap,
} from 'lucide-react';
import { listAccountSummaries, subscribeAccountChanges } from '../utils/accounts';
import { PlayerAvatar } from '../components/PlayerAvatar';
import {
  getTelemetrySnapshot,
  isAdminSessionUnlocked,
  lockAdminSession,
  resetTelemetryStore,
  subscribeTelemetry,
  updateAdminPassword,
  verifyAdminPassword,
  type RoomLifecycleStatus,
  type TelemetryStore,
} from '../utils/telemetry';

interface AdminViewProps {
  onExitHome: () => void;
}

function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('it-IT', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationMinutes(start: number, end: number): string {
  const sec = Math.max(0, Math.round((end - start) / 1000));
  if (sec < 60) return `${sec}s`;
  const min = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${min}m ${rem}s` : `${min}m`;
}

export function AdminView({ onExitHome }: AdminViewProps) {
  const [unlocked, setUnlocked] = useState<boolean>(() => isAdminSessionUnlocked());
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const [store, setStore] = useState<TelemetryStore>(() => getTelemetrySnapshot());
  const [accounts, setAccounts] = useState(() => listAccountSummaries());
  const [tab, setTab] = useState<'rooms' | 'analytics' | 'users' | 'events'>('rooms');
  const [roomFilter, setRoomFilter] = useState<'all' | RoomLifecycleStatus>('all');
  const [showPassChange, setShowPassChange] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!unlocked) return;
    const refresh = () => {
      setStore(getTelemetrySnapshot());
      setAccounts(listAccountSummaries());
    };
    refresh();
    const unsubTel = subscribeTelemetry(refresh);
    const unsubAcc = subscribeAccountChanges(refresh);
    const timer = window.setInterval(refresh, 5000);
    return () => {
      unsubTel();
      unsubAcc();
      window.clearInterval(timer);
    };
  }, [unlocked]);

  const flashNotice = (msg: string) => {
    setAdminNotice(msg);
    window.setTimeout(() => setAdminNotice((c) => (c === msg ? null : c)), 4000);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setChecking(true);
    try {
      const ok = await verifyAdminPassword(passwordInput);
      if (ok) {
        setUnlocked(true);
        setPasswordInput('');
        setStore(getTelemetrySnapshot());
      } else {
        setAuthError('Password Admin errata.');
      }
    } finally {
      setChecking(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateAdminPassword(newPass);
      setNewPass('');
      setShowPassChange(false);
      flashNotice('Password Admin aggiornata!');
    } catch (err) {
      flashNotice(err instanceof Error ? err.message : 'Errore aggiornamento password.');
    }
  };

  const handleExportReport = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      telemetry: store,
      registeredAccountsCount: accounts.length,
      accounts,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sarabanda-admin-report-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const computed = useMemo(() => {
    const waitingRooms = store.rooms.filter((r) => r.status === 'waiting');
    const playingRooms = store.rooms.filter((r) => r.status === 'playing');
    const closedRooms = store.rooms.filter((r) => r.status === 'closed');
    const livePlayersNow = [...waitingRooms, ...playingRooms].reduce((sum, r) => sum + r.connectedPlayers, 0);

    const todayStr = new Date().toISOString().slice(0, 10);
    const roomsToday = store.rooms.filter((r) => new Date(r.createdAt).toISOString().slice(0, 10) === todayStr).length;

    const totalAnswered = store.totals.totalCorrect + store.totals.totalWrong;
    const accuracyPct = totalAnswered > 0 ? Math.round((store.totals.totalCorrect / totalAnswered) * 100) : 0;
    const avgReactionMs =
      store.totals.reactionSamples > 0
        ? Math.round(store.totals.reactionSumMs / store.totals.reactionSamples)
        : null;

    // Last 7 days buckets
    const last7Days: Array<{ day: string; label: string; rooms: number; rounds: number; buzzes: number }> = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const key = `${y}-${m}-${day}`;
      const found = store.daily.find((b) => b.day === key);
      last7Days.push({
        day: key,
        label: `${day}/${m}`,
        rooms: found?.rooms ?? 0,
        rounds: found?.rounds ?? 0,
        buzzes: found?.buzzes ?? 0,
      });
    }

    const totalModeRooms = store.totals.hostModeRooms + store.totals.autoModeRooms;
    const hostModePct = totalModeRooms > 0 ? Math.round((store.totals.hostModeRooms / totalModeRooms) * 100) : 50;

    return {
      waitingRooms,
      playingRooms,
      closedRooms,
      livePlayersNow,
      roomsToday,
      accuracyPct,
      avgReactionMs,
      last7Days,
      hostModePct,
    };
  }, [store]);

  // === LOCKED ADMIN LOGIN SCREEN ===
  if (!unlocked) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4">
        <div className="stage-card rounded-3xl p-6 sm:p-7 max-w-sm w-full space-y-5 relative">
          <button
            type="button"
            onClick={onExitHome}
            className="absolute top-4 left-4 p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title="Torna alla Home"
          >
            <Home className="w-4 h-4" />
          </button>

          <div className="text-center space-y-2 pt-2">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-fuchsia-600/30 to-cyan-500/30 border border-fuchsia-400/50 flex items-center justify-center mx-auto">
              <Shield className="w-7 h-7 text-fuchsia-300" />
            </div>
            <h1 className="font-display text-2xl font-extrabold text-white">AREA ADMIN</h1>
            <p className="text-xs text-white/60">
              Accesso riservato al proprietario per statistiche, stanze attive e monitoraggio.
            </p>
          </div>

          <form onSubmit={handleUnlock} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Password Admin
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Inserisci password riservata"
                  autoFocus
                  required
                  className="w-full rounded-2xl bg-black/45 border border-white/20 pl-10 pr-4 py-3 text-sm font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
                />
              </div>
            </div>

            {authError && (
              <div className="rounded-xl border border-rose-400/40 bg-rose-500/20 px-3 py-2 text-xs font-semibold text-rose-200 text-center">
                {authError}
              </div>
            )}

            <button
              type="submit"
              disabled={checking || !passwordInput.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-cyan-500 hover:brightness-110 disabled:opacity-45 py-3.5 text-sm font-extrabold shadow-lg cursor-pointer transition"
            >
              <Lock className="w-4 h-4" /> SBLOCCA DASHBOARD ADMIN
            </button>
          </form>
        </div>
      </div>
    );
  }

  const filteredRooms =
    roomFilter === 'all' ? store.rooms : store.rooms.filter((r) => r.status === roomFilter);
  const maxDailyVal = Math.max(1, ...computed.last7Days.map((d) => Math.max(d.rooms, d.rounds, d.buzzes)));

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Admin Top Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08051f]/90 backdrop-blur-md">
        <div className="w-full max-w-[2400px] mx-auto px-3 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onExitHome}
              className="p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
              title="Home"
            >
              <Home className="w-4 h-4" />
            </button>
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-fuchsia-400" />
                <span className="font-display text-lg font-extrabold tracking-wider text-white">
                  ADMIN CONSOLE
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" /> Live
                </span>
              </div>
              <div className="text-[11px] text-white/55">
                Ultimo aggiornamento: {new Date(store.updatedAt).toLocaleTimeString('it-IT')}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setStore(getTelemetrySnapshot());
                setAccounts(listAccountSummaries());
                flashNotice('Statistiche aggiornate!');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 px-3 py-1.5 text-xs font-bold cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Aggiorna
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 px-3 py-1.5 text-xs font-bold text-cyan-200 cursor-pointer transition"
            >
              <Download className="w-3.5 h-3.5" /> Report JSON
            </button>
            <button
              type="button"
              onClick={() => setShowPassChange((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 px-3 py-1.5 text-xs font-bold cursor-pointer transition"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-300" /> Password
            </button>
            <button
              type="button"
              onClick={() => {
                lockAdminSession();
                setUnlocked(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 px-3 py-1.5 text-xs font-bold text-rose-200 cursor-pointer transition"
            >
              <Lock className="w-3.5 h-3.5" /> Blocca
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-[2400px] w-full mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-5">
        {adminNotice && (
          <div className="rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-4 py-2.5 text-xs font-bold text-cyan-100">
            {adminNotice}
          </div>
        )}

        {showPassChange && (
          <form
            onSubmit={handleChangePassword}
            className="stage-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <KeyRound className="w-4 h-4 text-amber-300" />
              <input
                type="password"
                value={newPass}
                onChange={(e) => setNewPass(e.target.value)}
                placeholder="Nuova password Admin (min. 4 caratteri)"
                minLength={4}
                required
                className="flex-1 min-w-[200px] rounded-xl bg-black/45 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                className="rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-xs px-4 py-2 cursor-pointer"
              >
                Aggiorna Password
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Azzerare tutte le statistiche e lo storico stanze Admin?')) {
                  resetTelemetryStore();
                  setStore(getTelemetrySnapshot());
                  flashNotice('Telemetria azzerata.');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/40 px-3 py-2 text-xs font-bold text-rose-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Azzera Statistiche
            </button>
          </form>
        )}

        {/* Primary KPI Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="stage-card rounded-2xl p-4 border-amber-400/35">
            <div className="text-[11px] font-bold uppercase tracking-wider text-amber-200/80 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" /> Stanze in Attesa
            </div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-amber-300 tabular-nums mt-1">
              {computed.waitingRooms.length}
            </div>
            <div className="text-[11px] text-white/55 mt-0.5">In Lobby pronte ad avviare</div>
          </div>

          <div className="stage-card rounded-2xl p-4 border-emerald-400/35">
            <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/80 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-emerald-400" /> Stanze in Partita
            </div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-emerald-300 tabular-nums mt-1">
              {computed.playingRooms.length}
            </div>
            <div className="text-[11px] text-white/55 mt-0.5">
              {computed.livePlayersNow} giocatori online ora
            </div>
          </div>

          <div className="stage-card rounded-2xl p-4 border-fuchsia-400/35">
            <div className="text-[11px] font-bold uppercase tracking-wider text-fuchsia-200/80 flex items-center gap-1.5">
              <Tv className="w-3.5 h-3.5 text-fuchsia-400" /> Stanze Totali Create
            </div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-white tabular-nums mt-1">
              {store.totals.roomsCreated}
            </div>
            <div className="text-[11px] text-white/55 mt-0.5">
              +{computed.roomsToday} oggi • {store.totals.roomsClosedInactivity} chiuse per inattività
            </div>
          </div>

          <div className="stage-card rounded-2xl p-4 border-cyan-400/35">
            <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-200/80 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-cyan-400" /> Utenti & Ingressi
            </div>
            <div className="font-display text-3xl sm:text-4xl font-extrabold text-cyan-200 tabular-nums mt-1">
              {store.totals.totalPlayerJoins}
            </div>
            <div className="text-[11px] text-white/55 mt-0.5">
              {accounts.length} account registrati
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/65 flex items-center gap-1.5">
              <Zap className="w-3.5 h-3.5 text-amber-300" /> Prenotazioni (Buzz)
            </div>
            <div className="font-display text-2xl font-extrabold text-white tabular-nums mt-1">
              {store.totals.totalBuzzes}
            </div>
            <div className="text-[11px] text-white/55">
              {store.totals.totalCorrect} esatte / {store.totals.totalWrong} errori ({computed.accuracyPct}%)
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/65 flex items-center gap-1.5">
              <Timer className="w-3.5 h-3.5 text-cyan-300" /> Reazione Media / Record
            </div>
            <div className="font-display text-2xl font-extrabold text-cyan-200 tabular-nums mt-1">
              {computed.avgReactionMs !== null ? `${computed.avgReactionMs.toLocaleString('it-IT')} ms` : '—'}
            </div>
            <div className="text-[11px] text-white/55 truncate">
              {store.totals.fastestReactionMs !== null
                ? `Record: ${store.totals.fastestReactionMs} ms (${store.totals.fastestReactionPlayer || 'Player'})`
                : 'Nessun dato ancora'}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/65 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-rose-400" /> Finali 7x30
            </div>
            <div className="font-display text-2xl font-extrabold text-amber-300 tabular-nums mt-1">
              {store.totals.total7x30Won} / {store.totals.total7x30Played}
            </div>
            <div className="text-[11px] text-white/55">Vinte su giocate</div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <div className="text-[11px] font-bold uppercase tracking-wider text-white/65 flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-fuchsia-400" /> Ricerche YouTube
            </div>
            <div className="font-display text-2xl font-extrabold text-fuchsia-200 tabular-nums mt-1">
              {store.totals.totalYouTubeSearches}
            </div>
            <div className="text-[11px] text-white/55">Query eseguite in scaletta</div>
          </div>
        </section>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'rooms', label: `Stanze (${store.rooms.length})`, icon: Tv },
            { id: 'analytics', label: 'Grafici & Andamento', icon: BarChart3 },
            { id: 'users', label: `Account (${accounts.length})`, icon: Users },
            { id: 'events', label: `Log Eventi (${store.events.length})`, icon: Activity },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id as typeof tab)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-extrabold cursor-pointer transition ${
                tab === id
                  ? 'bg-gradient-to-r from-fuchsia-600 to-indigo-600 text-white shadow'
                  : 'bg-white/8 text-white/70 hover:bg-white/15'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>

        {/* === TAB 1: ROOMS LIST === */}
        {tab === 'rooms' && (
          <div className="stage-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold text-white">Registro Stanze</h2>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'all', label: `Tutte (${store.rooms.length})` },
                    { id: 'waiting', label: `In attesa (${computed.waitingRooms.length})` },
                    { id: 'playing', label: `In partita (${computed.playingRooms.length})` },
                    { id: 'closed', label: `Chiuse (${computed.closedRooms.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRoomFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold cursor-pointer transition ${
                      roomFilter === f.id ? 'bg-cyan-500 text-slate-950' : 'bg-white/8 text-white/70 hover:bg-white/15'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {filteredRooms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-xs text-white/55">
                Nessuna stanza in questa categoria. Apri lo Studio TV per vedere le stanze apparire qui in tempo reale!
              </div>
            ) : (
              <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
                {filteredRooms.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl border border-white/10 bg-black/30 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-display text-base font-extrabold tracking-widest text-cyan-200 rounded-lg bg-cyan-500/15 border border-cyan-400/35 px-2.5 py-1">
                        {r.roomCode}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                              r.status === 'playing'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : r.status === 'waiting'
                                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                                : 'bg-white/10 text-white/60'
                            }`}
                          >
                            {r.status === 'playing'
                              ? 'In partita'
                              : r.status === 'waiting'
                              ? 'In attesa'
                              : r.closedReason === 'inactivity'
                              ? 'Chiusa (inattività)'
                              : 'Chiusa'}
                          </span>
                          <span className="text-[11px] text-white/60">
                            {r.controlMode === 'auto' ? 'Auto Quiz' : 'Conduttore'}
                          </span>
                          {r.hostUsername && (
                            <span className="text-[11px] text-fuchsia-300 font-semibold">@{r.hostUsername}</span>
                          )}
                        </div>
                        <div className="text-[11px] text-white/50 mt-0.5">
                          Creata: {formatDateTime(r.createdAt)} • Durata:{' '}
                          {formatDurationMinutes(r.createdAt, r.closedAt ?? r.lastHeartbeatAt)} • {r.tracksCount} brani
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-xs">
                      <div className="text-right">
                        <div className="font-bold text-white">
                          {r.status === 'closed' ? r.totalPlayersJoined : `${r.connectedPlayers} / ${r.totalPlayersJoined}`}{' '}
                          giocatori
                        </div>
                        <div className="text-[11px] text-white/55">
                          {r.roundsPlayed} round ({r.correctAnswers} ✓ / {r.wrongAnswers} ✗)
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* === TAB 2: ANALYTICS CHARTS === */}
        {tab === 'analytics' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 stage-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-white">Attività Ultimi 7 Giorni</h2>
                <div className="flex items-center gap-3 text-[11px]">
                  <span className="inline-flex items-center gap-1 text-fuchsia-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-fuchsia-500" /> Stanze
                  </span>
                  <span className="inline-flex items-center gap-1 text-cyan-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-cyan-400" /> Round
                  </span>
                  <span className="inline-flex items-center gap-1 text-amber-300">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" /> Buzz
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-2 items-end h-48 pt-4">
                {computed.last7Days.map((d) => (
                  <div key={d.day} className="flex flex-col items-center gap-2 h-full justify-end">
                    <div className="flex items-end gap-1 w-full justify-center h-36">
                      <div
                        className="w-3 rounded-t bg-fuchsia-500 transition-all"
                        style={{ height: `${Math.max(4, Math.round((d.rooms / maxDailyVal) * 100))}%` }}
                        title={`${d.label}: ${d.rooms} stanze`}
                      />
                      <div
                        className="w-3 rounded-t bg-cyan-400 transition-all"
                        style={{ height: `${Math.max(4, Math.round((d.rounds / maxDailyVal) * 100))}%` }}
                        title={`${d.label}: ${d.rounds} round`}
                      />
                      <div
                        className="w-3 rounded-t bg-amber-400 transition-all"
                        style={{ height: `${Math.max(4, Math.round((d.buzzes / maxDailyVal) * 100))}%` }}
                        title={`${d.label}: ${d.buzzes} buzz`}
                      />
                    </div>
                    <span className="text-[11px] font-mono text-white/60">{d.label}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-4 stage-card rounded-3xl p-5 space-y-4">
              <h2 className="font-display text-lg font-bold text-white">Ripartizione Modalità</h2>
              <div className="space-y-3">
                <div>
                  <div className="flex justify-between text-xs font-bold mb-1">
                    <span className="text-fuchsia-300">Con Conduttore ({store.totals.hostModeRooms})</span>
                    <span className="text-cyan-300">Automatica Quiz ({store.totals.autoModeRooms})</span>
                  </div>
                  <div className="h-3 rounded-full bg-cyan-500/40 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-fuchsia-500 to-amber-400"
                      style={{ width: `${computed.hostModePct}%` }}
                    />
                  </div>
                </div>

                <div className="pt-3 border-t border-white/10 space-y-2 text-xs text-white/75">
                  <div className="flex justify-between">
                    <span>Precisione globale risposte:</span>
                    <strong className="text-emerald-300">{computed.accuracyPct}%</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Tasso vittoria 7x30:</span>
                    <strong className="text-amber-300">
                      {store.totals.total7x30Played > 0
                        ? `${Math.round((store.totals.total7x30Won / store.totals.total7x30Played) * 100)}%`
                        : '—'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Stanze chiuse per timeout:</span>
                    <strong className="text-rose-300">{store.totals.roomsClosedInactivity}</strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* === TAB 3: REGISTERED USERS === */}
        {tab === 'users' && (
          <div className="stage-card rounded-3xl p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-white">Profili Utente Registrati</h2>
            {accounts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
                Nessun account utente registrato su questo dispositivo.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {accounts.map((acc) => (
                  <div
                    key={acc.id}
                    className="rounded-2xl border border-white/10 bg-black/30 p-3.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <PlayerAvatar
                        avatar={acc.avatar}
                        name={acc.displayName}
                        className="w-10 h-10 text-xl border border-fuchsia-400/40 bg-fuchsia-500/20"
                      />
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-white break-words">{acc.displayName}</div>
                        <div className="text-[11px] text-white/55">@{acc.username}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300">
                        <Crown className="w-3.5 h-3.5" /> Lv.{acc.level}
                      </div>
                      <div className="text-[11px] text-white/60 font-mono">
                        {acc.totalScore.toLocaleString('it-IT')} pt
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* === TAB 4: LIVE EVENT LOG === */}
        {tab === 'events' && (
          <div className="stage-card rounded-3xl p-5 space-y-3">
            <h2 className="font-display text-lg font-bold text-white">Log Eventi in Tempo Reale</h2>
            {store.events.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
                Nessun evento registrato ancora.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
                {store.events.map((ev) => (
                  <div
                    key={ev.id}
                    className="rounded-xl border border-white/8 bg-black/30 px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {ev.roomCode && (
                        <span className="font-display text-[11px] font-bold text-cyan-300 bg-cyan-500/15 px-1.5 py-0.5 rounded shrink-0">
                          {ev.roomCode}
                        </span>
                      )}
                      <span className="text-white/85 break-words">{ev.detail}</span>
                    </div>
                    <span className="text-[10px] font-mono text-white/45 shrink-0">{formatDateTime(ev.at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="text-center text-[11px] text-white/45 pt-2">
          Telemetria locale multi-scheda attiva (architettura statica GitHub Pages). Per aggregare statistiche globali
          da dispositivi remoti diversi, è possibile collegare un backend cloud come Supabase.
        </div>
      </main>
    </div>
  );
}
