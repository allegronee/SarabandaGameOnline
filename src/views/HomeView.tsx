import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Crown,
  Database,
  Flame,
  Lock,
  LogIn,
  Maximize2,
  Mic,
  Music2,
  Pause,
  Play,
  QrCode,
  RotateCcw,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Timer,
  Tv,
  Unlock,
  Users,
  Volume2,
  X,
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
import { LanguageSelector } from '../components/LanguageSelector';
import { LegalFooter } from '../components/LegalFooter';
import { useI18n } from '../i18n/I18nContext';
import {
  PhoneMockup,
  SongshotPhoneScreen,
  type DemoModePreset,
  type SongshotPhoneScreenId,
} from '../components/PhoneMockup';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { ProfileModal } from '../components/ProfileModal';

interface HomeViewProps {
  onSelectMode: (mode: 'host' | 'play' | 'director') => void;
  onJoinRoomCode?: (roomCode: string) => void;
  onResumeSession: (session: AnySavedSession) => void;
  onOpenAdmin: () => void;
}

type PreviewTabId = 'stage' | 'player' | 'director' | 'modes' | 'library';
const PREVIEW_TAB_ORDER: PreviewTabId[] = ['stage', 'player', 'director', 'modes', 'library'];
const SHOWCASE_AUTO_INTERVAL_MS = 5500;

function formatTimeAgo(ts: number): string {
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 1) return 'pochi secondi fa';
  if (diffMin === 1) return '1 minuto fa';
  if (diffMin < 60) return `${diffMin} minuti fa`;
  const hours = Math.floor(diffMin / 60);
  return hours === 1 ? '1 ora fa' : `${hours} ore fa`;
}

const HERO_PHONE_PAIRS: Array<{
  id: string;
  label: string;
  left: SongshotPhoneScreenId;
  leftLabel: string;
  right: SongshotPhoneScreenId;
  rightLabel: string;
}> = [
  {
    id: 'play',
    label: '🔴 Buzzer & View',
    left: 'view',
    leftLabel: 'Modalità View (Live)',
    right: 'buzzer',
    rightLabel: 'Buzzer Live 3D',
  },
  {
    id: 'director',
    label: '🎤 Regia & Scaletta',
    left: 'playlist',
    leftLabel: 'Scaletta Mobile',
    right: 'director',
    rightLabel: 'Regia Audio YouTube',
  },
  {
    id: 'modes',
    label: '🤖 Quiz & 7x30',
    left: 'quiz',
    leftLabel: 'Quiz Automatico',
    right: 'finale7x30',
    rightLabel: 'Sfida Finale 7x30',
  },
];

const MOBILE_SCREEN_TABS: Array<{ id: SongshotPhoneScreenId; label: string }> = [
  { id: 'buzzer', label: '🔴 Buzzer' },
  { id: 'view', label: '📺 View' },
  { id: 'director', label: '🎤 Regia' },
  { id: 'playlist', label: '🎵 Scaletta' },
  { id: 'quiz', label: '🤖 Quiz' },
  { id: 'finale7x30', label: '🔥 7x30' },
];

export function HomeView({
  onSelectMode,
  onJoinRoomCode,
  onResumeSession,
  onOpenAdmin,
}: HomeViewProps) {
  const { t, formatNumber } = useI18n();
  const [resumable, setResumable] = useState<AnySavedSession[]>(() => getResumableSessions());
  const [account, setAccount] = useState<UserProfile | null>(() => getActiveAccount());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);

  // Quick PIN Join from Home
  const [quickPin, setQuickPin] = useState('');

  // Interactive Showcase State + Silky Pure-GPU Auto-Scroll with Lock
  const [previewTab, setPreviewTab] = useState<PreviewTabId>('stage');
  const [showcaseLocked, setShowcaseLocked] = useState(false);
  const [showcaseCycleKey, setShowcaseCycleKey] = useState(0);
  const [demoPreset, setDemoPreset] = useState<DemoModePreset>('progressive');
  const [demoProgressiveStep, setDemoProgressiveStep] = useState(2);
  const [demo7x30Slot, setDemo7x30Slot] = useState(0);
  const [heroPairIndex, setHeroPairIndex] = useState(0);
  const [heroMobileScreen, setHeroMobileScreen] = useState<SongshotPhoneScreenId>('buzzer');
  const [playerPreviewMode, setPlayerPreviewMode] = useState<'buzzer' | 'view' | 'quiz'>('view');
  const [directorPreviewScreen, setDirectorPreviewScreen] = useState<'director' | 'playlist'>('director');
  const [demoTimelinePct, setDemoTimelinePct] = useState(42);
  const [demoQuizPick, setDemoQuizPick] = useState<string | null>(null);
  const [demoBuzzMs, setDemoBuzzMs] = useState<number | null>(null);

  const dbSongsCount = getAllDatabaseSongs().length;
  const customPresetsCount = loadCustomPresets().length;
  const communityPreview = getAllCommunityPlaylists().slice(0, 3);

  useEffect(() => {
    return subscribeAccountChanges(() => setAccount(getActiveAccount()));
  }, []);

  // Zero-re-render auto-advance timer paired with pure GPU CSS scaleX progress bar
  useEffect(() => {
    if (showcaseLocked) return;
    const timeoutId = window.setTimeout(() => {
      setPreviewTab((cur) => {
        const idx = PREVIEW_TAB_ORDER.indexOf(cur);
        return PREVIEW_TAB_ORDER[(idx + 1) % PREVIEW_TAB_ORDER.length];
      });
      setShowcaseCycleKey((k) => k + 1);
    }, SHOWCASE_AUTO_INTERVAL_MS);

    return () => window.clearTimeout(timeoutId);
  }, [showcaseLocked, previewTab, showcaseCycleKey]);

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

  const advanceDemoProgressive = () => {
    setDemoProgressiveStep((cur) => (cur + 1) % 5);
  };

  const passDemo7x30 = () => {
    setDemo7x30Slot((cur) => (cur + 1) % 4);
  };

  const activeHeroPair = HERO_PHONE_PAIRS[heroPairIndex] ?? HERO_PHONE_PAIRS[0];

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
                SONGSHOT
              </div>
              <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/50 hidden sm:block">
                {t('common.tagline')}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <LanguageSelector compact />

            <button
              type="button"
              onClick={() => onSelectMode('host')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-fuchsia-600 to-amber-500 hover:brightness-110 px-3.5 py-2 text-xs font-extrabold text-white shadow cursor-pointer transition"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> {t('common.createMatch')}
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
                    {formatNumber(account.stats.totalScore)} {t('common.pointsShort')}
                  </div>
                </div>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-2 text-xs font-extrabold text-cyan-100 transition cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 text-cyan-300" /> {t('common.login')}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenAdmin}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/12 text-white/40 hover:text-fuchsia-300 transition cursor-pointer"
              title={t('common.adminArea')}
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
              <Sparkles className="w-3.5 h-3.5 text-amber-300" /> {t('home.heroPill')}
            </div>

            <h1 className="font-display text-4xl sm:text-5xl xl:text-[3.4rem] font-black leading-[1.08] tracking-tight text-white">
              {t('home.heroTitlePrefix')}{' '}
              <span className="bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
                SONGSHOT
              </span>
              {t('home.heroTitleSuffix')}
            </h1>

            <p className="text-sm sm:text-base text-white/75 leading-relaxed max-w-2xl">
              {t('home.heroSubtitle')}
            </p>

            {/* Primary CTA + Inline Game PIN Entry */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => onSelectMode('host')}
                className="inline-flex items-center justify-center gap-2.5 rounded-2xl border-b-4 border-fuchsia-900 bg-gradient-to-r from-amber-500 via-fuchsia-600 to-indigo-600 hover:brightness-110 active:translate-y-0.5 px-7 py-4 text-base font-black text-white shadow-xl shadow-fuchsia-500/30 cursor-pointer transition"
              >
                <Tv className="w-5 h-5" /> {t('home.createNewMatch')} <ArrowRight className="w-5 h-5" />
              </button>

              <form
                onSubmit={handleQuickPinSubmit}
                className="flex items-center gap-1.5 rounded-2xl border-2 border-cyan-400/45 bg-black/45 p-1.5 shadow-lg"
              >
                <input
                  type="text"
                  value={quickPin}
                  onChange={(e) => setQuickPin(e.target.value.toUpperCase().slice(0, 6))}
                  placeholder={t('home.gamePinPlaceholder')}
                  className="w-28 sm:w-32 bg-transparent px-3 py-2 font-display text-sm font-black tracking-[0.2em] text-cyan-200 placeholder:text-white/35 focus:outline-none text-center"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-black text-xs sm:text-sm px-4 py-2.5 cursor-pointer transition shrink-0"
                >
                  {t('home.joinNow')}
                </button>
              </form>
            </div>

            {/* Instant Capability Badges */}
            <div className="flex flex-wrap gap-2 pt-1 text-[11px] font-bold">
              <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-3 py-1 text-violet-200">
                {t('home.badgeReverse')}
              </span>
              <span className="rounded-full border border-pink-400/40 bg-pink-500/15 px-3 py-1 text-pink-200">
                {t('home.badgeInstrumental')}
              </span>
              <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-emerald-200">
                {t('home.badgeVolume')}
              </span>
              <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-amber-200">
                {t('home.badgeModes', { count: GAME_MODE_OPTIONS.length })}
              </span>
              <span className="rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-cyan-200">
                {t('home.badgeSongs', { count: dbSongsCount })}
              </span>
            </div>
          </div>

          {/* Right Hero: Full-Body Tilted Dual Smartphone Showcase */}
          <div className="lg:col-span-6 flex flex-col items-center gap-5">
            {/* Desktop / Tablet: Dual Angled Full-Height Smartphones */}
            <div className="hidden sm:flex items-center justify-center pt-6 pb-8 px-4 relative w-full">
              {/* Soft Studio Halo Behind Phones */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-10 top-12 bottom-10 rounded-full bg-gradient-to-tr from-fuchsia-600/20 via-indigo-500/15 to-cyan-400/20 blur-3xl"
              />

              {/* Left Full Smartphone (Tilted Left) */}
              <div className="relative z-10 -mr-10 lg:-mr-12 translate-y-3 hover:z-30 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]">
                <PhoneMockup tilt="left">
                  <SongshotPhoneScreen
                    screen={activeHeroPair.left}
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={triggerDemoBuzz}
                    onQuizPick={triggerDemoQuizPick}
                    onTimelineChange={setDemoTimelinePct}
                    onAdvanceProgressiveStep={advanceDemoProgressive}
                    onPass7x30={passDemo7x30}
                  />
                </PhoneMockup>
              </div>

              {/* Right Full Smartphone (Tilted Right, Foreground) */}
              <div className="relative z-20 -ml-2 -translate-y-2 hover:z-30 transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]">
                <PhoneMockup tilt="right" active>
                  <SongshotPhoneScreen
                    screen={activeHeroPair.right}
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={triggerDemoBuzz}
                    onQuizPick={triggerDemoQuizPick}
                    onTimelineChange={setDemoTimelinePct}
                    onAdvanceProgressiveStep={advanceDemoProgressive}
                    onPass7x30={passDemo7x30}
                  />
                </PhoneMockup>
              </div>
            </div>

            {/* Clean Non-Overlapping Captions + Desktop Pair Switcher + Live Mode/Speed Switcher */}
            <div className="hidden sm:flex flex-col items-center gap-2.5 w-full relative z-30">
              <div className="flex items-center justify-center gap-2 text-[11px] font-extrabold text-white/75">
                <span className="rounded-full border border-white/15 bg-white/6 px-3 py-1">
                  ← {activeHeroPair.leftLabel}
                </span>
                <span className="rounded-full border border-cyan-400/35 bg-cyan-500/12 px-3 py-1 text-cyan-200">
                  {activeHeroPair.rightLabel} →
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {HERO_PHONE_PAIRS.map((pair, idx) => (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() => setHeroPairIndex(idx)}
                    className={`rounded-xl border border-b-2 px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                      heroPairIndex === idx
                        ? 'border-cyan-300 border-b-cyan-800 bg-cyan-400 text-slate-950 shadow-lg shadow-cyan-500/20'
                        : 'border-white/15 border-b-black/40 bg-white/8 text-white/80 hover:bg-white/15'
                    }`}
                  >
                    {pair.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1 rounded-xl bg-black/45 border border-white/10 p-1">
                {(
                  [
                    { id: 'classic', label: '🎵 1x', active: 'bg-white/20 text-white' },
                    { id: 'progressive', label: '📈 Progressiva', active: 'bg-cyan-400 text-slate-950' },
                    { id: 'slow', label: '🐢 0.5x', active: 'bg-violet-500 text-white' },
                    { id: 'turbo', label: '🚀 1.5x', active: 'bg-pink-500 text-white' },
                    { id: 'roulette', label: '🎲 Roulette', active: 'bg-fuchsia-600 text-white' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setDemoPreset(s.id)}
                    className={`rounded-lg py-1 px-2 text-[10px] font-extrabold cursor-pointer transition ${
                      demoPreset === s.id ? s.active : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Small Mobile View (< sm): Single Full-Body Smartphone + 6-Screen Selector */}
            <div className="flex sm:hidden flex-col items-center gap-3 w-full pt-1">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full pb-1 px-1">
                {MOBILE_SCREEN_TABS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setHeroMobileScreen(item.id)}
                    className={`shrink-0 rounded-xl border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                      heroMobileScreen === item.id
                        ? 'border-cyan-300 bg-cyan-400 text-slate-950 shadow'
                        : 'border-white/15 bg-white/8 text-white/75'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <PhoneMockup active>
                <SongshotPhoneScreen
                  screen={heroMobileScreen}
                  demoPreset={demoPreset}
                  demoBuzzMs={demoBuzzMs}
                  demoQuizPick={demoQuizPick}
                  demoTimelinePct={demoTimelinePct}
                  demoProgressiveStep={demoProgressiveStep}
                  demo7x30Slot={demo7x30Slot}
                  onBuzz={triggerDemoBuzz}
                  onQuizPick={triggerDemoQuizPick}
                  onTimelineChange={setDemoTimelinePct}
                  onAdvanceProgressiveStep={advanceDemoProgressive}
                  onPass7x30={passDemo7x30}
                />
              </PhoneMockup>
            </div>
          </div>
        </section>

        {/* INTERACTIVE FULL-APP SHOWCASE (AUTO-SCROLL + LOCK CONTROL) */}
        <section className="stage-card rounded-3xl p-4 sm:p-7 space-y-5 relative overflow-hidden">
          {/* Pure-GPU 60fps Auto-Scroll Progress Bar */}
          <div className="absolute top-0 inset-x-0 h-1 bg-white/5 overflow-hidden">
            {showcaseLocked ? (
              <div className="h-full w-full bg-amber-400/65 transition-opacity duration-300" />
            ) : (
              <div
                key={`prog-${previewTab}-${showcaseCycleKey}`}
                className="h-full w-full bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-amber-400 animate-progress-fill"
                style={{ animationDuration: `${SHOWCASE_AUTO_INTERVAL_MS}ms` }}
              />
            )}
          </div>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 pt-1">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-cyan-300">
                  {t('home.showcaseKicker')}
                </span>
                <button
                  type="button"
                  onClick={() => setShowcaseLocked((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold cursor-pointer transition ${
                    showcaseLocked
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30'
                      : 'border-emerald-400/45 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                  }`}
                  title={showcaseLocked ? t('home.showcaseUnlock') : t('home.showcaseLock')}
                >
                  {showcaseLocked ? (
                    <>
                      <Lock className="w-3 h-3" /> {t('home.showcaseLockedResume')}
                    </>
                  ) : (
                    <>
                      <Pause className="w-3 h-3" /> {t('home.showcaseAutoLock')}
                    </>
                  )}
                </button>
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-black text-white mt-0.5">
                {t('home.showcaseTitle')}
              </h2>
            </div>

            {/* 5 Showcase Category Tabs (scrollable cleanly on phones) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 -mx-1 px-1 sm:flex-wrap sm:overflow-visible">
              {(
                [
                  { id: 'stage', label: t('home.tabStage'), icon: Tv },
                  { id: 'player', label: t('home.tabPlayer'), icon: Smartphone },
                  { id: 'director', label: t('home.tabDirector'), icon: Mic },
                  { id: 'modes', label: t('home.tabModes', { count: GAME_MODE_OPTIONS.length }), icon: Sliders },
                  { id: 'library', label: t('home.tabLibrary'), icon: Database },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setPreviewTab(id);
                    setShowcaseCycleKey((k) => k + 1);
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-b-2 px-3 py-2 text-xs font-extrabold cursor-pointer transition ${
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

          {/* PREVIEW TAB 1: PALCO TV & 7x30 (uniform phone slot) */}
          {previewTab === 'stage' && (
            <div key="tab-stage" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 flex flex-col items-center gap-3 py-2">
                <div className="h-9 flex items-center justify-center">
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-1.5 text-xs font-extrabold text-amber-200">
                    <Flame className="w-3.5 h-3.5" /> Finale 7x30 su Smartphone
                  </span>
                </div>
                <PhoneMockup active>
                  <SongshotPhoneScreen
                    screen="finale7x30"
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={() => {
                      setShowcaseLocked(true);
                      triggerDemoBuzz();
                    }}
                    onQuizPick={triggerDemoQuizPick}
                    onTimelineChange={setDemoTimelinePct}
                    onAdvanceProgressiveStep={() => {
                      setShowcaseLocked(true);
                      advanceDemoProgressive();
                    }}
                    onPass7x30={() => {
                      setShowcaseLocked(true);
                      passDemo7x30();
                    }}
                  />
                </PhoneMockup>
              </div>

              <div className="lg:col-span-7 space-y-4">
                <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-br from-[#160b3d] to-[#0a0624] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase tracking-wider">
                      <Flame className="w-4 h-4" /> Maxischermo • Sfida Finale 7x30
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
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-2xl border border-fuchsia-400/35 bg-fuchsia-950/25 p-3.5 space-y-1.5">
                    <div className="w-9 h-9 rounded-xl bg-fuchsia-500/25 border border-fuchsia-400/40 flex items-center justify-center text-fuchsia-200">
                      <Maximize2 className="w-4 h-4" />
                    </div>
                    <h3 className="font-display text-base font-extrabold text-white">Schermo Intero</h3>
                    <p className="text-xs text-white/70 leading-relaxed">
                      Titoli nascosti durante l’ascolto e videoclip ufficiale alla rivelazione.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-violet-400/35 bg-violet-950/25 p-3.5 space-y-1.5">
                    <div className="w-9 h-9 rounded-xl bg-violet-500/25 border border-violet-400/40 flex items-center justify-center text-violet-200">
                      <Volume2 className="w-4 h-4" />
                    </div>
                    <h3 className="font-display text-base font-extrabold text-white">Audio Regia YouTube</h3>
                    <p className="text-xs text-white/70 leading-relaxed">
                      Audio sempre da una sola sorgente in Regia, velocità 0.5x–2x e Reveal video sincronizzato.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-amber-400/40 bg-amber-950/25 p-3.5 space-y-1.5">
                    <div className="w-9 h-9 rounded-xl bg-amber-500/25 border border-amber-400/45 flex items-center justify-center text-amber-200">
                      <Flame className="w-4 h-4" />
                    </div>
                    <h3 className="font-display text-base font-extrabold text-white">Finale 7x30</h3>
                    <p className="text-xs text-white/70 leading-relaxed">
                      7 canzoni in 30 secondi con tasto <strong>PASSO!</strong> e cronometro live.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* PREVIEW TAB 2: SMARTPHONE GIOCATORE (uniform phone slot) */}
          {previewTab === 'player' && (
            <div key="tab-player" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 flex flex-col items-center gap-3 py-2">
                <div className="h-9 flex items-center justify-center">
                  <div className="inline-flex rounded-xl bg-black/45 border border-white/12 p-1 gap-1 text-xs font-extrabold">
                    {(
                      [
                        { id: 'buzzer', label: '🔴 Buzzer' },
                        { id: 'view', label: '📺 View Live' },
                        { id: 'quiz', label: '🤖 Quiz Auto' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setShowcaseLocked(true);
                          setPlayerPreviewMode(m.id);
                        }}
                        className={`rounded-lg px-3 py-1 cursor-pointer transition ${
                          playerPreviewMode === m.id
                            ? 'bg-cyan-400 text-slate-950 shadow'
                            : 'text-white/70 hover:text-white'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>

                <PhoneMockup active>
                  <SongshotPhoneScreen
                    screen={playerPreviewMode}
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={() => {
                      setShowcaseLocked(true);
                      triggerDemoBuzz();
                    }}
                    onQuizPick={(id) => {
                      setShowcaseLocked(true);
                      triggerDemoQuizPick(id);
                    }}
                    onTimelineChange={setDemoTimelinePct}
                    onAdvanceProgressiveStep={() => {
                      setShowcaseLocked(true);
                      advanceDemoProgressive();
                    }}
                    onPass7x30={() => {
                      setShowcaseLocked(true);
                      passDemo7x30();
                    }}
                  />
                </PhoneMockup>
              </div>

              <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    icon: QrCode,
                    color: 'text-cyan-300',
                    title: 'Ingresso rapido con QR o PIN',
                    desc: 'Inquadra il QR dal telefono e sei subito in partita, in Wi-Fi o rete mobile.',
                  },
                  {
                    icon: Users,
                    color: 'text-fuchsia-300',
                    title: 'Foto Profilo o Avatar',
                    desc: 'Personalizza il tuo profilo con un selfie o un’icona visibile in classifica.',
                  },
                  {
                    icon: Tv,
                    color: 'text-amber-300',
                    title: 'Modalità View',
                    desc: 'Segui il palco live, timer e classifica dal tuo schermo mentre la musica suona in studio.',
                  },
                  {
                    icon: Timer,
                    color: 'text-emerald-300',
                    title: 'Foto-Finish al millisecondo',
                    desc: 'Scopri chi ha premuto prima con tempi precisi al millisecondo.',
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

          {/* PREVIEW TAB 3: REGIA MOBILE (uniform phone slot) */}
          {previewTab === 'director' && (
            <div key="tab-director" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 flex flex-col items-center gap-3 py-2">
                <div className="h-9 flex items-center justify-center">
                  <div className="inline-flex rounded-xl bg-black/45 border border-white/12 p-1 gap-1 text-xs font-extrabold">
                    <button
                      type="button"
                      onClick={() => {
                        setShowcaseLocked(true);
                        setDirectorPreviewScreen('director');
                      }}
                      className={`rounded-lg px-3 py-1 cursor-pointer transition ${
                        directorPreviewScreen === 'director'
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      🎤 Regia Live
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShowcaseLocked(true);
                        setDirectorPreviewScreen('playlist');
                      }}
                      className={`rounded-lg px-3 py-1 cursor-pointer transition ${
                        directorPreviewScreen === 'playlist'
                          ? 'bg-amber-400 text-slate-950 shadow'
                          : 'text-white/70 hover:text-white'
                      }`}
                    >
                      🎵 Gestione Scaletta
                    </button>
                  </div>
                </div>

                <PhoneMockup active>
                  <SongshotPhoneScreen
                    screen={directorPreviewScreen}
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={triggerDemoBuzz}
                    onQuizPick={triggerDemoQuizPick}
                    onTimelineChange={(pct) => {
                      setShowcaseLocked(true);
                      setDemoTimelinePct(pct);
                    }}
                    onAdvanceProgressiveStep={() => {
                      setShowcaseLocked(true);
                      advanceDemoProgressive();
                    }}
                    onPass7x30={() => {
                      setShowcaseLocked(true);
                      passDemo7x30();
                    }}
                  />
                </PhoneMockup>
              </div>

              <div className="lg:col-span-7 space-y-3">
                <h3 className="font-display text-xl font-black text-amber-300">
                  Regia Audio Ufficiale YouTube
                </h3>
                <ul className="space-y-2 text-xs sm:text-sm text-white/75">
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Unica sorgente audio durante i round tramite player ufficiale YouTube sempre visibile.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Controlla velocità (0.5x–2x), durata clip (5s/15s/30s/Libera), step progressivi e timeline.</span>
                  </li>
                  <li className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span>Al Reveal la TV mostra il video sincronizzato (con scelta se passare o meno l&apos;audio alla TV).</span>
                  </li>
                </ul>
                <button
                  type="button"
                  onClick={() => onSelectMode('director')}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs px-4 py-2.5 cursor-pointer transition"
                >
                  <Mic className="w-4 h-4" /> Apri Regia Audio
                </button>
              </div>
            </div>
          )}

          {/* PREVIEW TAB 4: 10 MODALITÀ & PUNTEGGI (uniform phone slot) */}
          {previewTab === 'modes' && (
            <div key="tab-modes" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 flex flex-col items-center gap-3 py-2">
                <div className="h-9 flex items-center justify-center">
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3.5 py-1.5 text-xs font-extrabold text-cyan-200">
                    🤖 Quiz Automatico & Modalità
                  </span>
                </div>
                <PhoneMockup active>
                  <SongshotPhoneScreen
                    screen="quiz"
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={triggerDemoBuzz}
                    onQuizPick={(id) => {
                      setShowcaseLocked(true);
                      triggerDemoQuizPick(id);
                    }}
                    onTimelineChange={setDemoTimelinePct}
                    onAdvanceProgressiveStep={() => {
                      setShowcaseLocked(true);
                      advanceDemoProgressive();
                    }}
                    onPass7x30={passDemo7x30}
                  />
                </PhoneMockup>
              </div>
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                  {GAME_MODE_OPTIONS.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-white/12 bg-black/35 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between text-xs font-extrabold text-white">
                        <span>
                          {m.emoji} {m.label}
                        </span>
                        {m.badgeText && (
                          <span className="text-[10px] font-mono text-amber-300">{m.badgeText}</span>
                        )}
                      </div>
                      <p className="text-[10px] text-white/60 leading-snug">{m.shortDesc}</p>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="text-fuchsia-300">Selettori globali:</span>
                  <span className="rounded-full border border-fuchsia-400/35 bg-fuchsia-500/12 px-2.5 py-0.5 text-fuchsia-100">
                    ⚡ Velocità 0.5x | 1x | 1.5x | 2x
                  </span>
                  <span className="rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-0.5 text-amber-100">
                    ⏱️ Clip 5s | 15s | 30s | Libera
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-bold text-cyan-300">Punteggi combinabili:</span>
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
            </div>
          )}

          {/* PREVIEW TAB 5: DATABASE BRANI, COMMUNITY & PLAYLIST (uniform phone slot) */}
          {previewTab === 'library' && (
            <div key="tab-library" className="animate-tab-enter grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
              <div className="lg:col-span-5 flex flex-col items-center gap-3 py-2">
                <div className="h-9 flex items-center justify-center">
                  <span className="inline-flex items-center gap-1.5 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/15 px-3.5 py-1.5 text-xs font-extrabold text-fuchsia-200">
                    🎵 Scaletta da Smartphone
                  </span>
                </div>
                <PhoneMockup active>
                  <SongshotPhoneScreen
                    screen="playlist"
                    demoPreset={demoPreset}
                    demoBuzzMs={demoBuzzMs}
                    demoQuizPick={demoQuizPick}
                    demoTimelinePct={demoTimelinePct}
                    demoProgressiveStep={demoProgressiveStep}
                    demo7x30Slot={demo7x30Slot}
                    onBuzz={triggerDemoBuzz}
                    onQuizPick={triggerDemoQuizPick}
                    onTimelineChange={setDemoTimelinePct}
                    onAdvanceProgressiveStep={() => {
                      setShowcaseLocked(true);
                      advanceDemoProgressive();
                    }}
                    onPass7x30={passDemo7x30}
                  />
                </PhoneMockup>
              </div>
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
                    🎵 <strong>{dbSongsCount} brani pronti</strong> •{' '}
                    <strong>{CATEGORY_PRESETS.length + customPresetsCount} generi</strong> •{' '}
                    <strong>Playlist Community</strong>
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
            </div>
          )}

          {/* Subtle Dot Indicators + Unlock Hint */}
          <div className="flex items-center justify-center gap-2 pt-1">
            {PREVIEW_TAB_ORDER.map((id) => (
              <button
                key={id}
                type="button"
                aria-label={`Vai alla schermata ${id}`}
                onClick={() => {
                  setPreviewTab(id);
                  setShowcaseCycleKey((k) => k + 1);
                }}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  previewTab === id ? 'w-8 bg-fuchsia-400' : 'w-2 bg-white/20 hover:bg-white/40'
                }`}
              />
            ))}
            <button
              type="button"
              onClick={() => setShowcaseLocked((v) => !v)}
              className="ml-2 text-[11px] font-bold text-white/55 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            >
              {showcaseLocked ? <Unlock className="w-3 h-3 text-amber-300" /> : <Lock className="w-3 h-3" />}
              {showcaseLocked ? 'Sblocca' : 'Blocca'}
            </button>
          </div>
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
                <h3 className="font-display text-xl font-black text-white">{t('home.cardHostTitle')}</h3>
                <p className="text-xs text-white/70 mt-1 leading-relaxed">{t('home.cardHostDesc')}</p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase tracking-wider">
              {t('home.cardHostCta')} <ArrowRight className="w-4 h-4" />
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
                <h3 className="font-display text-xl font-black text-white">{t('home.cardPlayerTitle')}</h3>
                <p className="text-xs text-white/70 mt-1 leading-relaxed">{t('home.cardPlayerDesc')}</p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-cyan-300 uppercase tracking-wider">
              {t('home.cardPlayerCta')} <ArrowRight className="w-4 h-4" />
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
                <h3 className="font-display text-xl font-black text-white">{t('home.cardDirectorTitle')}</h3>
                <p className="text-xs text-white/70 mt-1 leading-relaxed">{t('home.cardDirectorDesc')}</p>
              </div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-300 uppercase tracking-wider">
              {t('home.cardDirectorCta')} <ArrowRight className="w-4 h-4" />
            </div>
          </button>
        </section>
      </main>

      <LegalFooter />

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
