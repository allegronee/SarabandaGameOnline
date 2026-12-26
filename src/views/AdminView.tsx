import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  ChevronDown,
  ChevronUp,
  Clock,
  Crown,
  Download,
  FileText,
  Flame,
  Home,
  KeyRound,
  Lock,
  Mail,
  Power,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  Timer,
  Trash2,
  Tv,
  User,
  UserPlus,
  Users,
  X,
  Zap,
} from 'lucide-react';
import {
  adminCreateUser,
  adminDeleteUser,
  adminFactoryResetAllAccounts,
  adminResetAllStandardUsers,
  adminResetUserPassword,
  adminToggleUserRole,
  listAccountSummaries,
  subscribeAccountChanges,
  type UserRole,
} from '../utils/accounts';
import { publishAdminCloseRoomRemote } from '../net/mqttRelay';
import { PlayerAvatar } from '../components/PlayerAvatar';
import {
  getEventsForRoom,
  getTelemetrySnapshot,
  isAdminSessionUnlocked,
  lockAdminSession,
  resetTelemetryStore,
  subscribeTelemetry,
  telemetryAdminCloseRoom,
  telemetryClearAllEvents,
  telemetryClearRoomEvents,
  telemetryDeleteClosedRoom,
  telemetryDeleteEvent,
  updateAdminPassword,
  verifyAdminPassword,
  type RoomLifecycleStatus,
  type TelemetryEvent,
  type TelemetryRoomRecord,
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

function getEventBadge(type: TelemetryEvent['type']): { label: string; cls: string } {
  switch (type) {
    case 'room_created':
      return { label: 'Apertura', cls: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/35' };
    case 'game_started':
      return { label: 'Inizio', cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35' };
    case 'player_joined':
      return { label: 'Ingresso', cls: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/35' };
    case 'buzz':
      return { label: 'Buzz', cls: 'bg-amber-500/20 text-amber-200 border-amber-400/35' };
    case 'correct':
      return { label: 'Esatto', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35' };
    case 'wrong':
      return { label: 'Errore', cls: 'bg-rose-500/20 text-rose-200 border-rose-400/35' };
    case '7x30_started':
    case '7x30_won':
    case '7x30_lost':
      return { label: '7x30', cls: 'bg-fuchsia-500/20 text-fuchsia-200 border-fuchsia-400/35' };
    case 'room_closed_admin':
      return { label: 'Chiusa Admin', cls: 'bg-rose-600/25 text-rose-200 border-rose-400/45' };
    case 'room_closed_inactivity':
      return { label: 'Timeout', cls: 'bg-amber-600/20 text-amber-200 border-amber-400/35' };
    case 'room_closed_manual':
      return { label: 'Chiusa', cls: 'bg-white/10 text-white/70 border-white/15' };
    case 'youtube_search':
      return { label: 'YouTube', cls: 'bg-red-500/20 text-red-200 border-red-400/35' };
  }
}

export function AdminView({ onExitHome }: AdminViewProps) {
  const [unlocked, setUnlocked] = useState<boolean>(() => isAdminSessionUnlocked());
  const [adminIdentInput, setAdminIdentInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const [store, setStore] = useState<TelemetryStore>(() => getTelemetrySnapshot());
  const [accounts, setAccounts] = useState(() => listAccountSummaries());
  const [tab, setTab] = useState<'rooms' | 'analytics' | 'users' | 'events'>('rooms');
  const [roomFilter, setRoomFilter] = useState<'all' | RoomLifecycleStatus>('all');
  const [expandedRoomLogsId, setExpandedRoomLogsId] = useState<string | null>(null);
  const [eventRoomFilter, setEventRoomFilter] = useState<string>('all'); // 'all' | 'global' | roomCode
  const [showPassChange, setShowPassChange] = useState(false);
  const [newPass, setNewPass] = useState('');
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  // Admin Users Management State
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'all' | UserRole>('all');
  const [showCreateUserForm, setShowCreateUserForm] = useState(false);
  const [newUserUsername, setNewUserUsername] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserDisplayName, setNewUserDisplayName] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('user');
  const [userActionError, setUserActionError] = useState<string | null>(null);
  const [resetPwUserId, setResetPwUserId] = useState<string | null>(null);
  const [resetPwValue, setResetPwValue] = useState('');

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

  const handleCloseActiveRoom = (room: TelemetryRoomRecord) => {
    if (!window.confirm(`Chiudere forzatamente la stanza ${room.roomCode} e disconnettere tutti i giocatori?`)) {
      return;
    }
    const reason = "La stanza è stata chiusa dall'amministratore.";
    telemetryAdminCloseRoom(room.id, room.roomCode);
    publishAdminCloseRoomRemote(room.roomCode, reason);
    setStore(getTelemetrySnapshot());
    flashNotice(`Stanza ${room.roomCode} chiusa dall'Admin.`);
  };

  const handleCloseAllActiveRooms = () => {
    const active = store.rooms.filter((r) => r.status !== 'closed');
    if (active.length === 0) return;
    if (!window.confirm(`Chiudere tutte le ${active.length} stanze attive e disconnettere tutti i giocatori?`)) {
      return;
    }
    const reason = "La stanza è stata chiusa dall'amministratore.";
    for (const r of active) {
      telemetryAdminCloseRoom(r.id, r.roomCode);
      publishAdminCloseRoomRemote(r.roomCode, reason);
    }
    setStore(getTelemetrySnapshot());
    flashNotice(`${active.length} ${active.length === 1 ? 'stanza chiusa' : 'stanze chiuse'} dall'Admin.`);
  };

  const handleClearAllLogs = () => {
    if (store.events.length === 0) return;
    if (!window.confirm(`Cancellare tutti i ${store.events.length} log eventi registrati?`)) return;
    telemetryClearAllEvents();
    setStore(getTelemetrySnapshot());
    flashNotice('Tutti i log eventi sono stati cancellati.');
  };

  const handleClearRoomLogs = (room: TelemetryRoomRecord) => {
    if (!window.confirm(`Cancellare tutti i log della stanza ${room.roomCode}?`)) return;
    telemetryClearRoomEvents(room.id, room.roomCode);
    setStore(getTelemetrySnapshot());
    flashNotice(`Log della stanza ${room.roomCode} cancellati.`);
  };

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setChecking(true);
    try {
      const ok = await verifyAdminPassword(passwordInput, adminIdentInput);
      if (ok) {
        setUnlocked(true);
        setPasswordInput('');
        setAdminIdentInput('');
        setStore(getTelemetrySnapshot());
        setAccounts(listAccountSummaries());
      } else {
        setAuthError('Credenziali Admin non valide.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Accesso temporaneamente bloccato.');
    } finally {
      setChecking(false);
    }
  };

  const handleAdminCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setUserActionError(null);
    try {
      const created = await adminCreateUser({
        username: newUserUsername,
        email: newUserEmail,
        password: newUserPassword,
        displayName: newUserDisplayName || newUserUsername,
        role: newUserRole,
      });
      setAccounts(listAccountSummaries());
      setNewUserUsername('');
      setNewUserEmail('');
      setNewUserDisplayName('');
      setNewUserPassword('');
      setNewUserRole('user');
      setShowCreateUserForm(false);
      flashNotice(`Account @${created.username} (${created.role === 'admin' ? 'Admin' : 'Utente'}) creato!`);
    } catch (err) {
      setUserActionError(err instanceof Error ? err.message : 'Errore creazione account.');
    }
  };

  const handleResetSingleUserPw = async (userId: string) => {
    setUserActionError(null);
    try {
      await adminResetUserPassword(userId, resetPwValue);
      setResetPwUserId(null);
      setResetPwValue('');
      flashNotice('Password account aggiornata.');
    } catch (err) {
      setUserActionError(err instanceof Error ? err.message : 'Errore aggiornamento password.');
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
    a.download = `songshot-admin-report-${new Date().toISOString().slice(0, 10)}.json`;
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

          <form onSubmit={handleUnlock} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Username o Email Admin
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-white/40 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={adminIdentInput}
                  onChange={(e) => setAdminIdentInput(e.target.value)}
                  placeholder="es. admin_songuess o admin@..."
                  autoComplete="username"
                  autoFocus
                  className="w-full rounded-2xl bg-black/45 border border-white/20 pl-10 pr-4 py-3 text-sm font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-cyan-400"
                />
              </div>
            </div>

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
                  autoComplete="current-password"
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
  const activeRoomsCount = computed.waitingRooms.length + computed.playingRooms.length;
  const distinctEventRoomCodes = useMemo(() => {
    const codes = new Set<string>();
    store.rooms.forEach((r) => codes.add(r.roomCode));
    store.events.forEach((ev) => {
      if (ev.roomCode) codes.add(ev.roomCode);
    });
    return Array.from(codes);
  }, [store.rooms, store.events]);
  const filteredEvents = useMemo(() => {
    if (eventRoomFilter === 'all') return store.events;
    if (eventRoomFilter === 'global') return store.events.filter((ev) => !ev.roomCode);
    return store.events.filter((ev) => ev.roomCode === eventRoomFilter);
  }, [store.events, eventRoomFilter]);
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

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                setStore(getTelemetrySnapshot());
                setAccounts(listAccountSummaries());
                flashNotice('Statistiche aggiornate!');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 px-2.5 sm:px-3 py-1.5 text-xs font-bold cursor-pointer transition"
              title="Aggiorna statistiche"
            >
              <RefreshCw className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Aggiorna</span>
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-cyan-200 cursor-pointer transition"
              title="Scarica Report JSON"
            >
              <Download className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Report JSON</span>
            </button>
            <button
              type="button"
              onClick={() => setShowPassChange((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 px-2.5 sm:px-3 py-1.5 text-xs font-bold cursor-pointer transition"
              title="Cambia Password Admin"
            >
              <KeyRound className="w-3.5 h-3.5 text-amber-300" /> <span className="hidden sm:inline">Password</span>
            </button>
            <button
              type="button"
              onClick={() => {
                lockAdminSession();
                setUnlocked(false);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 px-2.5 sm:px-3 py-1.5 text-xs font-bold text-rose-200 cursor-pointer transition"
              title="Blocca console Admin"
            >
              <Lock className="w-3.5 h-3.5" /> <span className="hidden sm:inline">Blocca</span>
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
                  flashNotice('Statistiche azzerate.');
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/40 px-3 py-2 text-xs font-bold text-rose-200 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Azzera Statistiche
            </button>
          </form>
        )}

        {/* Primary KPI Grid */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
          <div className="stage-card rounded-2xl p-3 sm:p-4 border-amber-400/35">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-amber-200/80 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400 shrink-0" /> <span className="truncate">In Attesa</span>
            </div>
            <div className="font-display text-2xl sm:text-4xl font-extrabold text-amber-300 tabular-nums mt-1">
              {computed.waitingRooms.length}
            </div>
            <div className="text-[10px] sm:text-[11px] text-white/55 mt-0.5">In Lobby pronte ad avviare</div>
          </div>

          <div className="stage-card rounded-2xl p-3 sm:p-4 border-emerald-400/35">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-emerald-200/80 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" /> <span className="truncate">In Partita</span>
            </div>
            <div className="font-display text-2xl sm:text-4xl font-extrabold text-emerald-300 tabular-nums mt-1">
              {computed.playingRooms.length}
            </div>
            <div className="text-[10px] sm:text-[11px] text-white/55 mt-0.5">
              {computed.livePlayersNow} giocatori online ora
            </div>
          </div>

          <div className="stage-card rounded-2xl p-3 sm:p-4 border-fuchsia-400/35">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-fuchsia-200/80 flex items-center gap-1.5">
              <Tv className="w-3.5 h-3.5 text-fuchsia-400 shrink-0" /> <span className="truncate">Stanze Create</span>
            </div>
            <div className="font-display text-2xl sm:text-4xl font-extrabold text-white tabular-nums mt-1">
              {store.totals.roomsCreated}
            </div>
            <div className="text-[10px] sm:text-[11px] text-white/55 mt-0.5">
              +{computed.roomsToday} oggi • {store.totals.roomsClosedInactivity} timeout
            </div>
          </div>

          <div className="stage-card rounded-2xl p-3 sm:p-4 border-cyan-400/35">
            <div className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-cyan-200/80 flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-cyan-400 shrink-0" /> <span className="truncate">Ingressi</span>
            </div>
            <div className="font-display text-2xl sm:text-4xl font-extrabold text-cyan-200 tabular-nums mt-1">
              {store.totals.totalPlayerJoins}
            </div>
            <div className="text-[10px] sm:text-[11px] text-white/55 mt-0.5">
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

        {/* Navigation Tabs (swipeable on mobile) */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap">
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
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 sm:px-4 py-2 text-xs font-extrabold cursor-pointer transition ${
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
          <div key="adm-rooms" className="animate-tab-enter stage-card rounded-3xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-white">Registro Stanze</h2>
                {activeRoomsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleCloseAllActiveRooms}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/25 hover:bg-rose-600/45 border border-rose-400/50 px-2.5 py-1 text-xs font-extrabold text-rose-200 cursor-pointer transition"
                    title="Chiude forzatamente tutte le stanze attualmente aperte"
                  >
                    <Power className="w-3.5 h-3.5" /> Chiudi tutte le attive ({activeRoomsCount})
                  </button>
                )}
              </div>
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
              <div className="space-y-2.5 max-h-[560px] overflow-y-auto pr-1">
                {filteredRooms.map((r) => {
                  const roomLogs = getEventsForRoom(store, r);
                  const isExpanded = expandedRoomLogsId === r.id;
                  const isActive = r.status !== 'closed';

                  return (
                    <div
                      key={r.id}
                      className="rounded-2xl border border-white/10 bg-black/30 overflow-hidden"
                    >
                      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="font-display text-base font-extrabold tracking-widest text-cyan-200 rounded-lg bg-cyan-500/15 border border-cyan-400/35 px-2.5 py-1 shrink-0">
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
                                    : r.closedReason === 'admin'
                                    ? 'bg-rose-500/20 text-rose-200 border border-rose-400/35'
                                    : 'bg-white/10 text-white/60'
                                }`}
                              >
                                {r.status === 'playing'
                                  ? 'In partita'
                                  : r.status === 'waiting'
                                  ? 'In attesa'
                                  : r.closedReason === 'inactivity'
                                  ? 'Chiusa (inattività)'
                                  : r.closedReason === 'admin'
                                  ? 'Chiusa (Admin)'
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

                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <div className="text-right mr-1">
                            <div className="font-bold text-white">
                              {r.status === 'closed' ? r.totalPlayersJoined : `${r.connectedPlayers} / ${r.totalPlayersJoined}`}{' '}
                              giocatori
                            </div>
                            <div className="text-[11px] text-white/55">
                              {r.roundsPlayed} round ({r.correctAnswers} ✓ / {r.wrongAnswers} ✗)
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => setExpandedRoomLogsId(isExpanded ? null : r.id)}
                            className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                              isExpanded
                                ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-200'
                                : 'border-white/15 bg-white/8 text-white/80 hover:bg-white/15'
                            }`}
                            title="Mostra i log di questa stanza"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            Log ({roomLogs.length})
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </button>

                          {isActive ? (
                            <button
                              type="button"
                              onClick={() => handleCloseActiveRoom(r)}
                              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 text-xs font-extrabold shadow cursor-pointer transition"
                              title="Chiudi subito questa stanza attiva"
                            >
                              <Power className="w-3.5 h-3.5" /> Chiudi stanza
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                telemetryDeleteClosedRoom(r.id);
                                if (expandedRoomLogsId === r.id) setExpandedRoomLogsId(null);
                                setStore(getTelemetrySnapshot());
                              }}
                              className="p-1.5 rounded-xl bg-white/6 hover:bg-rose-500/25 text-white/45 hover:text-rose-200 cursor-pointer transition"
                              title="Rimuovi stanza chiusa dallo storico"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Expandable Per-Room Event Logs Panel */}
                      {isExpanded && (
                        <div className="border-t border-white/10 bg-[#070518]/80 px-4 py-3 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                              <Activity className="w-3.5 h-3.5" /> Log Stanza {r.roomCode} ({roomLogs.length})
                            </span>
                            {roomLogs.length > 0 && (
                              <button
                                type="button"
                                onClick={() => handleClearRoomLogs(r)}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/35 px-2.5 py-1 text-[11px] font-bold text-rose-200 cursor-pointer transition"
                              >
                                <Trash2 className="w-3 h-3" /> Cancella log stanza
                              </button>
                            )}
                          </div>

                          {roomLogs.length === 0 ? (
                            <div className="text-xs text-white/45 py-2 text-center">
                              Nessun evento registrato per questa stanza.
                            </div>
                          ) : (
                            <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
                              {roomLogs.map((ev) => {
                                const badge = getEventBadge(ev.type);
                                return (
                                  <div
                                    key={ev.id}
                                    className="rounded-lg border border-white/8 bg-white/[0.03] px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
                                      <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${badge.cls}`}>
                                        {badge.label}
                                      </span>
                                      <span className="text-white/85 break-words">{ev.detail}</span>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <span className="text-[10px] font-mono text-white/45">{formatDateTime(ev.at)}</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          telemetryDeleteEvent(ev.id);
                                          setStore(getTelemetrySnapshot());
                                        }}
                                        className="p-0.5 rounded hover:bg-rose-500/25 text-white/35 hover:text-rose-200 cursor-pointer"
                                        title="Elimina questo log"
                                      >
                                        <X className="w-3 h-3" />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* === TAB 2: ANALYTICS CHARTS === */}
        {tab === 'analytics' && (
          <div key="adm-analytics" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-4">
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

        {/* === TAB 3: REGISTERED USERS & ADMIN MANAGEMENT === */}
        {tab === 'users' && (() => {
          const filteredAccounts = accounts.filter((acc) => {
            if (userRoleFilter !== 'all' && acc.role !== userRoleFilter) return false;
            const q = userSearch.trim().toLowerCase();
            if (!q) return true;
            return (
              acc.username.toLowerCase().includes(q) ||
              acc.email.toLowerCase().includes(q) ||
              acc.displayName.toLowerCase().includes(q)
            );
          });
          const adminCount = accounts.filter((a) => a.role === 'admin').length;
          const standardCount = accounts.length - adminCount;

          return (
            <div key="adm-users" className="animate-tab-enter stage-card rounded-3xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <h2 className="font-display text-lg font-bold text-white">
                    Gestione Utenti & Admin ({accounts.length})
                  </h2>
                  <p className="text-[11px] text-white/55">
                    {adminCount} Admin • {standardCount} Utenti standard • Username ed email univoci
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setShowCreateUserForm((v) => !v);
                      setUserActionError(null);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-cyan-500 hover:brightness-110 text-white px-3 py-1.5 text-xs font-extrabold cursor-pointer transition shadow"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Nuovo Account
                  </button>
                  {standardCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Eliminare tutti i ${standardCount} utenti standard mantenendo gli Admin?`)) {
                          const removed = adminResetAllStandardUsers();
                          setAccounts(listAccountSummaries());
                          flashNotice(`${removed} account standard rimossi.`);
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 px-2.5 py-1.5 text-xs font-bold text-amber-200 cursor-pointer transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Svuota Utenti
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      if (
                        window.confirm(
                          'Resettare TUTTI gli account e ripristinare solo il profilo Admin principale?'
                        )
                      ) {
                        adminFactoryResetAllAccounts();
                        setAccounts(listAccountSummaries());
                        flashNotice('Account resettati: ripristinato solo il profilo Admin principale.');
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-rose-600/25 hover:bg-rose-600/40 border border-rose-400/45 px-2.5 py-1.5 text-xs font-bold text-rose-200 cursor-pointer transition"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> Reset Completo
                  </button>
                </div>
              </div>

              {userActionError && (
                <div className="rounded-xl border border-rose-400/45 bg-rose-500/20 px-3.5 py-2 text-xs font-bold text-rose-200">
                  {userActionError}
                </div>
              )}

              {/* Inline Create User / Admin Form */}
              {showCreateUserForm && (
                <form
                  onSubmit={handleAdminCreateUser}
                  className="rounded-2xl border border-cyan-400/40 bg-black/45 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between text-xs font-extrabold text-cyan-200">
                    <span className="inline-flex items-center gap-1.5">
                      <UserPlus className="w-4 h-4" /> Crea Nuovo Utente o Admin
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCreateUserForm(false)}
                      className="text-white/55 hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                    <input
                      type="text"
                      value={newUserUsername}
                      onChange={(e) => setNewUserUsername(e.target.value.replace(/\s+/g, '').slice(0, 24))}
                      placeholder="Username univoco *"
                      required
                      minLength={3}
                      className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                    />
                    <input
                      type="email"
                      value={newUserEmail}
                      onChange={(e) => setNewUserEmail(e.target.value.trim().slice(0, 120))}
                      placeholder="Email univoca *"
                      required
                      className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
                    />
                    <input
                      type="text"
                      value={newUserDisplayName}
                      onChange={(e) => setNewUserDisplayName(e.target.value.slice(0, 18))}
                      placeholder="Nome visualizzato"
                      className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-fuchsia-400"
                    />
                    <input
                      type="password"
                      value={newUserPassword}
                      onChange={(e) => setNewUserPassword(e.target.value.slice(0, 64))}
                      placeholder="Password (min. 6) *"
                      required
                      minLength={6}
                      className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-amber-400"
                    />
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                      className="rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs font-bold text-white focus:outline-none focus:border-fuchsia-400 cursor-pointer"
                    >
                      <option value="user">Ruolo: Utente</option>
                      <option value="admin">Ruolo: Admin</option>
                    </select>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      className="rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs px-4 py-2 cursor-pointer transition"
                    >
                      Crea Account
                    </button>
                  </div>
                </form>
              )}

              {/* Search & Role Filter */}
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Cerca per username, email o nome..."
                    className="w-full rounded-xl bg-black/45 border border-white/12 pl-8 pr-8 py-2 text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-cyan-400"
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/50 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'all', label: `Tutti (${accounts.length})` },
                      { id: 'admin', label: `Admin (${adminCount})` },
                      { id: 'user', label: `Utenti (${standardCount})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setUserRoleFilter(f.id)}
                      className={`rounded-xl px-3 py-2 text-xs font-bold cursor-pointer transition ${
                        userRoleFilter === f.id
                          ? 'bg-cyan-500 text-slate-950'
                          : 'bg-white/8 text-white/70 hover:bg-white/15'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredAccounts.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
                  Nessun account trovato con questi criteri.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                  {filteredAccounts.map((acc) => (
                    <div
                      key={acc.id}
                      className={`rounded-2xl border p-3.5 space-y-2.5 ${
                        acc.role === 'admin'
                          ? 'border-fuchsia-400/45 bg-fuchsia-950/20'
                          : 'border-white/10 bg-black/30'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2.5">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlayerAvatar
                            avatar={acc.avatar}
                            name={acc.displayName}
                            className="w-10 h-10 text-xl border border-fuchsia-400/40 bg-fuchsia-500/20 shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-sm text-white truncate">{acc.displayName}</span>
                              {acc.role === 'admin' && (
                                <span className="rounded bg-fuchsia-500/30 border border-fuchsia-400/50 px-1.5 py-0.5 text-[9px] font-black uppercase text-fuchsia-200">
                                  Admin
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-cyan-200/80 truncate">@{acc.username}</div>
                            <div className="text-[10px] text-white/50 inline-flex items-center gap-1 truncate max-w-full">
                              <Mail className="w-2.5 h-2.5 shrink-0" /> {acc.email}
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-300">
                            <Crown className="w-3.5 h-3.5" /> Lv.{acc.level}
                          </div>
                          <div className="text-[11px] text-white/65 font-mono">
                            {acc.totalScore.toLocaleString('it-IT')} pt
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-white/50 pt-1 border-t border-white/8">
                        <span>
                          {acc.gamesPlayed} partite • {acc.savedPlaylistsCount} scalette
                        </span>
                        <span>Ultimo accesso: {formatDateTime(acc.lastLoginAt)}</span>
                      </div>

                      {resetPwUserId === acc.id ? (
                        <div className="flex items-center gap-1.5 pt-1">
                          <input
                            type="password"
                            value={resetPwValue}
                            onChange={(e) => setResetPwValue(e.target.value)}
                            placeholder="Nuova password (min. 6)"
                            minLength={6}
                            className="flex-1 rounded-lg bg-black/55 border border-amber-400/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handleResetSingleUserPw(acc.id)}
                            className="rounded-lg bg-emerald-500 text-slate-950 font-black text-[11px] px-2.5 py-1.5 cursor-pointer"
                          >
                            Salva
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setResetPwUserId(null);
                              setResetPwValue('');
                            }}
                            className="p-1.5 rounded-lg bg-white/10 text-white/70 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setUserActionError(null);
                              try {
                                const nextRole = adminToggleUserRole(acc.id);
                                setAccounts(listAccountSummaries());
                                flashNotice(
                                  `@${acc.username} ora ha ruolo ${nextRole === 'admin' ? 'Admin' : 'Utente'}.`
                                );
                              } catch (err) {
                                setUserActionError(err instanceof Error ? err.message : 'Operazione non consentita.');
                              }
                            }}
                            className="rounded-lg border border-white/12 bg-white/6 hover:bg-white/14 px-2 py-1 text-[10px] font-bold text-white/80 cursor-pointer transition"
                          >
                            {acc.role === 'admin' ? 'Rimuovi Admin' : 'Promuovi Admin'}
                          </button>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setResetPwUserId(acc.id);
                                setResetPwValue('');
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/35 px-2 py-1 text-[10px] font-bold text-amber-200 cursor-pointer"
                              title="Reimposta password"
                            >
                              <KeyRound className="w-3 h-3" /> Password
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setUserActionError(null);
                                if (!window.confirm(`Eliminare definitivamente l'account @${acc.username}?`)) return;
                                try {
                                  adminDeleteUser(acc.id);
                                  setAccounts(listAccountSummaries());
                                  flashNotice(`Account @${acc.username} eliminato.`);
                                } catch (err) {
                                  setUserActionError(err instanceof Error ? err.message : 'Impossibile eliminare.');
                                }
                              }}
                              className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/35 text-rose-300 cursor-pointer"
                              title="Elimina account"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })()}

        {/* === TAB 4: LIVE EVENT LOG === */}
        {tab === 'events' && (
          <div key="adm-events" className="animate-tab-enter stage-card rounded-3xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-white">
                  Log Eventi in Tempo Reale ({filteredEvents.length})
                </h2>

                {/* Filter logs by individual room */}
                <select
                  value={eventRoomFilter}
                  onChange={(e) => setEventRoomFilter(e.target.value)}
                  className="rounded-xl bg-black/50 border border-white/15 px-3 py-1.5 text-xs font-bold text-cyan-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                  aria-label="Filtra log per stanza"
                >
                  <option value="all">Tutte le stanze ({store.events.length})</option>
                  <option value="global">Solo eventi globali</option>
                  {distinctEventRoomCodes.map((code) => (
                    <option key={code} value={code}>
                      Stanza {code} ({store.events.filter((e) => e.roomCode === code).length})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {eventRoomFilter !== 'all' && eventRoomFilter !== 'global' && filteredEvents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const roomObj = store.rooms.find((r) => r.roomCode === eventRoomFilter);
                      if (!window.confirm(`Cancellare tutti i log della stanza ${eventRoomFilter}?`)) return;
                      telemetryClearRoomEvents(roomObj?.id ?? '', eventRoomFilter);
                      setStore(getTelemetrySnapshot());
                      flashNotice(`Log della stanza ${eventRoomFilter} cancellati.`);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/40 px-3 py-1.5 text-xs font-bold text-amber-200 cursor-pointer transition"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Cancella log {eventRoomFilter}
                  </button>
                )}

                <button
                  type="button"
                  disabled={store.events.length === 0}
                  onClick={handleClearAllLogs}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600/25 hover:bg-rose-600/45 disabled:opacity-40 border border-rose-400/45 px-3 py-1.5 text-xs font-extrabold text-rose-200 cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Cancella tutti i log
                </button>
              </div>
            </div>

            {filteredEvents.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/15 p-6 text-center text-xs text-white/55">
                Nessun evento registrato per il filtro selezionato.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[520px] overflow-y-auto pr-1">
                {filteredEvents.map((ev) => {
                  const badge = getEventBadge(ev.type);
                  return (
                    <div
                      key={ev.id}
                      className="rounded-xl border border-white/8 bg-black/30 px-3.5 py-2 flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        {ev.roomCode && (
                          <button
                            type="button"
                            onClick={() => setEventRoomFilter(ev.roomCode!)}
                            className="font-display text-[11px] font-bold text-cyan-300 bg-cyan-500/15 hover:bg-cyan-500/30 px-1.5 py-0.5 rounded shrink-0 cursor-pointer transition"
                            title={`Filtra log per stanza ${ev.roomCode}`}
                          >
                            {ev.roomCode}
                          </button>
                        )}
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold shrink-0 ${badge.cls}`}>
                          {badge.label}
                        </span>
                        <span className="text-white/85 break-words">{ev.detail}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] font-mono text-white/45">{formatDateTime(ev.at)}</span>
                        <button
                          type="button"
                          onClick={() => {
                            telemetryDeleteEvent(ev.id);
                            setStore(getTelemetrySnapshot());
                          }}
                          className="p-1 rounded-lg hover:bg-rose-500/25 text-white/35 hover:text-rose-200 cursor-pointer transition"
                          title="Elimina questo evento"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </main>
    </div>
  );
}
