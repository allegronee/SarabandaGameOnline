import { useEffect, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  CheckCircle2,
  Crown,
  Database,
  Flame,
  LogIn,
  Maximize2,
  Mic,
  Music2,
  Play,
  QrCode,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Timer,
  Tv,
  Users,
  Volume2,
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

  // Kahoot-style Quick PIN Join from Home
  const [quickPin, setQuickPin] = useState('');

  // Interactive Showcase State
  const [previewTab, setPreviewTab] = useState<PreviewTabId>('stage');
  const [demoStyle, setDemoStyle] = useState<'normal' | 'instrumental' | 'reverse'>('reverse');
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
                SARABANDA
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

        {/* HERO SECTION + KAHOOT QUICK JOIN */}
        <section className="animate-fade-up grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full border border-fuchsia-400/45 bg-fuchsia-500/15 px-3.5 py-1 text-xs font-extrabold uppercase tracking-[0.18em] text-fuchsia-200">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Quiz Musicale Live • Zero App da Installare
            </div>

            <h1 className="font-display text-4xl sm:text-5xl xl:text-6xl font-black leading-[1.08] tracking-tight text-white">
              Il palco di{' '}
              <span className="bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
                Sarabanda
              </span>
              , con smartphone come buzzer!
            </h1>

            <p className="text-sm sm:text-base text-white/75 leading-relaxed max-w-2xl">
              Crea una partita stile <strong>Kahoot</strong> in 30 secondi: usa il Database Interno, YouTube o i tuoi
              MP3, attiva <strong>Reverse PCM</strong> e <strong>Strumentale DSP</strong> generati in automatico dal
              programma, volume sempre normalizzato e gran finale <strong>7x30</strong>!
            </p>

            {/* Primary CTA + Inline Kahoot PIN Entry */}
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

          {/* Right Hero: Live Animated TV + Buzzer Preview Card */}
          <div className="lg:col-span-5">
            <div className="stage-card rounded-3xl p-4 sm:p-5 border-2 border-fuchsia-400/40 shadow-2xl space-y-3.5 relative overflow-hidden">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/45 px-2.5 py-0.5 font-extrabold text-fuchsia-100">
                  <Tv className="w-3 h-3" /> Anteprima Live Studio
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

              {/* Miniature Animated Equalizer Stage */}
              <div className="rounded-2xl bg-gradient-to-b from-[#0b0726] to-[#170c3d] border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between text-[10px] font-bold text-white/60">
                  <span>BRANO 4 / 12 • ANTI-SPOILER TV</span>
                  <span className="text-cyan-300 font-mono">00:18</span>
                </div>

                <div className="h-24 flex items-end justify-center gap-1.5 px-2">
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

                <div className="flex items-center justify-between gap-2 pt-1">
                  <div className="text-[11px] font-bold text-white/80 truncate">
                    {demoStyle === 'reverse'
                      ? '⏪ Riproduzione invertita in tempo reale...'
                      : demoStyle === 'instrumental'
                      ? '🎹 Voce rimossa in DSP — solo strumenti!'
                      : '🎵 Chi riconosce il brano per primo?'}
                  </div>
                  <button
                    type="button"
                    onClick={triggerDemoBuzz}
                    className="shrink-0 rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 hover:brightness-110 active:scale-95 px-3 py-1.5 text-[11px] font-black text-white shadow-lg shadow-rose-500/30 cursor-pointer transition"
                  >
                    🔴 PROVA BUZZER
                  </button>
                </div>

                {demoBuzzMs !== null && (
                  <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/50 px-3 py-1.5 flex items-center justify-between text-xs font-extrabold text-emerald-100">
                    <span>⚡ Ti sei prenotato!</span>
                    <span className="font-display text-amber-300 tabular-nums">
                      {demoBuzzMs.toLocaleString('it-IT')} ms
                    </span>
                  </div>
                )}
              </div>

              {/* Live Mini Scoreboard Strip */}
              <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                {[
                  { name: 'Marco', pts: 650, emoji: '🦊', accent: 'border-amber-400/45 bg-amber-500/12' },
                  { name: 'Giulia', pts: 520, emoji: '⚡', accent: 'border-cyan-400/35 bg-cyan-500/10' },
                  { name: 'Luca', pts: 400, emoji: '🎸', accent: 'border-fuchsia-400/35 bg-fuchsia-500/10' },
                ].map((p, i) => (
                  <div key={p.name} className={`rounded-xl border px-2 py-1.5 ${p.accent}`}>
                    <div className="font-bold text-white truncate">
                      #{i + 1} {p.emoji} {p.name}
                    </div>
                    <div className="font-display font-black text-amber-300 tabular-nums">{p.pts} pt</div>
                  </div>
                ))}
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
                Scopri tutto ciò che puoi fare in Sarabanda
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

          {/* PREVIEW TAB 1: PALCO TV & 7x30 */}
          {previewTab === 'stage' && (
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
                <h3 className="font-display text-lg font-extrabold text-white">Il Mitico Finale 7x30</h3>
                <p className="text-xs text-white/70 leading-relaxed">
                  7 canzoni in 30 secondi con tasto <strong>PASSO!</strong>, cronometro gigante e giuria istantanea
                  dalla TV o dalla Regia Mobile!
                </p>
              </div>
            </div>
          )}

          {/* PREVIEW TAB 2: SMARTPHONE GIOCATORE */}
          {previewTab === 'player' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 flex justify-center">
                <div className="w-64 rounded-[2rem] border-4 border-white/20 bg-gradient-to-b from-[#130a36] to-[#08041c] p-4 shadow-2xl space-y-3 text-center">
                  <div className="flex items-center justify-between text-[10px] text-white/65">
                    <span className="font-bold text-cyan-300">STANZA K7M2</span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 font-bold text-amber-300">420 pt</span>
                  </div>
                  <div className="inline-flex rounded-lg bg-white/8 p-0.5 text-[10px] font-bold">
                    <span className="px-2 py-0.5 rounded bg-cyan-500 text-slate-950">Buzzer</span>
                    <span className="px-2 py-0.5 text-white/65">View + Audio</span>
                  </div>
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
                    <div className={`font-bold text-sm flex items-center gap-2 text-white`}>
                      <Icon className={`w-4 h-4 ${color}`} /> {title}
                    </div>
                    <p className="text-xs text-white/65 leading-relaxed">{desc}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* PREVIEW TAB 3: REGIA MOBILE */}
          {previewTab === 'director' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-5 flex justify-center">
                <div className="w-72 rounded-3xl border-2 border-amber-400/50 bg-[#120933] p-4 shadow-2xl space-y-3">
                  <div className="flex items-center justify-between text-[10px] font-black uppercase tracking-widest text-amber-300">
                    <span>🎤 REGIA SEGRETA</span>
                    <span>PIN 4821</span>
                  </div>
                  <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 p-3">
                    <div className="text-[10px] font-bold text-amber-200 uppercase">Soluzione in onda</div>
                    <div className="font-display text-lg font-extrabold text-white leading-tight">
                      Bohemian Rhapsody
                    </div>
                    <div className="text-xs text-amber-200">Queen • ⏪ Reverse • ⚡ x2</div>
                  </div>
                  <div className="rounded-xl bg-black/40 border border-white/10 p-2.5 flex items-center gap-2 text-[10px] text-cyan-200">
                    <AudioLines className="w-4 h-4 text-fuchsia-400 shrink-0" />
                    <div className="flex-1 h-2 rounded-full bg-white/15 overflow-hidden">
                      <div className="w-2/5 h-full bg-gradient-to-r from-fuchsia-500 to-amber-400" />
                    </div>
                    <span className="font-mono">0:42</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-xl bg-emerald-500 text-slate-950 py-2.5 font-black text-xs flex items-center justify-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> ESATTO
                    </div>
                    <div className="rounded-xl bg-rose-600 text-white py-2.5 font-black text-xs flex items-center justify-center gap-1">
                      <XCircle className="w-4 h-4" /> ERRORE
                    </div>
                  </div>
                </div>
              </div>

              <div className="md:col-span-7 space-y-3">
                <h3 className="font-display text-xl font-black text-amber-300">
                  Conduci la serata dal telefono come Enrico Papi!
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

          {/* PREVIEW TAB 5: DATABASE BRANI, COMMUNITY UWUFUFU & YOUTUBE */}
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
                  <strong>Playlist Community stile UwUFUFU</strong> creabili dai giocatori!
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

        {/* HOW TO PLAY IN 3 KAHOOT STEPS */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {[
            {
              step: '1',
              title: 'Scegli Modalità & Playlist',
              desc: 'Crea in 30s con i 3 step stile Kahoot: scegli tra 10 modalità, genera brani o prendi una playlist dalla Community.',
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
                  Creazione guidata stile Kahoot in 3 step: scegli modalità, componi la scaletta e apri la sala d'attesa
                  con QR e PIN!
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
