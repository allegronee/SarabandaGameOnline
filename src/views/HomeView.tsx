import { useEffect, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Crown,
  Database,
  Eye,
  Flame,
  ListMusic,
  LogIn,
  Maximize2,
  Mic,
  Music2,
  Play,
  QrCode,
  RotateCcw,
  Shield,
  SkipForward,
  Sliders,
  Smartphone,
  Sparkles,
  Timer,
  Tv,
  Users,
  Volume2,
  Wifi,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  clearDirectorSession,
  clearHostSession,
  clearPlayerSession,
  getResumableSessions,
  type AnySavedSession,
} from '../utils/session';
import {
  computeLevelInfo,
  getActiveAccount,
  subscribeAccountChanges,
  type UserProfile,
} from '../utils/accounts';
import { GAME_MODE_OPTIONS, SCORING_MODE_OPTIONS } from '../utils/gameModes';
import { CATEGORY_PRESETS } from '../utils/playlist';
import {
  getAllCommunityPlaylists,
  getAllDatabaseSongs,
  loadCustomPresets,
} from '../utils/songDatabase';
import { AuthModal } from '../components/AuthModal';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { ProfileModal } from '../components/ProfileModal';

interface HomeViewProps {
  onSelectMode: (mode: 'host' | 'play' | 'director') => void;
  onJoinRoomCode?: (roomCode: string) => void;
  onResumeSession: (session: AnySavedSession) => void;
  onOpenAdmin: () => void;
}

type PreviewTabId = 'stage' | 'player' | 'director' | 'modes' | 'library';

function formatTimeAgo(ts: number): string {
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'pochi secondi fa';
  if (diffMin === 1) return '1 minuto fa';
  if (diffMin < 60) return `${diffMin} minuti fa`;
  const hours = Math.floor(diffMin / 60);
  return hours === 1 ? '1 ora fa' : `${hours} ore fa`;
}

const DEMO_EQ_HEIGHTS = [24, 52, 78, 62, 90, 48, 84, 96, 70, 58, 88, 74, 42, 66, 82, 54, 72, 36];

export function HomeView({
  onSelectMode,
  onJoinRoomCode,
  onResumeSession,
  onOpenAdmin,
}: HomeViewProps) {
  const [resumable, setResumable] = useState<AnySavedSession[]>(() => getResumableSessions());
  const [account, setAccount] = useState<UserProfile | null>(() => getActiveAccount());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Quick PIN Join from Home
  const [quickPin, setQuickPin] = useState('');

  // Interactive Showcase State
  const [previewTab, setPreviewTab] = useState<PreviewTabId>('stage');
  const [demoStyle, setDemoStyle] = useState<'normal' | 'instrumental' | 'reverse'>('reverse');
  const [heroPhoneView, setHeroPhoneView] = useState<'buzzer' | 'view' | 'quiz'>('buzzer');
  const [playerPreviewMode, setPlayerPreviewMode] = useState<'buzzer' | 'view' | 'quiz'>('view');
  const [directorPreviewTab, setDirectorPreviewTab] = useState<'live' | 'playlist'>('live');
  const [demoTimelinePct, setDemoTimelinePct] = useState(42);
  const [demoQuizPick, setDemoQuizPick] = useState<string | null>(null);
  const [demoBuzzMs, setDemoBuzzMs] = useState<number | null>(null);
  const [eqTick, setEqTick] = useState(0);

  const dbSongsCount = getAllDatabaseSongs().length;
  const customPresetsCount = loadCustomPresets().length;
  const communityPreview = getAllCommunityPlaylists().slice(0, 3);

  useEffect(() => {
    return subscribeAccountChanges(() => setAccount(getActiveAccount()));
  }, []);

  // Gentle equalizer bar animation for the live stage preview
  useEffect(() => {
    const id = window.setInterval(() => setEqTick((t) => (t + 1) % 1000), 220);
    return () => window.clearInterval(id);
  }, []);

  const levelInfo = account ? computeLevelInfo(account.stats.xp) : null;

  const handleDismissSession = (session: AnySavedSession) => {
    if (session.role === 'host') clearHostSession();
    else if (session.role === 'player') clearPlayerSession();
    else clearDirectorSession();
    setResumable(getResumableSessions());
  };

  const handleQuickPinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = quickPin.trim().toUpperCase();
    if (!clean) {
      onSelectMode('play');
      return;
    }
    if (onJoinRoomCode) onJoinRoomCode(clean);
    else onSelectMode('play');
  };

  const triggerDemoBuzz = () => {
    const ms = 680 + Math.floor(Math.random() * 1450);
    setDemoBuzzMs(ms);
    window.setTimeout(() => setDemoBuzzMs(null), 2600);
  };

  const triggerDemoQuizPick = (id: string) => {
    setDemoQuizPick(id);
    window.setTimeout(() => setDemoQuizPick(null), 2200);
  };

  const demoQuizOptions = [
    { id: 'A', label: 'Bohemian Rhapsody', artist: 'Queen', correct: true, color: 'bg-rose-600/90 border-rose-300/60 text-white' },
    { id: 'B', label: 'Blinding Lights', artist: 'The Weeknd', correct: false, color: 'bg-blue-600/90 border-blue-300/60 text-white' },
    { id: 'C', label: 'Albachiara', artist: 'Vasco Rossi', correct: false, color: 'bg-amber-500/90 border-amber-200/70 text-slate-950' },
    { id: 'D', label: 'Take On Me', artist: 'a-ha', correct: false, color: 'bg-emerald-500/90 border-emerald-200/70 text-slate-950' },
  ] as const;

  return (
    <div className="min-h-dvh flex flex-col relative overflow-x-clip">
      {/* Subtle Ambient Studio Spotlights */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="animate-float-slow absolute -top-24 left-1/4 w-96 h-96 rounded-full bg-fuchsia-600/15 blur-[120px]" />
        <div className="animate-float-slow absolute bottom-10 right-1/5 w-80 h-80 rounded-full bg-cyan-500/12 blur-[110px]" />
      </div>

      {/* Sticky Studio Navbar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08051f]/85 backdrop-blur-md px-4 sm:px-6 lg:px-10 py-3">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-400 via-fuchsia-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-fuchsia-500/30">
              <Music2 className="w-5 h-5 text-white" />
            </div>
            <div className="leading-tight">
              <div className="font-display text-lg sm:text-xl font-black tracking-wide bg-gradient-to-r from-amber-300 via-fuchsia-300 to-cyan-300 bg-clip-text text-transparent">
                SONGUESS
              </div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50 hidden sm:block">
                Live Music Quiz Studio
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => onSelectMode('host')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 hover:brightness-110 px-3.5 py-2 text-xs font-extrabold text-white shadow cursor-pointer transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> Crea Partita
            </button>

            {account && levelInfo ? (
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-fuchsia-400/40 bg-white/[0.06] hover:bg-white/12 px-3 py-1.5 text-left transition cursor-pointer"
              >
                <PlayerAvatar
                  avatar={account.avatar}
                  name={account.displayName}
                  className="w-7 h-7 text-base border border-fuchsia-400/50 bg-fuchsia-500/20"
                />
                <div className="leading-tight hidden sm:block">
                  <div className="text-xs font-extrabold text-white flex items-center gap-1">
                    {account.displayName}
                    <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/25 px-1 text-[9px] text-amber-200">
                      <Crown className="w-2.5 h-2.5" /> {levelInfo.level}
                    </span>
                  </div>
                  <div className="text-[10px] text-white/55">
                    {account.stats.totalScore.toLocaleString('it-IT')} pt
                  </div>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-2 text-xs font-extrabold text-cyan-100 transition cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-cyan-300" /> Accedi
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAdmin}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/12 text-white/40 hover:text-fuchsia-300 transition cursor-pointer"
              title="Area riservata Admin"
            >
              <Shield className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-10 space-y-10">
        {/* Resumable Active Sessions Banner */}
        {resumable.length > 0 && (
          <div className="space-y-2.5">
            {resumable.map((session) => {
              const isHost = session.role === 'host';
              const isPlayer = session.role === 'player';
              const accentClass = isHost
                ? 'border-fuchsia-400/60 bg-gradient-to-r from-fuchsia-950/80 via-indigo-950/75 to-amber-950/50'
                : isPlayer
                ? 'border-cyan-400/60 bg-gradient-to-r from-cyan-950/80 via-indigo-950/75 to-fuchsia-950/50'
                : 'border-amber-400/60 bg-gradient-to-r from-amber-950/80 via-indigo-950/75 to-rose-950/50';

              return (
                <div
                  key={`${session.role}-${session.roomCode}`}
                  className={`rounded-2xl border-2 p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xl ${accentClass}`}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-white/10 border border-white/15 flex items-center justify-center shrink-0 text-xl overflow-hidden">
                      {isPlayer ? (
                        <PlayerAvatar
                          avatar={session.avatar}
                          name={session.name}
                          className="w-11 h-11 text-xl rounded-xl"
                        />
                      ) : isHost ? (
                        <Tv className="w-5 h-5 text-fuchsia-300" />
                      ) : (
                        <Mic className="w-5 h-5 text-amber-300" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest rounded-md bg-white/15 px-2 py-0.5 text-white/90">
                          Partita interrotta
                        </span>
                        <span className="font-display text-sm font-extrabold tracking-widest text-cyan-200">
                          STANZA {session.roomCode}
                        </span>
                      </div>
                      <div className="text-sm font-bold text-white truncate mt-0.5">
                        {isPlayer && (
                          <>
                            Buzzer: {session.name}
                            {typeof session.lastScore === 'number' && (
                              <span className="text-amber-300 ml-1.5">({session.lastScore} pt)</span>
                            )}
                          </>
                        )}
                        {isHost && (
                          <>
                            Schermo TV / Host • {session.players.length}{' '}
                            {session.players.length === 1 ? 'giocatore' : 'giocatori'}
                          </>
                        )}
                        {session.role === 'director' && <>Regia Conduttore (PIN salvato)</>}
                      </div>
                      <div className="text-[11px] text-white/55">Aggiornata {formatTimeAgo(session.updatedAt)}</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onResumeSession(session)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:brightness-110 text-slate-950 font-extrabold text-sm px-4 py-2.5 shadow-lg cursor-pointer transition"
                    >
                      <RotateCcw className="w-4 h-4" />
                      {isHost ? 'Riapri Stanza' : 'Riconnetti'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDismissSession(session)}
                      className="p-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white cursor-pointer transition"
                      title="Scarta sessione salvata"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* HERO SECTION + QUICK PIN JOIN */}
        <section className="animate-fade-up grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-7 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/45 bg-fuchsia-500/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-[0.18em] text-fuchsia-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Quiz Musicale Live • Zero App da Installare
            </div>

            <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.4rem] font-black leading-[1.08] tracking-tight text-white">
              Il palco di{' '}
              <span className="bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
                SONGUESS
              </span>
              , con smartphone come buzzer!
            </h1>

            <p className="text-sm sm:text-base text-white/75 leading-relaxed max-w-2xl">
              Crea una partita guidata in 30 secondi: usa il Database Interno, le playlist della Community o i tuoi MP3,
              attiva <strong>Reverse PCM</strong> e <strong>Strumentale DSP</strong> generati in automatico dal
              programma, volume sempre normalizzato e gran finale <strong>7x30</strong>!
            </p>

            {/* Primary CTA + Inline Game PIN Entry */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onSelectMode('host')}
                className="inline-flex items-center justify-center gap-2.5 rounded-2xl border-b-4 border-fuchsia-900 bg-gradient-to-r from-amber-500 via-fuchsia-600 to-indigo-600 hover:brightness-110 active:translate-y-0.5 px-7 py-4 text-base font-black text-white shadow-xl shadow-fuchsia-500/30 cursor-pointer transition"
              >
                <Tv className="w-5 h-5" /> CREA NUOVA PARTITA <ArrowRight className="w-5 h-5" />
              </button>

              <form
                onSubmit={handleQuickPinSubmit}
                className="flex items-center gap-1.5 rounded-2xl border-2 border-cyan-400/45 bg-black/45 p-1.5 shadow-lg"
              >
                <input
                  type="text"
                  value={quickPin}
                  onChange={(e) => setQuickPin(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder="GAME PIN"
                  className="w-28 sm:w-32 bg-transparent px-3 py-2 font-display text-sm font-black tracking-[0.2em] text-cyan-200 placeholder:text-white/35 focus:outline-none text-center"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs sm:text-sm px-4 py-2.5 cursor-pointer transition shrink-0"
                >
                  Entra!
                </button>
              </form>
            </div>

            {/* Instant Capability Badges */}
            <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
              <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-violet-200">
                ⏪ Reverse PCM Reale
              </span>
              <span className="rounded-full border border-pink-400/40 bg-pink-500/15 px-3 py-1 text-pink-200">
                🎹 Strumentale DSP
              </span>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-emerald-200">
                🔊 Volume Auto-Normalizzato
              </span>
              <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-amber-200">
                🎛️ {GAME_MODE_OPTIONS.length} Modalità & Punti x2/x3
              </span>
              <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-cyan-200">
                📚 {dbSongsCount} Brani nel Database
              </span>
            </div>
          </div>

          {/* Right Hero: Live Synchronized TV/PC + Smartphone Multi-Screen Preview */}
          <div className="lg:col-span-6">
            <div className="stage-card rounded-3xl p-4 sm:p-5 border-2 border-fuchsia-400/40 shadow-2xl space-y-3.5 relative overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/45 px-2.5 py-0.5 font-extrabold text-fuchsia-100">
                  <Tv className="w-3 h-3" /> TV / PC + <Smartphone className="w-3 h-3 text-cyan-300" /> Smartphone Live
                </span>
                <div className="flex items-center gap-1">
                  <span className="rounded-full bg-amber-400 text-slate-950 px-2 py-0.5 text-[10px] font-black">
                    ⚡ PUNTI x2!
                  </span>
                  <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 px-2 py-0.5 text-[10px] font-bold">
                    🔊 Norm ON
                  </span>
                </div>
              </div>

              {/* Interactive Style Switcher right on Hero Preview */}
              <div className="flex items-center justify-center gap-1.5 rounded-xl bg-black/40 p-1 border border-white/10">
                {(
                  [
                    { id: 'normal', label: '🎵 Normale', active: 'bg-white/20 text-white' },
                    { id: 'instrumental', label: '🎹 Strumentale DSP', active: 'bg-pink-500 text-white' },
                    { id: 'reverse', label: '⏪ Reverse PCM', active: 'bg-violet-500 text-white' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setDemoStyle(s.id)}
                    className={`flex-1 rounded-lg py-1.5 px-2 text-[10px] sm:text-[11px] font-extrabold cursor-pointer transition ${
                      demoStyle === s.id ? s.active : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>

              {/* Synchronized TV Screen + Smartphone Mockup Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-stretch">
                {/* TV / Desktop Screen Preview */}
                <div className="sm:col-span-7 rounded-2xl bg-gradient-to-b from-[#0b0726] to-[#170c3d] border border-white/15 p-3.5 flex flex-col justify-between gap-3">
                  <div className="flex items-center justify-between text-[10px] font-bold text-white/60">
                    <span className="inline-flex items-center gap-1 text-fuchsia-200">
                      <Tv className="w-3 h-3" /> SCHERMO TV • 4/12
                    </span>
                    <span className="text-cyan-300 font-mono">00:18</span>
                  </div>

                  {/* Animated Equalizer */}
                  <div className="h-24 flex items-end justify-center gap-1 px-1">
                    {DEMO_EQ_HEIGHTS.map((baseH, idx) => {
                      const wave = Math.sin((eqTick + idx * 1.4) * 0.65) * 26;
                      const h = Math.max(14, Math.min(96, baseH + wave));
                      const barGrad =
                        demoStyle === 'reverse'
                          ? 'from-violet-500 to-cyan-300'
                          : demoStyle === 'instrumental'
                          ? 'from-pink-500 to-amber-300'
                          : 'from-fuchsia-500 to-amber-300';
                      return (
                        <div
                          key={idx}
                          style={{ height: `${h}%` }}
                          className={`flex-1 rounded-full bg-gradient-to-t ${barGrad} transition-all duration-200`}
                        />
                      );
                    })}
                  </div>

                  {demoBuzzMs !== null ? (
                    <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/55 px-2.5 py-2 flex items-center justify-between text-[11px] font-extrabold text-emerald-100 animate-pop-in">
                      <span>⚡ 🦊 Marco prenotato!</span>
                      <span className="font-display text-amber-300 tabular-nums">
                        {demoBuzzMs.toLocaleString('it-IT')} ms
                      </span>
                    </div>
                  ) : demoQuizPick ? (
                    <div
                      className={`rounded-xl border px-2.5 py-2 text-[11px] font-extrabold text-center animate-pop-in ${
                        demoQuizPick === 'A'
                          ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-100'
                          : 'bg-rose-500/20 border-rose-400/55 text-rose-100'
                      }`}
                    >
                      {demoQuizPick === 'A'
                        ? '✅ ESATTO! +200 pt (x2) a Marco!'
                        : '❌ Risposta errata — prova la A!'}
                    </div>
                  ) : (
                    <div className="text-[11px] font-bold text-white/75 truncate">
                      {demoStyle === 'reverse'
                        ? '⏪ Audio invertito in tempo reale...'
                        : demoStyle === 'instrumental'
                        ? '🎹 Voce rimossa — solo strumenti!'
                        : '🎵 Anti-spoiler attivo — premi sullo smartphone!'}
                    </div>
                  )}

                  {/* Mini Scoreboard Strip */}
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[10px]">
                    {[
                      { name: 'Marco', pts: 650, emoji: '🦊', accent: 'border-amber-400/45 bg-amber-500/12' },
                      { name: 'Giulia', pts: 520, emoji: '⚡', accent: 'border-cyan-400/35 bg-cyan-500/10' },
                      { name: 'Luca', pts: 400, emoji: '🎸', accent: 'border-fuchsia-400/35 bg-fuchsia-500/10' },
                    ].map((p, i) => (
                      <div key={p.name} className={`rounded-lg border px-1.5 py-1 ${p.accent}`}>
                        <div className="font-bold text-white truncate">
                          #{i + 1} {p.emoji} {p.name}
                        </div>
                        <div className="font-display font-black text-amber-300 tabular-nums">{p.pts} pt</div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Live Interactive Smartphone Mockup */}
                <div className="sm:col-span-5 flex justify-center">
                  <div className="w-full max-w-[230px] rounded-[1.8rem] border-[3px] border-white/25 bg-gradient-to-b from-[#130a36] via-[#0c0627] to-[#070319] p-2.5 shadow-2xl flex flex-col justify-between gap-2 relative">
                    {/* Smartphone Top Dynamic Island + Status Bar */}
                    <div className="flex items-center justify-between px-1.5 text-[9px] font-bold text-white/60">
                      <span>9:41</span>
                      <div className="w-14 h-3 rounded-full bg-black border border-white/15" />
                      <span className="inline-flex items-center gap-0.5 text-cyan-300">
                        <Wifi className="w-2.5 h-2.5" /> 5G
                      </span>
                    </div>

                    {/* Player Header + Mode Switcher inside Phone */}
                    <div className="flex items-center justify-between text-[9px] px-1">
                      <span className="font-extrabold text-white truncate">🦊 Marco</span>
                      <span className="rounded bg-amber-400/20 border border-amber-400/40 px-1.5 py-0.5 font-black text-amber-300">
                        650 pt
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-0.5 rounded-lg bg-white/8 p-0.5 text-[9px] font-extrabold">
                      {(
                        [
                          { id: 'buzzer', label: 'Buzzer' },
                          { id: 'view', label: 'View' },
                          { id: 'quiz', label: 'Quiz' },
                        ] as const
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setHeroPhoneView(m.id)}
                          className={`rounded-md py-1 cursor-pointer transition ${
                            heroPhoneView === m.id
                              ? 'bg-cyan-400 text-slate-950 shadow'
                              : 'text-white/65 hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>

                    {/* Smartphone Screen Content */}
                    {heroPhoneView === 'buzzer' && (
                      <div className="flex-1 flex flex-col items-center justify-center py-2 gap-2">
                        <button
                          type="button"
                          onClick={triggerDemoBuzz}
                          className="w-24 h-24 rounded-full bg-gradient-to-br from-rose-500 via-fuchsia-600 to-amber-500 border-[3px] border-white/45 shadow-[0_0_26px_rgba(244,63,94,0.6)] active:scale-90 flex flex-col items-center justify-center font-display text-sm font-black text-white cursor-pointer transition"
                        >
                          <Zap className="w-6 h-6 mb-0.5 fill-current" />
                          BUZZ!
                        </button>
                        <div className="text-[9px] font-bold text-cyan-200 text-center">
                          {demoBuzzMs ? `⚡ ${demoBuzzMs} ms!` : 'Tocca il buzzer live!'}
                        </div>
                      </div>
                    )}

                    {heroPhoneView === 'view' && (
                      <div className="flex-1 flex flex-col justify-between gap-2 py-1">
                        <div className="rounded-xl bg-black/50 border border-cyan-400/30 p-2 space-y-1.5">
                          <div className="flex items-center justify-between text-[8px] font-extrabold">
                            <span className="text-cyan-300 inline-flex items-center gap-0.5">
                              <Eye className="w-2.5 h-2.5" /> PALCO SYNC
                            </span>
                            <span className="text-emerald-300">🔊 Audio ON</span>
                          </div>
                          <div className="h-10 flex items-end justify-center gap-0.5">
                            {DEMO_EQ_HEIGHTS.slice(0, 12).map((baseH, idx) => {
                              const wave = Math.sin((eqTick + idx * 1.4) * 0.65) * 24;
                              const h = Math.max(16, Math.min(95, baseH + wave));
                              const barGrad =
                                demoStyle === 'reverse'
                                  ? 'from-violet-500 to-cyan-300'
                                  : demoStyle === 'instrumental'
                                  ? 'from-pink-500 to-amber-300'
                                  : 'from-fuchsia-500 to-amber-300';
                              return (
                                <div
                                  key={idx}
                                  style={{ height: `${h}%` }}
                                  className={`flex-1 rounded-full bg-gradient-to-t ${barGrad} transition-all duration-200`}
                                />
                              );
                            })}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={triggerDemoBuzz}
                          className="w-full rounded-xl bg-gradient-to-r from-rose-500 via-fuchsia-600 to-amber-500 py-2 font-display text-xs font-black text-white shadow-lg active:scale-95 cursor-pointer transition flex items-center justify-center gap-1"
                        >
                          <Zap className="w-3.5 h-3.5 fill-current" /> BUZZ ORA!
                        </button>
                      </div>
                    )}

                    {heroPhoneView === 'quiz' && (
                      <div className="flex-1 flex flex-col justify-center gap-1 py-0.5">
                        <div className="text-[8px] font-bold uppercase tracking-wider text-cyan-200 text-center">
                          Scegli dal telefono
                        </div>
                        <div className="grid grid-cols-1 gap-1">
                          {demoQuizOptions.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => triggerDemoQuizPick(opt.id)}
                              className={`rounded-lg border px-2 py-1 text-left text-[9px] font-black flex items-center gap-1.5 cursor-pointer active:scale-95 transition ${opt.color}`}
                            >
                              <span className="w-3.5 h-3.5 rounded bg-black/25 flex items-center justify-center text-[8px] shrink-0">
                                {opt.id}
                              </span>
                              <span className="truncate">{opt.label}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Smartphone Home Gesture Bar */}
                    <div className="w-16 h-1 rounded-full bg-white/25 mx-auto mt-0.5" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* INTERACTIVE FULL-APP SHOWCASE ("ANTEPRIMA DI TUTTO") */}
        <section className="stage-card rounded-3xl p-5 sm:p-7 space-y-5">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-cyan-300">
                Anteprima Interattiva Completa
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white mt-0.5">
                Scopri tutto ciò che puoi fare in SONGUESS
              </h2>
            </div>

            {/* 5 Showcase Category Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'stage', label: 'Palco TV & 7x30', icon: Tv },
                  { id: 'player', label: 'Buzzer & View', icon: Smartphone },
                  { id: 'director', label: 'Regia Mobile', icon: Mic },
                  { id: 'modes', label: `${GAME_MODE_OPTIONS.length} Modalità`, icon: Sliders },
                  { id: 'library', label: 'Database & Brani', icon: Database },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreviewTab(id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border border-b-2 px-3 py-2 text-xs font-extrabold cursor-pointer transition ${
                    previewTab === id
                      ? 'border-fuchsia-300 border-b-fuchsia-800 bg-fuchsia-600 text-white shadow-lg shadow-fuchsia-600/25'
                      : 'border-white/12 border-b-black/40 bg-white/5 text-white/75 hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" /> {label}
                </button>
              ))}
            </div>
          </div>

          {/* PREVIEW TAB 1: PALCO TV & 7x30 (con confronto Smartphone sincronizzato) */}
          {previewTab === 'stage' && (
            <div className="space-y-4">
              {/* Visual Split: TV Finale 7x30 + Smartphone Specchio Live */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center rounded-2xl border border-white/12 bg-black/30 p-4">
                <div className="lg:col-span-8 rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#160b3d] to-[#0a0624] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase tracking-wider">
                      <Flame className="w-4 h-4" /> Schermo TV • Sfida Finale 7x30
                    </span>
                    <span className="font-display text-xl font-black text-rose-300 tabular-nums">18.4s</span>
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                      <div
                        key={n}
                        className={`rounded-xl border py-2 text-center font-display text-xs font-black ${
                          n <= 3
                            ? 'border-emerald-400/60 bg-emerald-500/25 text-emerald-200'
                            : n === 4
                            ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-lg shadow-amber-400/30'
                            : 'border-white/12 bg-white/5 text-white/45'
                        }`}
                      >
                        {n <= 3 ? '✓' : `#${n}`}
                      </div>
                    ))}
                  </div>
                  <div className="text-[11px] text-white/70 flex flex-wrap items-center justify-between gap-2">
                    <span>Finalista: <strong className="text-white">🦊 Marco</strong> • 3/7 indovinate</span>
                    <span className="rounded-lg bg-white/10 px-2 py-0.5 font-bold text-amber-200">PASSO! ciclico</span>
                  </div>
                </div>

                {/* Synced Smartphone View of the same Stage */}
                <div className="lg:col-span-4 flex justify-center">
                  <div className="w-56 rounded-[1.7rem] border-[3px] border-white/25 bg-[#0b0524] p-3 shadow-2xl space-y-2.5">
                    <div className="flex items-center justify-between text-[8px] font-bold text-white/55 px-1">
                      <span>9:41</span>
                      <div className="w-12 h-2.5 rounded-full bg-black border border-white/15" />
                      <span className="text-cyan-300">5G</span>
                    </div>
                    <div className="flex items-center justify-between text-[9px] font-black">
                      <span className="text-amber-300 inline-flex items-center gap-1">
                        <Flame className="w-3 h-3" /> 7x30 Mobile
                      </span>
                      <span className="text-rose-300 font-mono">18.4s</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                        <div
                          key={n}
                          className={`h-5 rounded-md flex items-center justify-center text-[9px] font-black ${
                            n <= 3
                              ? 'bg-emerald-500/30 text-emerald-200'
                              : n === 4
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-white/8 text-white/40'
                          }`}
                        >
                          {n <= 3 ? '✓' : n}
                        </div>
                      ))}
                    </div>
                    <div className="rounded-xl bg-amber-500/20 border border-amber-400/50 py-1.5 text-center text-[10px] font-black text-amber-200">
                      ⏭️ PASSO! (tasto rapido)
                    </div>
                    <div className="w-14 h-1 rounded-full bg-white/25 mx-auto" />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="rounded-2xl border border-fuchsia-400/35 bg-fuchsia-950/25 p-4 space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-fuchsia-500/25 border border-fuchsia-400/40 flex items-center justify-center text-fuchsia-200">
                    <Maximize2 className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-white">Palco TV Schermo Intero</h3>
                  <p className="text-xs text-white/70 leading-relaxed">
                    Pensato per Smart TV, proiettori e monitor 2K/4K: modalità <strong>Anti-Spoiler</strong> durante il
                    gioco, video ufficiale YouTube al <strong>Reveal</strong> e scorciatoie da tastiera.
                  </p>
                </div>
                <div className="rounded-2xl border border-violet-400/35 bg-violet-950/25 p-4 space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-violet-500/25 border border-violet-400/40 flex items-center justify-center text-violet-200">
                    <Volume2 className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-white">Motore Audio DSP + Auto-Volume</h3>
                  <p className="text-xs text-white/70 leading-relaxed">
                    Il programma genera da solo <strong>Reverse PCM reale</strong> e{' '}
                    <strong>Strumentale senza voce</strong> da qualsiasi traccia YouTube o MP3, con{' '}
                    <strong>normalizzazione automatica del volume</strong> sempre attiva!
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-400/40 bg-amber-950/25 p-4 space-y-2.5">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/25 border border-amber-400/45 flex items-center justify-center text-amber-200">
                    <Flame className="w-5 h-5" />
                  </div>
                  <h3 className="font-display text-lg font-extrabold text-white">Sfida Finale 7x30</h3>
                  <p className="text-xs text-white/70 leading-relaxed">
                    7 canzoni in 30 secondi con tasto <strong>PASSO!</strong>, cronometro gigante e giuria istantanea
                    dalla TV o dalla Regia Mobile!
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* PREVIEW TAB 2: SMARTPHONE GIOCATORE (Interattivo: Buzzer, View + Audio, Quiz) */}
          {previewTab === 'player' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 flex flex-col items-center gap-3">
                <div className="w-72 rounded-[2.2rem] border-4 border-white/25 bg-gradient-to-b from-[#130a36] via-[#0c0627] to-[#08041c] p-3.5 shadow-2xl space-y-3 text-center">
                  {/* Phone Status Bar */}
                  <div className="flex items-center justify-between px-2 text-[10px] font-bold text-white/60">
                    <span>9:41</span>
                    <div className="w-16 h-3.5 rounded-full bg-black border border-white/15" />
                    <span className="inline-flex items-center gap-1 text-cyan-300">
                      <Wifi className="w-3 h-3" /> 5G
                    </span>
                  </div>

                  {/* Room & Score Header */}
                  <div className="flex items-center justify-between text-[10px] text-white/70 px-1">
                    <span className="font-extrabold text-cyan-300">STANZA K7M2</span>
                    <span className="rounded-md bg-amber-400/20 border border-amber-400/40 px-2 py-0.5 font-black text-amber-300">
                      🦊 420 pt
                    </span>
                  </div>

                  {/* Interactive Phone Mode Tabs */}
                  <div className="grid grid-cols-3 gap-1 rounded-xl bg-white/8 p-1 text-[10px] font-extrabold">
                    {(
                      [
                        { id: 'buzzer', label: '🔴 Buzzer' },
                        { id: 'view', label: '📺 View' },
                        { id: 'quiz', label: '🤖 Quiz' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPlayerPreviewMode(m.id)}
                        className={`rounded-lg py-1 cursor-pointer transition ${
                          playerPreviewMode === m.id
                            ? 'bg-cyan-400 text-slate-950 shadow'
                            : 'text-white/65 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {/* Phone Screen Body */}
                  {playerPreviewMode === 'buzzer' && (
                    <div className="py-3 space-y-3">
                      <button
                        type="button"
                        onClick={triggerDemoBuzz}
                        className="w-36 h-36 mx-auto rounded-full bg-gradient-to-br from-rose-500 via-fuchsia-600 to-amber-500 border-4 border-white/40 shadow-[0_0_35px_rgba(244,63,94,0.55)] active:scale-95 flex flex-col items-center justify-center font-display text-xl font-black text-white cursor-pointer transition"
                      >
                        <Zap className="w-8 h-8 mb-1 fill-current" />
                        BUZZ!
                      </button>
                      <div className="text-[11px] font-bold text-cyan-200">
                        {demoBuzzMs ? `⚡ Reazione: ${demoBuzzMs} ms!` : 'Tocca per testare il buzzer!'}
                      </div>
                    </div>
                  )}

                  {playerPreviewMode === 'view' && (
                    <div className="space-y-2.5 text-left">
                      <div className="rounded-2xl bg-black/55 border border-cyan-400/35 p-3 space-y-2">
                        <div className="flex items-center justify-between text-[10px] font-extrabold">
                          <span className="text-cyan-300">BRANO 4 / 12 • LIVE</span>
                          <span className="rounded bg-emerald-500/25 border border-emerald-400/40 px-1.5 py-0.5 text-[9px] text-emerald-200">
                            🔊 Audio Sync
                          </span>
                        </div>
                        <div className="h-16 flex items-end justify-center gap-1 px-1">
                          {DEMO_EQ_HEIGHTS.slice(0, 14).map((baseH, idx) => {
                            const wave = Math.sin((eqTick + idx * 1.4) * 0.65) * 24;
                            const h = Math.max(16, Math.min(96, baseH + wave));
                            return (
                              <div
                                key={idx}
                                style={{ height: `${h}%` }}
                                className="flex-1 rounded-full bg-gradient-to-t from-fuchsia-500 to-cyan-300 transition-all duration-200"
                              />
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-between text-[9px] text-white/65">
                          <span>#1 🦊 Marco 650</span>
                          <span>#2 ⚡ Giulia 520</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={triggerDemoBuzz}
                        className="w-full rounded-2xl bg-gradient-to-r from-rose-500 via-fuchsia-600 to-amber-500 border-b-4 border-rose-900 py-3 font-display text-sm font-black text-white shadow-lg active:translate-y-0.5 cursor-pointer transition flex items-center justify-center gap-1.5"
                      >
                        <Zap className="w-4 h-4 fill-current" />
                        {demoBuzzMs ? `PRENOTATO (${demoBuzzMs} ms)` : 'PRENOTATI ORA!'}
                      </button>
                    </div>
                  )}

                  {playerPreviewMode === 'quiz' && (
                    <div className="space-y-2 py-1">
                      <div className="text-[10px] font-extrabold text-cyan-200 uppercase tracking-wider">
                        🤖 Quiz Automatico — 4 scelte live
                      </div>
                      <div className="space-y-1.5">
                        {demoQuizOptions.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => triggerDemoQuizPick(opt.id)}
                            className={`w-full rounded-xl border border-b-2 px-2.5 py-2 text-left text-[11px] font-black flex items-center gap-2 cursor-pointer active:scale-95 transition ${opt.color}`}
                          >
                            <span className="w-5 h-5 rounded-md bg-black/25 flex items-center justify-center text-[10px] shrink-0">
                              {opt.id}
                            </span>
                            <div className="min-w-0 leading-tight">
                              <div className="truncate">{opt.label}</div>
                              <div className="text-[9px] opacity-80 truncate">{opt.artist}</div>
                            </div>
                          </button>
                        ))}
                      </div>
                      {demoQuizPick && (
                        <div className="text-[10px] font-extrabold text-amber-200">
                          {demoQuizPick === 'A' ? '✅ Risposta esatta! +200 pt' : '❌ Sbagliato! Riprova con la A'}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Home Indicator */}
                  <div className="w-20 h-1 rounded-full bg-white/25 mx-auto" />
                </div>
              </div>

              <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    icon: QrCode,
                    color: 'text-cyan-300',
                    title: 'Ingresso istantaneo via QR / PIN',
                    desc: 'Funziona in Wi-Fi e 4G/5G grazie al relay cloud ibrido WebRTC + WSS, con riconnessione automatica se chiudi la pagina.',
                  },
                  {
                    icon: Users,
                    color: 'text-fuchsia-300',
                    title: 'Foto Profilo o Avatar',
                    desc: 'Ogni concorrente può scattare un selfie o scegliere un avatar che appare sul maxischermo e in classifica.',
                  },
                  {
                    icon: Tv,
                    color: 'text-amber-300',
                    title: 'Modalità View + Audio Sync',
                    desc: 'Chi è lontano dalla TV può attivare la vista palco direttamente sul telefono con audio sincronizzato e buzzer integrato.',
                  },
                  {
                    icon: Timer,
                    color: 'text-emerald-300',
                    title: 'Foto-Finish al Millisecondo',
                    desc: 'Classifica delle prenotazioni al millisecondo (es. 1.120 ms vs +45 ms) così non ci sono mai dubbi su chi ha premuto prima.',
                  },
                ].map(({ icon: Icon, color, title, desc }) => (
                  <div key={title} className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-1.5">
                    <div className="font-bold text-sm flex items-center gap-2 text-white">
                      <Icon className={`w-4 h-4 ${color}`} /> {title}
                    </div>
                    <p className="text-xs text-white/65 leading-relaxed">{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PREVIEW TAB 3: REGIA MOBILE (Smartphone Conduttore interattivo) */}
          {previewTab === 'director' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 flex justify-center">
                <div className="w-72 rounded-[2.2rem] border-4 border-amber-400/45 bg-gradient-to-b from-[#170c3d] to-[#0a0522] p-3.5 shadow-2xl space-y-3">
                  {/* Phone Status Bar */}
                  <div className="flex items-center justify-between px-2 text-[10px] font-bold text-white/60">
                    <span>9:41</span>
                    <div className="w-16 h-3.5 rounded-full bg-black border border-white/15" />
                    <span className="text-amber-300 font-extrabold">PIN 4821</span>
                  </div>

                  {/* Regia Switcher */}
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-white/8 p-1 text-[10px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => setDirectorPreviewTab('live')}
                      className={`rounded-lg py-1 cursor-pointer transition flex items-center justify-center gap-1 ${
                        directorPreviewTab === 'live' ? 'bg-amber-400 text-slate-950' : 'text-white/65 hover:text-white'
                      }`}
                    >
                      <Mic className="w-3 h-3" /> Regia Live
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectorPreviewTab('playlist')}
                      className={`rounded-lg py-1 cursor-pointer transition flex items-center justify-center gap-1 ${
                        directorPreviewTab === 'playlist'
                          ? 'bg-amber-400 text-slate-950'
                          : 'text-white/65 hover:text-white'
                      }`}
                    >
                      <ListMusic className="w-3 h-3" /> Scaletta
                    </button>
                  </div>

                  {directorPreviewTab === 'live' ? (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 p-3">
                        <div className="text-[9px] font-bold text-amber-200 uppercase">Soluzione segreta in onda</div>
                        <div className="font-display text-base font-extrabold text-white leading-tight mt-0.5">
                          Bohemian Rhapsody
                        </div>
                        <div className="text-[11px] text-amber-200">Queen • ⏪ Reverse • ⚡ x2</div>
                      </div>

                      {/* Interactive Timeline Scrubber */}
                      <div className="rounded-xl bg-black/45 border border-white/10 p-2.5 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] text-cyan-200">
                          <span className="inline-flex items-center gap-1 font-bold">
                            <AudioLines className="w-3.5 h-3.5 text-fuchsia-400" /> Timeline live
                          </span>
                          <span className="font-mono font-bold">
                            0:{String(Math.round((demoTimelinePct / 100) * 180)).padStart(2, '0')}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={demoTimelinePct}
                          onChange={(e) => setDemoTimelinePct(Number(e.target.value))}
                          aria-label="Sposta timeline anteprima"
                          className="w-full accent-fuchsia-500 cursor-pointer h-1.5"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div className="rounded-xl bg-emerald-500 text-slate-950 py-2 font-black text-xs flex items-center justify-center gap-1">
                          <CheckCircle2 className="w-4 h-4" /> ESATTO
                        </div>
                        <div className="rounded-xl bg-rose-600 text-white py-2 font-black text-xs flex items-center justify-center gap-1">
                          <XCircle className="w-4 h-4" /> ERRORE
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-[10px] font-extrabold">
                        <div className="rounded-lg bg-white/10 text-white py-1.5 flex items-center justify-center gap-1">
                          <Play className="w-3 h-3 fill-current" /> Play / Pausa
                        </div>
                        <div className="rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 py-1.5 flex items-center justify-center gap-1">
                          <SkipForward className="w-3 h-3" /> Prossimo
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-left">
                      {[
                        { n: 1, title: 'Bohemian Rhapsody', tag: '⏪ Rev • x2', active: true },
                        { n: 2, title: 'Blinding Lights', tag: '🎹 Strum.', active: false },
                        { n: 3, title: 'Albachiara', tag: '🎵 Normale', active: false },
                        { n: 4, title: 'Take On Me', tag: '🔥 x3', active: false },
                      ].map((tr) => (
                        <div
                          key={tr.n}
                          className={`rounded-xl border px-2.5 py-2 flex items-center justify-between gap-2 text-[10px] ${
                            tr.active
                              ? 'border-amber-400/50 bg-amber-500/15 text-white'
                              : 'border-white/10 bg-white/5 text-white/75'
                          }`}
                        >
                          <span className="font-bold truncate">
                            #{tr.n} {tr.title}
                          </span>
                          <span className="shrink-0 rounded bg-black/35 px-1.5 py-0.5 text-[9px] font-extrabold text-cyan-200">
                            {tr.tag}
                          </span>
                        </div>
                      ))}
                      <div className="rounded-lg bg-fuchsia-500/20 border border-fuchsia-400/40 py-1.5 text-center text-[10px] font-extrabold text-fuchsia-200">
                        + Aggiungi o riordina brani dal telefono
                      </div>
                    </div>
                  )}

                  <div className="w-20 h-1 rounded-full bg-white/25 mx-auto" />
                </div>
              </div>

              <div className="md:col-span-7 space-y-3">
                <h3 className="font-display text-xl font-black text-amber-300">
                  Conduci la serata dal telefono in totale controllo!
                </h3>
                <ul className="space-y-2 text-xs sm:text-sm text-white/75">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Soluzioni segrete solo sul tuo telefono</strong> mentre la TV resta anti-spoiler per i
                      concorrenti.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Timeline audio sempre interattiva</strong>: sposta avanti e indietro il brano in qualsiasi
                      momento!
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>
                      <strong>Gestione completa live</strong>: cambia modalità, assegna punti, riordina/aggiungi brani e
                      lancia il 7x30 da remoto.
                    </span>
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => onSelectMode('director')}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs px-4 py-2.5 cursor-pointer transition"
                >
                  <Mic className="w-4 h-4" /> Apri Regia Mobile
                </button>
              </div>
            </div>
          )}

          {/* PREVIEW TAB 4: 10 MODALITÀ & PUNTEGGI */}
          {previewTab === 'modes' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {GAME_MODE_OPTIONS.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-white/12 bg-black/35 p-2.5 space-y-1"
                  >
                    <div className="flex items-center justify-between text-xs font-extrabold text-white">
                      <span>
                        {m.emoji} {m.label}
                      </span>
                      {m.timeLimitSec && (
                        <span className="text-[10px] font-mono text-amber-300">{m.timeLimitSec}s</span>
                      )}
                    </div>
                    <p className="text-[10px] text-white/60 leading-snug">{m.shortDesc}</p>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-xs font-bold text-cyan-300">Sistemi di punteggio combinabili:</span>
                {SCORING_MODE_OPTIONS.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-full border border-cyan-400/35 bg-cyan-500/12 px-2.5 py-1 text-[11px] font-bold text-cyan-100"
                  >
                    {s.emoji} {s.label} ({s.badgeText})
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* PREVIEW TAB 5: DATABASE BRANI, COMMUNITY & PLAYLIST */}
          {previewTab === 'library' && (
            <div className="space-y-4 animate-fade-up">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {communityPreview.map((pl) => (
                  <div
                    key={pl.id}
                    className="rounded-2xl border border-white/12 bg-[#140e30] overflow-hidden flex flex-col shadow-lg"
                  >
                    <div className="relative aspect-[16/9] grid grid-cols-2 bg-black overflow-hidden">
                      {pl.tracks.slice(0, 2).map((tr, i) => (
                        <img
                          key={`home-prev-${pl.id}-${i}`}
                          src={`https://i.ytimg.com/vi/${encodeURIComponent(tr.youtubeId)}/hqdefault.jpg`}
                          alt={tr.title}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                      ))}
                      <div className="absolute inset-0 bg-gradient-to-t from-[#140e30] via-transparent to-black/35" />
                      <span className="absolute top-2 right-2 rounded-md bg-pink-600 px-2 py-0.5 text-[10px] font-black text-white">
                        {pl.tracks.length} ROUND
                      </span>
                      <span className="absolute bottom-2 left-2.5 text-[10px] font-bold text-cyan-200 bg-black/65 px-2 py-0.5 rounded">
                        {pl.author}
                      </span>
                    </div>
                    <div className="p-3 space-y-1">
                      <div className="font-display text-sm font-black text-white truncate">
                        {pl.emoji} {pl.name}
                      </div>
                      <p className="text-[11px] text-white/60 line-clamp-2">{pl.description}</p>
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-white/75 pt-1">
                <span>
                  📚 <strong>{dbSongsCount} brani</strong> nel Database Interno •{' '}
                  <strong>{CATEGORY_PRESETS.length + customPresetsCount} preset</strong> •{' '}
                  <strong>Playlist Community visuali</strong> creabili e condivisibili dai giocatori!
                </span>
                <button
                  type="button"
                  onClick={() => onSelectMode('host')}
                  className="inline-flex items-center gap-1 rounded-xl bg-pink-500 hover:bg-pink-400 text-white px-3.5 py-1.5 text-xs font-black cursor-pointer transition"
                >
                  Esplora Community <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </section>

        {/* HOW TO PLAY IN 3 STEPS */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              step: '1',
              title: 'Scegli Modalità & Playlist',
              desc: 'Crea in 30s con i 3 step guidati: scegli tra 10 modalità, genera brani o prendi una playlist dalla Community.',
              accent: 'from-fuchsia-600/20 to-indigo-950/50 border-fuchsia-400/35 text-fuchsia-300',
            },
            {
              step: '2',
              title: 'QR Code o Game PIN',
              desc: 'I concorrenti inquadrano il QR dal telefono (Wi-Fi o 4G/5G), scelgono foto profilo e compaiono live nella Sala d’Attesa.',
              accent: 'from-cyan-600/20 to-indigo-950/50 border-cyan-400/35 text-cyan-300',
            },
            {
              step: '3',
              title: 'Sfida & Finale 7x30!',
              desc: 'Prenotazione al millisecondo, Reverse PCM, Strumentale DSP, volume sempre uniforme e gran finale 7x30!',
              accent: 'from-amber-500/20 to-rose-950/50 border-amber-400/35 text-amber-300',
            },
          ].map((item) => (
            <div
              key={item.step}
              className={`rounded-2xl border bg-gradient-to-br p-4 flex items-start gap-3.5 ${item.accent}`}
            >
              <span className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 font-display text-lg font-black text-white flex items-center justify-center shrink-0">
                {item.step}
              </span>
              <div className="min-w-0">
                <div className="font-display text-sm sm:text-base font-black text-white">{item.title}</div>
                <p className="text-xs text-white/70 mt-0.5 leading-relaxed">{item.desc}</p>
              </div>
            </div>
          ))}
        </section>

        {/* 3 ROLE LAUNCH CARDS */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => onSelectMode('host')}
            className="group rounded-3xl border border-fuchsia-400/35 border-b-4 border-b-fuchsia-900 bg-gradient-to-br from-fuchsia-950/50 to-indigo-950/50 hover:brightness-110 hover:-translate-y-0.5 p-6 text-left flex flex-col justify-between gap-4 transition-all cursor-pointer shadow-xl"
          >
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-fuchsia-500 to-amber-500 flex items-center justify-center shadow-lg">
                <Tv className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="font-display text-xl font-black text-white">Crea Stanza (TV / PC)</h3>
                <p className="text-xs text-white/70 mt-1 leading-relaxed">
                  Creazione guidata in 3 step: scegli modalità, componi la scaletta e apri la sala d'attesa con QR e
                  PIN!
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase tracking-wider">
              Apri lo Studio <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('play')}
            className="group rounded-3xl border border-cyan-400/35 border-b-4 border-b-cyan-900 bg-gradient-to-br from-cyan-950/50 to-indigo-950/50 hover:brightness-110 hover:-translate-y-0.5 p-6 text-left flex flex-col justify-between gap-4 transition-all cursor-pointer shadow-xl"
          >
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center shadow-lg">
                <Smartphone className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="font-display text-xl font-black text-white">Entra come Giocatore</h3>
                <p className="text-xs text-white/70 mt-1 leading-relaxed">
                  Usa il telefono come Buzzer istantaneo o attiva la Modalità View con foto profilo e audio sincronizzato.
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-cyan-300 uppercase tracking-wider">
              Collega Buzzer <ArrowRight className="w-4 h-4" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('director')}
            className="group rounded-3xl border border-amber-400/35 border-b-4 border-b-amber-900 bg-gradient-to-br from-amber-950/50 to-rose-950/45 hover:brightness-110 hover:-translate-y-0.5 p-6 text-left flex flex-col justify-between gap-4 transition-all cursor-pointer shadow-xl"
          >
            <div className="space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-rose-600 flex items-center justify-center shadow-lg">
                <Mic className="w-6 h-6 text-white" />
              </div>
              <div>
                <h3 className="font-display text-xl font-black text-white">Regia Conduttore</h3>
                <p className="text-xs text-white/70 mt-1 leading-relaxed">
                  Collega il telefono con il PIN Regia per leggere le soluzioni in segreto e comandare musica, giudizi e
                  scaletta live.
                </p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase tracking-wider">
              Apri Regia Mobile <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </section>
      </main>

      {showAuthModal && (
        <AuthModal
          onClose={() => setShowAuthModal(false)}
          onAuthenticated={(profile) => {
            setAccount(profile);
            setShowAuthModal(false);
          }}
        />
      )}

      {showProfileModal && account && (
        <ProfileModal
          profile={account}
          onClose={() => setShowProfileModal(false)}
          onProfileChange={(next) => setAccount(next)}
        />
      )}
    </div>
  );
}
