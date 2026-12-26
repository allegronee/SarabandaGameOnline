import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  Flame,
  Gauge,
  Home,
  KeyRound,
  ListMusic,
  Loader2,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sliders,
  Timer,
  Tv,
  Unlock,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  GLOBAL_CLIP_DURATIONS,
  GLOBAL_PLAYBACK_RATES,
  PROGRESSIVE_CLIP_STEPS,
  PROGRESSIVE_SCORE_FACTORS,
  SUPPORTED_PLAYBACK_RATES,
  type DirectorSecretState,
  type PlaybackRate,
  type PublicGameState,
} from '../types/game';
import { ClientPeerManager, type ClientConnectionStatus } from '../net/clientPeer';
import type { DirectorAction } from '../net/protocol';
import {
  describeScoringSimulation,
  formatClipDurationLabel,
  formatScoringComboLabel,
  GAME_MODE_OPTIONS,
  getActiveScoringModes,
  QUICK_RULE_PRESETS,
  SCORING_MODE_OPTIONS,
  toggleScoringModeInList,
} from '../utils/gameModes';
import { DirectorPlaylistTab } from '../components/DirectorPlaylistTab';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { Scoreboard } from '../components/Scoreboard';
import { TrackWaveformCue } from '../components/TrackWaveformCue';
import {
  YouTubeOfficialPlayer,
  type YouTubeOfficialPlayerHandle,
} from '../components/YouTubeOfficialPlayer';
import { clearDirectorSession, loadDirectorSession, saveDirectorSession } from '../utils/session';
import { useFullscreen } from '../utils/useFullscreen';

interface DirectorViewProps {
  initialRoomCode?: string;
  initialPin?: string;
  autoResume?: boolean;
  onExitHome: () => void;
}

const CLIP_DURATION_PRESETS: Array<{ label: string; value: number | null }> = [
  { label: 'Intera', value: null },
  { label: '5s', value: 5 },
  { label: '10s', value: 10 },
  { label: '15s', value: 15 },
  { label: '30s', value: 30 },
];

export function DirectorView({
  initialRoomCode = '',
  initialPin = '',
  autoResume = false,
  onExitHome,
}: DirectorViewProps) {
  const savedSession = useRef(loadDirectorSession());
  const cleanInitialRoom = initialRoomCode.trim().toUpperCase();
  const cleanInitialPin = initialPin.trim();

  const [roomCode, setRoomCode] = useState(cleanInitialRoom || savedSession.current?.roomCode || '');
  const [pin, setPin] = useState(() => {
    if (cleanInitialPin) return cleanInitialPin;
    if (savedSession.current && (!cleanInitialRoom || cleanInitialRoom === savedSession.current.roomCode)) {
      return savedSession.current.pin;
    }
    return '';
  });
  const [status, setStatus] = useState<ClientConnectionStatus>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [secret, setSecret] = useState<DirectorSecretState | null>(null);
  const [tab, setTab] = useState<'controls' | 'tracks' | 'players' | 'match'>('controls');
  const [desktopSideTab, setDesktopSideTab] = useState<'tracks' | 'players' | 'match'>('tracks');
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreen();

  // Local Regia YouTube player state (Regia is the SOLE audio source during rounds!)
  const ytRef = useRef<YouTubeOfficialPlayerHandle | null>(null);
  const [localVolume, setLocalVolume] = useState(85);
  const [localMuted, setLocalMuted] = useState(false);
  const [localPlayback, setLocalPlayback] = useState({
    isPlaying: false,
    isBuffering: false,
    currentTime: 0,
    duration: 0,
  });
  const localPlaybackRef = useRef(localPlayback);
  localPlaybackRef.current = localPlayback;
  const lastStatusPushAtRef = useRef(0);
  const lastPushedPlayingRef = useRef<boolean | null>(null);
  const lastPushedBufferingRef = useRef<boolean | null>(null);
  const prevPhaseRef = useRef<PublicGameState['phase'] | null>(null);
  const prevTrackIdRef = useRef<string | null>(null);
  const prevCommandSeqRef = useRef<number>(0);

  const clientRef = useRef<ClientPeerManager | null>(null);
  const activePinRef = useRef(pin);

  const sendAction = useCallback((action: DirectorAction) => {
    if (action.type !== 'director_playback_status') {
      try {
        navigator.vibrate?.(22);
      } catch {
        // ignore
      }
    }
    clientRef.current?.sendDirectorAction(action);
  }, []);

  const connect = (code: string, pinVal: string, isAutoResume = false) => {
    const cleanCode = code.trim().toUpperCase();
    const cleanPin = pinVal.trim();
    if (!cleanCode || !cleanPin) return;

    activePinRef.current = cleanPin;
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}#/?mode=director&room=${encodeURIComponent(cleanCode)}`
    );

    clientRef.current?.disconnect();
    const client = new ClientPeerManager({
      onStatusChange: (st, msg) => {
        setStatus(st);
        setStatusMsg(msg ?? null);
        if (st === 'closed') {
          clearDirectorSession();
          savedSession.current = null;
          setGameState(null);
          setSecret(null);
        }
      },
      onAuthError: () => {
        clearDirectorSession();
        savedSession.current = null;
      },
      onWelcomeDirector: (st, sec) => {
        setGameState(st);
        setSecret(sec);
        saveDirectorSession({ roomCode: st.roomCode, pin: activePinRef.current });
      },
      onDirectorUpdate: (st, sec) => {
        setGameState(st);
        setSecret(sec);
      },
    });
    clientRef.current = client;
    client.connectAsDirector(cleanCode, cleanPin, { isAutoResume });
  };

  // Auto-connect from QR code OR when auto-resuming a saved Director session
  useEffect(() => {
    const saved = savedSession.current;
    if (cleanInitialRoom && cleanInitialPin) {
      connect(cleanInitialRoom, cleanInitialPin, false);
    } else if (
      autoResume &&
      saved &&
      saved.roomCode &&
      saved.pin &&
      (!cleanInitialRoom || cleanInitialRoom === saved.roomCode)
    ) {
      connect(saved.roomCode, saved.pin, true);
    }
    return () => {
      clientRef.current?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Derived active track (supports both classic rounds and Finale 7x30)
  const is7x30 = Boolean(gameState?.phase.startsWith('7x30_'));
  const active7x30Secret =
    is7x30 && secret?.slots7x30Secret && gameState?.state7x30
      ? secret.slots7x30Secret[gameState.state7x30.currentSlotIndex] ?? null
      : null;

  const activeTrack = is7x30 && active7x30Secret
    ? {
        id: active7x30Secret.trackId,
        title: active7x30Secret.title,
        artist: active7x30Secret.artist,
        youtubeId: active7x30Secret.youtubeId,
        startTime: active7x30Secret.startTime,
        playbackRate: (gameState?.activeRound?.playbackRate ?? 1) as PlaybackRate,
        durationSeconds: undefined as number | undefined,
        videoDurationSec: secret?.upcomingTracks.find((t) => t.id === active7x30Secret.trackId)?.videoDurationSec,
        pointsMultiplier: 1 as 1 | 2 | 3,
      }
    : secret?.currentTrack
    ? {
        ...secret.currentTrack,
        playbackRate: (gameState?.activeRound?.playbackRate ?? secret.currentTrack.playbackRate ?? 1) as PlaybackRate,
        durationSeconds: gameState?.activeRound?.durationSeconds ?? secret.currentTrack.durationSeconds,
        pointsMultiplier: (gameState?.activeRound?.pointsMultiplier ?? secret.currentTrack.pointsMultiplier ?? 1) as
          | 1
          | 2
          | 3,
      }
    : null;

  const isRevealedPhase = gameState?.phase === 'revealed';
  // During REVEAL, playback rate is ALWAYS 1x and clip limit is disabled
  const effectivePlayerRate: PlaybackRate = isRevealedPhase ? 1 : activeTrack?.playbackRate ?? 1;
  const effectiveClipDuration =
    isRevealedPhase || is7x30 ? undefined : activeTrack?.durationSeconds;

  // Synchronize Regia YouTube player with phase transitions triggered on Host/TV or Player Buzzers!
  useEffect(() => {
    if (!gameState || !secret) return;
    const phase = gameState.phase;
    const prevPhase = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    if (prevPhase === phase) return;

    // Auto-pause immediately on BUZZED, WRONG_PAUSE, ALL_WRONG, LOBBY, or 7x30 end
    if (
      phase === 'buzzed' ||
      phase === 'wrong_pause' ||
      phase === 'all_wrong' ||
      phase === 'lobby' ||
      phase === '7x30_won' ||
      phase === '7x30_lost'
    ) {
      ytRef.current?.pause();
    }

    // If REVEAL was triggered remotely (e.g. Auto Quiz correct answer or TV keyboard),
    // ALWAYS reset speed to 1x before continuing — or pause if audio transferred to TV!
    if (phase === 'revealed') {
      ytRef.current?.resetSpeedForReveal(!secret.passAudioToTvOnReveal);
    }

    // If a new round is cued as 'ready', ensure player pauses at track start
    if (phase === 'ready' && prevPhase !== null) {
      ytRef.current?.pause();
    }
  }, [gameState?.phase, secret?.passAudioToTvOnReveal, gameState, secret]);

  // Reset local playhead readout when active track changes
  useEffect(() => {
    const nextId = activeTrack?.id ?? null;
    if (nextId !== prevTrackIdRef.current) {
      prevTrackIdRef.current = nextId;
      setLocalPlayback((prev) => ({
        ...prev,
        currentTime: activeTrack?.startTime ?? 0,
      }));
    }
  }, [activeTrack?.id, activeTrack?.startTime]);

  // Handle remote restart command from Host TV
  useEffect(() => {
    if (!secret) return;
    if (secret.directorCommandSeq !== prevCommandSeqRef.current) {
      prevCommandSeqRef.current = secret.directorCommandSeq;
      if (activeTrack && (gameState?.phase === 'playing' || gameState?.phase === '7x30_active')) {
        ytRef.current?.playFromUserGesture(activeTrack.startTime, effectivePlayerRate);
      }
    }
  }, [secret, activeTrack, gameState?.phase, effectivePlayerRate]);

  // Report Regia YouTube player status back to Host/TV (throttled ~350ms, instant on state changes)
  const handlePlayerStatusChange = useCallback(
    (st: { isPlaying: boolean; isBuffering: boolean; currentTime: number; duration: number }) => {
      setLocalPlayback(st);
      const now = Date.now();
      const stateChanged =
        st.isPlaying !== lastPushedPlayingRef.current || st.isBuffering !== lastPushedBufferingRef.current;
      if (stateChanged || now - lastStatusPushAtRef.current >= 350) {
        lastStatusPushAtRef.current = now;
        lastPushedPlayingRef.current = st.isPlaying;
        lastPushedBufferingRef.current = st.isBuffering;
        sendAction({
          type: 'director_playback_status',
          isPlaying: st.isPlaying,
          isBuffering: st.isBuffering,
          currentTime: Math.round(st.currentTime * 10) / 10,
          videoDuration: st.duration > 10 ? Math.round(st.duration) : undefined,
          trackId: activeTrack?.id,
        });
      }
    },
    [sendAction, activeTrack?.id]
  );

  // Explicit User-Gesture Playback Handlers (100% Mobile Autoplay Compliant!)
  const handleDirectorPlayClick = () => {
    if (!activeTrack) return;
    const startSec =
      gameState?.phase === 'ready' || gameState?.phase === 'lobby'
        ? activeTrack.startTime
        : undefined;
    ytRef.current?.playFromUserGesture(startSec, effectivePlayerRate);
    sendAction({
      type: 'play',
      currentTime: startSec ?? localPlaybackRef.current.currentTime,
    });
  };

  const handleDirectorPauseClick = () => {
    ytRef.current?.pause();
    sendAction({
      type: 'pause',
      currentTime: ytRef.current?.getCurrentTime() ?? localPlaybackRef.current.currentTime,
    });
  };

  const handleDirectorRestartClick = () => {
    if (!activeTrack) return;
    ytRef.current?.playFromUserGesture(activeTrack.startTime, effectivePlayerRate);
    sendAction({ type: 'restart' });
  };

  const handleDirectorResumeAfterWrong = () => {
    ytRef.current?.playFromUserGesture(undefined, effectivePlayerRate);
    sendAction({ type: 'resume_after_wrong' });
  };

  const handleDirectorRevealClick = (forceVideo = false) => {
    const passToTv = Boolean(secret?.passAudioToTvOnReveal);
    // Mandatory: ALWAYS reset speed to 1x BEFORE continuing (or pause if transferring audio to TV)
    const curTime = ytRef.current?.resetSpeedForReveal(!passToTv) ?? localPlaybackRef.current.currentTime;
    sendAction({
      type: 'reveal',
      forceVideo,
      currentTime: Math.round(curTime * 100) / 100,
      sentAt: Date.now(),
      audioOnTv: passToTv,
    });
  };

  const handleDirectorJudgeCorrect = () => {
    const passToTv = Boolean(secret?.passAudioToTvOnReveal);
    const curTime = ytRef.current?.resetSpeedForReveal(!passToTv) ?? localPlaybackRef.current.currentTime;
    sendAction({
      type: 'judge_correct',
      currentTime: Math.round(curTime * 100) / 100,
      sentAt: Date.now(),
    });
  };

  const handleDirectorStart7x30 = () => {
    if (activeTrack) {
      ytRef.current?.playFromUserGesture(activeTrack.startTime, 1);
    }
    sendAction({ type: 'start_7x30' });
  };

  const handleDirectorSeekLive = (sec: number) => {
    ytRef.current?.seekTo(sec);
    setLocalPlayback((prev) => ({ ...prev, currentTime: sec }));
    sendAction({ type: 'seek_audio', seconds: sec });
  };

  const handleChangeSpeed = (rate: PlaybackRate) => {
    ytRef.current?.setPlaybackRate(rate);
    if (activeTrack && !is7x30) {
      sendAction({
        type: 'update_track_meta',
        trackId: activeTrack.id,
        playbackRate: rate,
      });
    }
  };

  const handleChangeClipDuration = (durationSeconds: number | null) => {
    if (activeTrack && !is7x30) {
      sendAction({
        type: 'update_track_meta',
        trackId: activeTrack.id,
        durationSeconds,
      });
    }
  };

  // === AUTO-RECONNECTING SCREEN ===
  if (status === 'reconnecting' && (!gameState || !secret)) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4">
        <div className="stage-card rounded-3xl p-6 max-w-sm w-full space-y-5 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto">
            <Loader2 className="w-8 h-8 text-amber-300 animate-spin" />
          </div>
          <div className="space-y-1.5">
            <div className="font-display text-2xl font-extrabold text-white">Riconnessione Regia</div>
            <p className="text-xs text-white/70">
              {statusMsg || `Tentativo di connessione alla stanza ${roomCode}...`}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => clientRef.current?.reconnectNow()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-fuchsia-600 hover:brightness-110 py-3.5 text-sm font-extrabold cursor-pointer transition"
            >
              <RefreshCw className="w-4 h-4" /> Riconnetti ora
            </button>
            <button
              type="button"
              onClick={() => {
                clientRef.current?.disconnect();
                setStatus('idle');
                setStatusMsg(null);
              }}
              className="w-full rounded-2xl bg-white/10 hover:bg-white/15 py-3 text-xs font-bold text-white/80 cursor-pointer transition"
            >
              Inserisci altro codice / PIN
            </button>
          </div>
        </div>
      </div>
    );
  }

  // === LOGIN / CONNECT SCREEN ===
  if (status === 'idle' || status === 'error' || status === 'closed' || !gameState || !secret) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4">
        <div className="stage-card rounded-3xl p-6 max-w-sm w-full space-y-5 relative">
          <button
            type="button"
            onClick={() => {
              clientRef.current?.disconnect();
              onExitHome();
            }}
            className="absolute top-4 left-4 p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
          >
            <Home className="w-4 h-4" />
          </button>

          <div className="text-center pt-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-[11px] font-extrabold uppercase tracking-widest text-amber-300 mb-2">
              <Mic className="w-3.5 h-3.5" /> Regia SONGSHOT
            </div>
            <div className="font-display text-2xl font-extrabold text-white">CONSOLE REGIA AUDIO</div>
            <p className="text-xs text-white/65 mt-1">
              Collega questo dispositivo alla cassa audio: riproduce il player ufficiale YouTube e comanda la TV.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              connect(roomCode, pin, false);
            }}
            className="space-y-4"
          >
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
                Codice Stanza
              </label>
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().slice(0, 6))}
                placeholder="ES. K7M2"
                required
                className="w-full rounded-2xl bg-black/45 border border-white/20 px-4 py-3 text-center font-display text-2xl font-bold tracking-[0.25em] text-cyan-200 focus:outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1">
                PIN Regia (4 cifre)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="0000"
                required
                className="w-full rounded-2xl bg-black/45 border border-white/20 px-4 py-3 text-center font-display text-2xl font-bold tracking-[0.35em] text-amber-300 focus:outline-none focus:border-amber-400"
              />
            </div>

            {statusMsg && (
              <div
                className={`rounded-xl px-3 py-2 text-xs font-semibold text-center ${
                  status === 'error'
                    ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                    : 'bg-amber-500/15 border border-amber-400/35 text-amber-200'
                }`}
              >
                {statusMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'connecting' || !roomCode.trim() || pin.length < 4}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-500 to-fuchsia-600 hover:brightness-110 disabled:opacity-45 py-4 font-extrabold cursor-pointer transition"
            >
              {status === 'connecting' ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Connessione...
                </>
              ) : (
                <>
                  <KeyRound className="w-5 h-5" /> CONNETTI REGIA
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  const buzzedPlayer = gameState.players.find((p) => p.id === gameState.buzzedPlayerId) ?? null;
  const activeSideTab: 'tracks' | 'players' | 'match' = tab === 'controls' ? desktopSideTab : tab;
  const defaultModeRate: PlaybackRate = gameState.rules?.playbackRate ?? 1;
  const isProgressiveMode = gameState.rules?.gameMode === 'progressive';
  const progressiveStepIdx = gameState.activeRound?.progressiveStepIndex ?? 0;
  const canUnlockNextProgressive =
    isProgressiveMode && !is7x30 && gameState.phase !== 'revealed' && progressiveStepIdx < PROGRESSIVE_CLIP_STEPS.length - 1;
  // On mobile, if audio is playing while user opens another tab, keep the visible YouTube player mounted & uncovered!
  const keepPlayerVisibleOnMobile = tab === 'controls' || localPlayback.isPlaying;

  return (
    <div className="min-h-dvh flex flex-col w-full max-w-lg lg:max-w-[2000px] mx-auto">
      {/* Top Status Bar */}
      <header className="sticky top-0 z-20 px-4 lg:px-6 py-3 border-b border-white/10 bg-[#08051f]/90 backdrop-blur-md flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Mic className="w-5 h-5 text-amber-400" />
          <div>
            <div className="font-display text-sm font-extrabold text-amber-300 tracking-wider">
              REGIA SONGSHOT • {gameState.roomCode}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-white/60">
              {status === 'connected' ? (
                <Wifi className="w-3 h-3 text-emerald-400" />
              ) : (
                <WifiOff className="w-3 h-3 text-amber-400 animate-pulse" />
              )}
              <span>{gameState.players.filter((p) => p.connected).length} giocatori online</span>
              <span className="text-white/30">•</span>
              <span className="text-emerald-300 font-semibold">Sorgente Audio</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title={isFullscreen ? 'Esci da schermo intero' : 'Schermo intero'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 text-amber-300" /> : <Maximize2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => {
              ytRef.current?.stop();
              clientRef.current?.disconnect();
              void exitFullscreen();
              onExitHome();
            }}
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title="Esci (potrai riconnetterti dalla Home)"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>
      </header>

      {status === 'reconnecting' && (
        <div className="mx-3 mt-3 rounded-2xl bg-amber-500/20 border border-amber-400/50 px-3.5 py-2.5 text-xs font-bold text-amber-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Loader2 className="w-4 h-4 animate-spin shrink-0 text-amber-300" />
            <span className="truncate">{statusMsg || 'Riconnessione alla TV...'}</span>
          </div>
          <button
            type="button"
            onClick={() => clientRef.current?.reconnectNow()}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-400 text-slate-950 px-2.5 py-1 text-[11px] font-extrabold cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3 h-3" /> Riconnetti ora
          </button>
        </div>
      )}

      {/* Responsive Content Grid */}
      <main className="flex-1 p-3 pb-24 lg:p-6 lg:pb-6 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        {/* Left Main Column: Visible Official YouTube Player + Live Regia Controls */}
        <section
          className={`space-y-3.5 lg:col-span-7 ${
            keepPlayerVisibleOnMobile ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* OFFICIAL VISIBLE YOUTUBE PLAYER (ALWAYS >= 200x200px, ZERO OVERLAYS!) */}
          {activeTrack?.youtubeId && (
            <div className="stage-card rounded-2xl p-3 sm:p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                  <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
                  Player Ufficiale YouTube (Audio Regia)
                </span>
                <div className="flex items-center gap-1.5">
                  {localPlayback.isBuffering && (
                    <span className="text-cyan-300 font-bold inline-flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Buffering
                    </span>
                  )}
                  {localPlayback.isPlaying && (
                    <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 text-[10px] font-extrabold text-emerald-300">
                      IN ONDA • {effectivePlayerRate}x
                    </span>
                  )}
                  {effectiveClipDuration && (
                    <span className="rounded-full bg-cyan-500/20 border border-cyan-400/40 px-2 py-0.5 text-[10px] font-extrabold text-cyan-200">
                      Stop auto {effectiveClipDuration}s
                    </span>
                  )}
                </div>
              </div>

              <YouTubeOfficialPlayer
                ref={ytRef}
                videoId={activeTrack.youtubeId}
                startSeconds={activeTrack.startTime}
                playbackRate={effectivePlayerRate}
                durationSeconds={effectiveClipDuration}
                autoPlay={is7x30 && gameState.phase === '7x30_active'}
                muted={localMuted}
                volume={localVolume}
                controls
                onStatusChange={handlePlayerStatusChange}
                onDurationReached={() => {
                  sendAction({ type: 'clip_duration_reached' });
                }}
                onEmbedError={(_code, msg, blocked) => {
                  if (activeTrack) {
                    sendAction({
                      type: 'update_track_meta',
                      trackId: activeTrack.id,
                      embedStatus: 'error',
                      embedError: blocked ? msg : msg,
                    });
                  }
                }}
              />

              {/* Regia Local Volume + Speed + Clip Limit Bar (strictly BELOW the iframe!) */}
              {tab === 'controls' || typeof window === 'undefined' ? (
                <div className="space-y-2.5 pt-1">
                  {/* Volume & Audio-to-TV Toggle */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-black/35 border border-white/10 px-3 py-2">
                    <div className="flex items-center gap-2 flex-1 min-w-[160px]">
                      <button
                        type="button"
                        onClick={() => setLocalMuted((m) => !m)}
                        className="text-white/80 hover:text-white cursor-pointer"
                        title={localMuted ? 'Attiva audio Regia' : 'Muta audio Regia'}
                      >
                        {localMuted || localVolume === 0 ? (
                          <VolumeX className="w-4 h-4 text-rose-400" />
                        ) : (
                          <Volume2 className="w-4 h-4 text-emerald-300" />
                        )}
                      </button>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={localMuted ? 0 : localVolume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setLocalVolume(v);
                          if (v > 0 && localMuted) setLocalMuted(false);
                        }}
                        className="flex-1 accent-fuchsia-500 cursor-pointer"
                        aria-label="Volume cassa Regia"
                      />
                      <span className="text-[11px] font-mono font-bold text-white/75 w-8 text-right tabular-nums">
                        {localMuted ? '0%' : `${localVolume}%`}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'toggle_pass_audio_to_tv' })}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold cursor-pointer transition ${
                        secret.passAudioToTvOnReveal
                          ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                          : 'border-white/15 bg-white/5 text-white/70 hover:text-white'
                      }`}
                      title="Se attivo, al Reveal la Regia va in pausa e l'audio passa alla TV"
                    >
                      <Tv className="w-3.5 h-3.5" />
                      {secret.passAudioToTvOnReveal ? 'Audio → TV al Reveal: ON' : 'Audio su Regia al Reveal'}
                    </button>
                  </div>

                  {/* Speed (setPlaybackRate) & Clip Duration controls */}
                  {!is7x30 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-2 space-y-1.5">
                        <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-white/60">
                          <span className="inline-flex items-center gap-1">
                            <Gauge className="w-3 h-3 text-fuchsia-400" /> Velocità Round
                          </span>
                          {isRevealedPhase && <span className="text-emerald-300">Reset 1x al Reveal</span>}
                        </div>
                        <div className="grid grid-cols-6 gap-1">
                          {SUPPORTED_PLAYBACK_RATES.map((rate) => {
                            const selected = (activeTrack.playbackRate ?? 1) === rate;
                            return (
                              <button
                                key={rate}
                                type="button"
                                onClick={() => handleChangeSpeed(rate)}
                                className={`rounded-lg py-1 text-[10px] font-extrabold cursor-pointer transition ${
                                  selected
                                    ? rate < 1
                                      ? 'bg-violet-500 text-white'
                                      : rate > 1
                                      ? 'bg-pink-500 text-white'
                                      : 'bg-amber-400 text-slate-950'
                                    : 'bg-white/8 text-white/70 hover:bg-white/15'
                                }`}
                              >
                                {rate}x
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="rounded-xl bg-black/35 border border-white/10 px-2.5 py-2 space-y-1.5">
                        <div className="text-[10px] font-extrabold uppercase tracking-wider text-white/60">
                          Stop Automatico Clip
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {CLIP_DURATION_PRESETS.map((opt) => {
                            const selected = (activeTrack.durationSeconds ?? null) === opt.value;
                            return (
                              <button
                                key={opt.label}
                                type="button"
                                onClick={() => handleChangeClipDuration(opt.value)}
                                className={`rounded-lg py-1 text-[10px] font-extrabold cursor-pointer transition ${
                                  selected
                                    ? 'bg-cyan-400 text-slate-950'
                                    : 'bg-white/8 text-white/70 hover:bg-white/15'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          )}

          {/* Live Round Controls (shown when tab === 'controls' on mobile, always on lg+) */}
          <div className={`space-y-3.5 ${tab === 'controls' ? 'block' : 'hidden lg:block'}`}>
            {/* SECRET SOLUTION CARD */}
            <div className="rounded-2xl border-2 border-amber-400/50 bg-gradient-to-br from-amber-500/20 to-fuchsia-950/40 p-4 space-y-1">
              <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-widest text-amber-300">
                <span>
                  {is7x30
                    ? 'SOLUZIONE 7x30 IN ONDA'
                    : `BRANO ${gameState.trackIndex + 1} / ${gameState.totalTracks} (SEGRETO)`}
                </span>
                <span className="text-white/60">
                  {gameState.phase.toUpperCase()}
                </span>
              </div>

              {activeTrack ? (
                <>
                  <div className="font-display text-2xl font-extrabold text-white leading-tight">
                    {activeTrack.title}
                  </div>
                  <div className="text-base font-semibold text-amber-200">{activeTrack.artist}</div>
                  <div className="text-[11px] text-white/55 pt-1 flex flex-wrap items-center gap-1.5">
                    <span>YouTube • Inizio: {activeTrack.startTime}s</span>
                    {activeTrack.pointsMultiplier > 1 && (
                      <span className="rounded bg-amber-400 text-slate-950 px-1.5 py-0.5 text-[10px] font-black">
                        ⚡ PUNTI x{activeTrack.pointsMultiplier}!
                      </span>
                    )}
                    {activeTrack.playbackRate !== 1 && (
                      <span className="rounded bg-violet-500/25 border border-violet-400/50 px-1.5 py-0.5 text-[10px] font-bold text-violet-100">
                        {activeTrack.playbackRate < 1 ? '🐢' : '🚀'} {activeTrack.playbackRate}x
                      </span>
                    )}
                    {activeTrack.durationSeconds && (
                      <span className="rounded bg-cyan-500/20 border border-cyan-400/40 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200">
                        ⏱️ Clip {activeTrack.durationSeconds}s
                      </span>
                    )}
                  </div>
                  {gameState.phase === 'revealed' && secret.buzzedReactionMs !== null && (
                    <div className="pt-1.5 mt-1.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="text-cyan-200 font-semibold inline-flex items-center gap-1">
                        <Timer className="w-3.5 h-3.5 text-amber-300" /> Ultima reazione:
                      </span>
                      <span className="font-display font-extrabold text-amber-300 tabular-nums">
                        {secret.buzzedReactionMs.toLocaleString('it-IT')} ms
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-sm text-white/60">Nessun brano selezionato — aggiungi brani nella scheda Brani</div>
              )}
            </div>

            {/* LIVE TIMELINE SCRUBBER */}
            {activeTrack && (
              <TrackWaveformCue
                compact
                track={activeTrack}
                livePositionSec={localPlayback.currentTime}
                liveDurationSec={localPlayback.duration || activeTrack.videoDurationSec}
                liveIsPlaying={localPlayback.isPlaying}
                onSeekLive={handleDirectorSeekLive}
                onChangeStartTime={(sec) =>
                  sendAction({
                    type: 'set_track_start_time',
                    trackId: activeTrack.id,
                    startTime: sec,
                  })
                }
              />
            )}

            {/* 7x30 CONTROLS */}
            {is7x30 && gameState.state7x30 ? (
              <div className="stage-card rounded-2xl p-4 space-y-3.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Flame className="w-4 h-4" /> 7x30 — {gameState.state7x30.finalistName}
                  </div>
                  <div className="font-display text-2xl font-extrabold text-white tabular-nums">
                    {(gameState.state7x30.timeRemainingMs / 1000).toFixed(1)}s
                  </div>
                </div>

                {gameState.phase === '7x30_ready' && (
                  <button
                    type="button"
                    onClick={handleDirectorStart7x30}
                    className="w-full py-5 rounded-2xl bg-gradient-to-r from-amber-500 to-fuchsia-600 font-display text-xl font-extrabold cursor-pointer"
                  >
                    ▶ VIA AL 7x30!
                  </button>
                )}

                {gameState.phase === '7x30_active' && (
                  <div className="grid grid-cols-1 gap-3">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: '7x30_correct' })}
                      className="py-6 rounded-2xl bg-emerald-500 active:bg-emerald-400 text-slate-950 font-display text-2xl font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                    >
                      <CheckCircle2 className="w-7 h-7" /> INDOVINATA!
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: '7x30_pass' })}
                      className="py-5 rounded-2xl bg-fuchsia-600 active:bg-fuchsia-500 text-white font-display text-2xl font-extrabold flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                    >
                      <SkipForward className="w-7 h-7" /> PASSO!
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    ytRef.current?.stop();
                    sendAction({ type: '7x30_abort' });
                  }}
                  className="w-full py-2.5 rounded-xl bg-white/10 text-xs font-bold cursor-pointer"
                >
                  Chiudi 7x30 e torna al palco
                </button>
              </div>
            ) : (
              <>
                {/* PHASE-SPECIFIC CONTROLS */}
                {gameState.phase === 'lobby' ? (
                  <div className="stage-card rounded-2xl p-4 space-y-3">
                    <button
                      type="button"
                      disabled={gameState.totalTracks === 0}
                      onClick={() => sendAction({ type: 'start_game' })}
                      className="w-full py-4 rounded-2xl bg-gradient-to-r from-amber-500 via-fuchsia-600 to-indigo-600 disabled:opacity-40 font-display text-lg font-extrabold cursor-pointer shadow-lg"
                    >
                      {gameState.totalTracks === 0 ? 'SCALETTA VUOTA' : 'APRI PALCO & PREPARA ROUND 1'}
                    </button>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={gameState.totalTracks === 0}
                        onClick={() => {
                          const leader = [...gameState.players].sort((a, b) => b.score - a.score)[0];
                          sendAction({ type: 'setup_7x30', finalistId: leader?.id || 'studio_guest' });
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/30 to-rose-500/30 border border-amber-400/40 text-amber-200 disabled:opacity-40 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Flame className="w-4 h-4" /> Finale 7x30
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendAction({
                            type: 'set_control_mode',
                            mode: gameState.controlMode === 'host' ? 'auto' : 'host',
                          })
                        }
                        className="px-3 py-2.5 rounded-xl bg-white/10 text-xs font-bold cursor-pointer"
                      >
                        Modo: {gameState.controlMode === 'host' ? 'Conduttore' : 'Auto'}
                      </button>
                    </div>
                  </div>
                ) : gameState.phase === 'wrong_pause' ? (
                  <div className="py-4 space-y-3 text-center">
                    <div className="font-display text-3xl font-black uppercase tracking-wider text-red-500">ERRORE</div>
                    <button
                      type="button"
                      onClick={handleDirectorResumeAfterWrong}
                      className="w-full py-3.5 rounded-xl bg-white text-slate-950 font-extrabold text-base cursor-pointer"
                    >
                      ▶ Riprendi Round
                    </button>
                  </div>
                ) : gameState.phase === 'all_wrong' ? (
                  <div className="py-4 space-y-3 text-center">
                    <div className="font-display text-2xl font-black uppercase tracking-wider text-red-500">
                      NESSUNO HA INDOVINATO
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => handleDirectorRevealClick(true)}
                        className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-fuchsia-600 hover:brightness-110 text-white font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-lg cursor-pointer transition"
                      >
                        <Video className="w-5 h-5" /> Mostra canzone con video
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          ytRef.current?.pause();
                          sendAction({ type: 'next_track' });
                        }}
                        className="w-full py-3.5 px-4 rounded-xl bg-white hover:bg-white/90 text-slate-950 font-extrabold text-sm sm:text-base inline-flex items-center justify-center gap-2 cursor-pointer transition"
                      >
                        <SkipForward className="w-5 h-5" /> Prossimo brano
                      </button>
                    </div>
                  </div>
                ) : gameState.phase === 'buzzed' && buzzedPlayer ? (
                  <div className="rounded-2xl border-2 border-fuchsia-400 bg-fuchsia-950/50 p-4 space-y-3">
                    <div className="text-center space-y-1">
                      <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                        SI È PRENOTATO (AUDIO IN PAUSA)
                      </div>
                      <div className="font-display text-3xl font-extrabold text-white mt-0.5 flex items-center justify-center gap-2.5">
                        <PlayerAvatar
                          avatar={buzzedPlayer.avatar}
                          name={buzzedPlayer.name}
                          color={buzzedPlayer.color}
                          className="w-10 h-10 text-2xl border-2"
                        />
                        <span>{buzzedPlayer.name}</span>
                      </div>
                      {secret.buzzedReactionMs !== null && (
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 px-3.5 py-1 text-sm font-display font-extrabold text-cyan-200 tabular-nums mt-1">
                          <Timer className="w-4 h-4 text-amber-300" />
                          {secret.buzzedReactionMs.toLocaleString('it-IT')} ms
                        </div>
                      )}
                    </div>

                    {secret.buzzTimings.length > 1 && (
                      <div className="rounded-xl bg-black/35 border border-white/10 p-2.5 space-y-1">
                        <div className="text-[10px] font-bold uppercase tracking-widest text-white/55">
                          Foto-finish prenotazioni
                        </div>
                        {secret.buzzTimings.map((entry, idx) => (
                          <div key={entry.playerId} className="flex items-center justify-between text-xs">
                            <span
                              className={`inline-flex items-center gap-1.5 ${
                                entry.accepted ? 'font-bold text-amber-200' : 'text-white/75'
                              }`}
                            >
                              <span>#{idx + 1}</span>
                              <PlayerAvatar avatar={entry.playerAvatar} name={entry.playerName} inline className="w-4 h-4" />
                              <span>{entry.playerName}</span>
                            </span>
                            <span className="font-display font-bold tabular-nums text-cyan-300">
                              {entry.deltaFromFirstMs === 0
                                ? `${entry.reactionMs.toLocaleString('it-IT')} ms`
                                : `+${entry.deltaFromFirstMs.toLocaleString('it-IT')} ms`}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={handleDirectorJudgeCorrect}
                        className="py-5 rounded-2xl bg-emerald-500 active:bg-emerald-400 text-slate-950 font-extrabold text-lg flex flex-col items-center justify-center gap-1 cursor-pointer"
                      >
                        <CheckCircle2 className="w-7 h-7" /> ESATTO & REVEAL
                      </button>
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'judge_wrong' })}
                        className="py-5 rounded-2xl bg-rose-600 active:bg-rose-500 text-white font-extrabold text-lg flex flex-col items-center justify-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-7 h-7" /> ERRORE
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        ytRef.current?.playFromUserGesture(undefined, effectivePlayerRate);
                        sendAction({ type: 'unlock_buzzers' });
                      }}
                      className="w-full py-2 rounded-xl bg-white/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Unlock className="w-3.5 h-3.5" /> Annulla prenotazione & riprendi
                    </button>
                  </div>
                ) : (
                  /* PLAYBACK TRANSPORT (ready / playing / revealed) */
                  <div className="stage-card rounded-2xl p-4 space-y-3">
                    {/* Progressive Step Bar & Unlock Button */}
                    {isProgressiveMode && gameState.phase !== 'revealed' && (
                      <div className="rounded-xl border border-cyan-400/35 bg-cyan-950/30 p-3 space-y-2.5">
                        <div className="flex items-center justify-between text-[11px] font-extrabold text-cyan-200">
                          <span>📈 Modalità Progressiva</span>
                          <span className="text-amber-300">
                            Valore step: {Math.round(PROGRESSIVE_SCORE_FACTORS[progressiveStepIdx] * 100)}% pt
                          </span>
                        </div>
                        <div className="grid grid-cols-5 gap-1">
                          {PROGRESSIVE_CLIP_STEPS.map((sec, idx) => (
                            <div
                              key={sec}
                              className={`rounded-lg py-1 text-center font-mono text-[11px] font-black border ${
                                idx === progressiveStepIdx
                                  ? 'border-amber-300 bg-amber-400 text-slate-950'
                                  : idx < progressiveStepIdx
                                  ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                                  : 'border-white/10 bg-white/5 text-white/40'
                              }`}
                            >
                              {sec}s
                            </div>
                          ))}
                        </div>
                        {canUnlockNextProgressive && activeTrack && (
                          <button
                            type="button"
                            onClick={() => {
                              sendAction({ type: 'advance_progressive_step' });
                              ytRef.current?.playFromUserGesture(activeTrack.startTime, effectivePlayerRate);
                            }}
                            className="w-full py-2.5 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 shadow cursor-pointer"
                          >
                            <Play className="w-4 h-4 fill-current" />
                            Sblocca Step {progressiveStepIdx + 2}/{PROGRESSIVE_CLIP_STEPS.length} (
                            {PROGRESSIVE_CLIP_STEPS[progressiveStepIdx + 1]}s •{' '}
                            {Math.round(PROGRESSIVE_SCORE_FACTORS[progressiveStepIdx + 1] * 100)}% pt)
                          </button>
                        )}
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      {gameState.phase === 'revealed' ? (
                        <button
                          type="button"
                          onClick={() => {
                            ytRef.current?.pause();
                            sendAction({ type: 'next_track' });
                          }}
                          className="col-span-2 py-4 rounded-2xl bg-gradient-to-r from-cyan-500 to-fuchsia-600 text-white font-extrabold text-lg flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                        >
                          PROSSIMO BRANO <SkipForward className="w-6 h-6 fill-current" />
                        </button>
                      ) : localPlayback.isPlaying ? (
                        <button
                          type="button"
                          onClick={handleDirectorPauseClick}
                          className="col-span-2 py-4 rounded-2xl bg-amber-500 text-slate-950 font-extrabold text-lg flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Pause className="w-6 h-6 fill-current" /> PAUSA MUSICA
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!activeTrack}
                          onClick={handleDirectorPlayClick}
                          className="col-span-2 py-4 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-amber-500 disabled:opacity-45 text-white font-extrabold text-lg flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                        >
                          <Play className="w-6 h-6 fill-current" /> AVVIA ROUND / PLAY
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          ytRef.current?.pause();
                          sendAction({ type: 'prev_track' });
                        }}
                        className="py-3 rounded-xl bg-white/10 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <SkipBack className="w-4 h-4" /> Precedente
                      </button>

                      {gameState.phase === 'revealed' ? (
                        <button
                          type="button"
                          onClick={() =>
                            localPlayback.isPlaying ? handleDirectorPauseClick() : handleDirectorPlayClick()
                          }
                          className="py-3 rounded-xl bg-white/10 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          {localPlayback.isPlaying ? (
                            <>
                              <Pause className="w-4 h-4" /> Pausa Regia
                            </>
                          ) : (
                            <>
                              <Play className="w-4 h-4" /> Riascolta
                            </>
                          )}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            ytRef.current?.pause();
                            sendAction({ type: 'next_track' });
                          }}
                          className="py-3 rounded-xl bg-white/10 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          Prossimo <SkipForward className="w-4 h-4" />
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={handleDirectorRestartClick}
                        className={`py-3 rounded-xl bg-white/10 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer ${
                          gameState.phase === 'revealed' ? 'col-span-2' : ''
                        }`}
                      >
                        <RotateCcw className="w-4 h-4" /> Riavvia da {activeTrack?.startTime ?? 0}s
                      </button>

                      {gameState.phase !== 'revealed' && (
                        <button
                          type="button"
                          onClick={() => handleDirectorRevealClick(false)}
                          className="py-3 rounded-xl bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Eye className="w-4 h-4" /> Rivela su TV
                        </button>
                      )}
                    </div>

                    {/* Quick 7x30 Launch & Mode */}
                    <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          ytRef.current?.pause();
                          const leader = [...gameState.players].sort((a, b) => b.score - a.score)[0];
                          sendAction({ type: 'setup_7x30', finalistId: leader?.id || 'studio_guest' });
                        }}
                        className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500/30 to-rose-500/30 border border-amber-400/40 text-amber-200 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Flame className="w-4 h-4" /> Prepara Finale 7x30 (Leader)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendAction({
                            type: 'set_control_mode',
                            mode: gameState.controlMode === 'host' ? 'auto' : 'host',
                          })
                        }
                        className="px-3 py-2.5 rounded-xl bg-white/10 text-xs font-bold cursor-pointer"
                      >
                        Modo: {gameState.controlMode === 'host' ? 'Conduttore' : 'Auto'}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>

        {/* Right Column: Playlist / Players / Match Rules */}
        <aside
          className={`space-y-3.5 lg:col-span-5 lg:sticky lg:top-[74px] ${
            tab === 'controls' ? 'hidden lg:block' : 'block'
          }`}
        >
          {/* Desktop Side Panel Switcher */}
          <div className="hidden lg:grid grid-cols-3 gap-1.5">
            {[
              { id: 'tracks' as const, label: `Brani (${secret.upcomingTracks.length})`, icon: ListMusic },
              { id: 'players' as const, label: `Punti (${gameState.players.length})`, icon: Users },
              { id: 'match' as const, label: 'Partita', icon: Sliders },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setDesktopSideTab(id);
                  if (tab !== 'controls') setTab(id);
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl py-2.5 px-2 text-xs font-bold transition cursor-pointer ${
                  activeSideTab === id
                    ? 'bg-amber-500 text-slate-950 shadow'
                    : 'bg-white/8 text-white/70 hover:bg-white/15'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{label}</span>
              </button>
            ))}
          </div>

          <div className="lg:max-h-[calc(100dvh-10.5rem)] lg:overflow-y-auto lg:pr-1 space-y-3.5">
            {activeSideTab === 'tracks' && (
              <DirectorPlaylistTab
                tracks={secret.upcomingTracks}
                currentTrackIndex={gameState.trackIndex}
                defaultPlaybackRate={defaultModeRate}
                onAction={sendAction}
                onSelectTrackAndGoLive={(index) => {
                  ytRef.current?.pause();
                  sendAction({ type: 'select_track', index });
                  setTab('controls');
                }}
              />
            )}

            {activeSideTab === 'players' && (
              <div className="stage-card rounded-2xl p-4 space-y-3">
                <Scoreboard
                  players={gameState.players}
                  buzzedPlayerId={gameState.buzzedPlayerId}
                  lockedPlayerIds={gameState.lockedPlayerIds}
                  editable
                  compact
                  onAdjustScore={(pid, delta) => sendAction({ type: 'adjust_score', playerId: pid, delta })}
                  onKick={(pid) => sendAction({ type: 'kick_player', playerId: pid })}
                />
              </div>
            )}

            {activeSideTab === 'match' && (
              <div className="space-y-3.5">
                {/* Control Mode + Base Points */}
                <div className="stage-card rounded-2xl p-4 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    Controllo & Punti Base
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'set_control_mode', mode: 'host' })}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                        gameState.controlMode === 'host'
                          ? 'border-fuchsia-400 bg-fuchsia-500/25 text-white'
                          : 'border-white/10 bg-white/5 text-white/65'
                      }`}
                    >
                      Con Conduttore
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'set_control_mode', mode: 'auto' })}
                      className={`py-2.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                        gameState.controlMode === 'auto'
                          ? 'border-cyan-400 bg-cyan-500/25 text-white'
                          : 'border-white/10 bg-white/5 text-white/65'
                      }`}
                    >
                      Automatica (Quiz)
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-bold text-white/70">Punti base per brano</span>
                    <div className="flex items-center gap-1.5">
                      {[50, 100, 200].map((pts) => (
                        <button
                          key={pts}
                          type="button"
                          onClick={() => sendAction({ type: 'set_room_rules', basePoints: pts })}
                          className={`px-3 py-1 rounded-lg text-xs font-extrabold cursor-pointer transition ${
                            (gameState.rules?.basePoints ?? 100) === pts
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-white/10 text-white/75'
                          }`}
                        >
                          {pts}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Quick Rule Presets */}
                <div className="stage-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                      Preset Rapidi Partita
                    </div>
                    {gameState.rules &&
                      (() => {
                        const sim = describeScoringSimulation(gameState.rules);
                        return (
                          <span className="text-[10px] font-semibold text-white/65">
                            Esatta: +{sim.minCorrect}
                            {sim.maxCorrect > sim.minCorrect ? ` → +${sim.maxCorrect}` : ''} pt
                            {sim.wrongPenalty > 0 ? ` • Err: -${sim.wrongPenalty}` : ''}
                          </span>
                        );
                      })()}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_RULE_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          sendAction({
                            type: 'set_room_rules',
                            gameMode: preset.gameMode,
                            playbackRate: preset.playbackRate,
                            clipDuration: preset.clipDuration,
                            scoringModes: preset.scoringModes,
                            basePoints: preset.basePoints,
                          })
                        }
                        className="rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white cursor-pointer transition"
                      >
                        {preset.emoji} {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Global Speed & Clip Duration Selectors */}
                <div className="stage-card rounded-2xl p-4 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                    Velocità Audio & Durata Clip Globali
                  </div>

                  {/* Velocità Audio */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-white/75">Velocità Audio</span>
                      {(gameState.rules?.gameMode === 'roulette' || gameState.rules?.gameMode === 'custom') && (
                        <span className="text-[10px] font-bold text-fuchsia-200">
                          {gameState.rules.gameMode === 'roulette' ? '🎲 Per round' : '🎛️ Per brano'}
                        </span>
                      )}
                    </div>
                    <div
                      className={`grid grid-cols-4 gap-1.5 ${
                        gameState.rules?.gameMode === 'roulette' ? 'opacity-40 pointer-events-none' : ''
                      }`}
                    >
                      {GLOBAL_PLAYBACK_RATES.map((rate) => (
                        <button
                          key={rate}
                          type="button"
                          onClick={() => sendAction({ type: 'set_room_rules', playbackRate: rate })}
                          className={`py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                            (gameState.rules?.playbackRate ?? 1) === rate
                              ? 'bg-fuchsia-600 text-white shadow'
                              : 'bg-white/10 text-white/75'
                          }`}
                        >
                          {rate}x
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Durata Clip */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-bold text-white/75">Durata Clip</span>
                      {gameState.rules?.gameMode === 'progressive' && (
                        <span className="rounded bg-cyan-500/20 border border-cyan-400/45 px-1.5 py-0.5 text-[10px] font-extrabold text-cyan-200">
                          Gestita a step: 1s→15s
                        </span>
                      )}
                      {(gameState.rules?.gameMode === 'roulette' || gameState.rules?.gameMode === 'custom') && (
                        <span className="text-[10px] font-bold text-fuchsia-200">
                          {gameState.rules.gameMode === 'roulette' ? '🎲 Per round' : '🎛️ Per brano'}
                        </span>
                      )}
                    </div>
                    <div
                      className={`grid grid-cols-4 gap-1.5 ${
                        gameState.rules?.gameMode === 'progressive' || gameState.rules?.gameMode === 'roulette'
                          ? 'opacity-40 pointer-events-none'
                          : ''
                      }`}
                    >
                      {GLOBAL_CLIP_DURATIONS.map((dur) => {
                        const label = formatClipDurationLabel(dur);
                        const selected = (gameState.rules?.clipDuration ?? 15) === dur;
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => sendAction({ type: 'set_room_rules', clipDuration: dur })}
                            className={`py-1.5 rounded-lg text-xs font-black cursor-pointer transition ${
                              selected ? 'bg-cyan-400 text-slate-950 shadow' : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Game Mode */}
                <div className="stage-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-fuchsia-300">
                      Modalità di Gioco ({GAME_MODE_OPTIONS.length})
                    </div>
                    {secret.upcomingTracks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'apply_custom_mix' })}
                        className="rounded-lg bg-gradient-to-r from-violet-600 to-fuchsia-600 hover:brightness-110 px-2.5 py-1 text-[10px] font-extrabold text-white cursor-pointer"
                      >
                        🎲 Mix Casuale
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {GAME_MODE_OPTIONS.map((opt) => {
                      const active = (gameState.rules?.gameMode ?? 'classic') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => sendAction({ type: 'set_room_rules', gameMode: opt.id })}
                          className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'border-fuchsia-400 bg-fuchsia-500/25 text-white'
                              : 'border-white/10 bg-white/5 text-white/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-xs font-extrabold">
                            <span>
                              {opt.emoji} {opt.label}
                            </span>
                            {opt.badgeText && (
                              <span className="text-[10px] font-mono text-amber-300">{opt.badgeText}</span>
                            )}
                          </div>
                          <div className="text-[10px] text-white/60 mt-0.5 leading-snug">{opt.shortDesc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Combinable Scoring Systems */}
                <div className="stage-card rounded-2xl p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                      Sistemi di Punteggio Combinabili
                    </div>
                    <span className="text-[10px] font-bold text-cyan-200 bg-cyan-500/15 border border-cyan-400/35 rounded px-2 py-0.5">
                      {formatScoringComboLabel(
                        gameState.rules ?? { scoringMode: 'standard', scoringModes: ['standard'] }
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {SCORING_MODE_OPTIONS.map((opt) => {
                      const activeList = getActiveScoringModes(
                        gameState.rules ?? { scoringMode: 'standard', scoringModes: ['standard'] }
                      );
                      const active = activeList.includes(opt.id);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() =>
                            sendAction({
                              type: 'set_room_rules',
                              scoringModes: toggleScoringModeInList(activeList, opt.id),
                            })
                          }
                          className={`rounded-xl border p-2.5 text-left transition cursor-pointer ${
                            active
                              ? 'border-cyan-400 bg-cyan-500/25 text-white'
                              : 'border-white/10 bg-white/5 text-white/75'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 text-xs font-extrabold">
                            <span>
                              {opt.emoji} {opt.label}
                            </span>
                            {active && (
                              <span className="rounded-full bg-cyan-400 text-slate-950 px-1.5 text-[9px] font-black">
                                ✓
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-white/60 mt-0.5 leading-snug">{opt.shortDesc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Audio Routing & TV Reveal Controls */}
                <div className="stage-card rounded-2xl p-4 space-y-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    Audio Regia & Reveal TV
                  </div>

                  <div className="grid grid-cols-1 gap-2">
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'toggle_pass_audio_to_tv' })}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-between gap-2 cursor-pointer transition ${
                        secret.passAudioToTvOnReveal
                          ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                          : 'border-white/15 bg-white/5 text-white/80'
                      }`}
                    >
                      <span className="inline-flex items-center gap-2">
                        <Tv className="w-4 h-4 text-cyan-300" />
                        Passa l&apos;audio alla TV al Reveal
                      </span>
                      <span
                        className={`rounded px-2 py-0.5 text-[10px] font-black ${
                          secret.passAudioToTvOnReveal
                            ? 'bg-cyan-400 text-slate-950'
                            : 'bg-white/10 text-white/60'
                        }`}
                      >
                        {secret.passAudioToTvOnReveal ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'toggle_video_reveal' })}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          secret.showVideoOnReveal
                            ? 'border-cyan-400/45 bg-cyan-500/20 text-cyan-200'
                            : 'border-white/15 bg-white/8 text-white/65'
                        }`}
                      >
                        {secret.showVideoOnReveal ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                        Video su TV al Reveal
                      </button>

                      <button
                        type="button"
                        onClick={() => sendAction({ type: 'toggle_sfx_mute' })}
                        className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                          secret.sfxMuted
                            ? 'border-rose-400/50 bg-rose-500/20 text-rose-200'
                            : 'border-white/15 bg-white/8 text-white/85'
                        }`}
                      >
                        {secret.sfxMuted ? (
                          <VolumeX className="w-3.5 h-3.5" />
                        ) : (
                          <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                        )}
                        {secret.sfxMuted ? 'SFX TV Muti' : 'SFX TV Attivi'}
                      </button>
                    </div>
                  </div>
                </div>

                {/* Launch 7x30 Picking Any Finalist */}
                <div className="stage-card rounded-2xl p-4 space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                    <Flame className="w-4 h-4" /> Avvia Finale 7x30 (Scegli Finalista)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {gameState.players.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        disabled={gameState.totalTracks === 0}
                        onClick={() => {
                          ytRef.current?.pause();
                          sendAction({ type: 'setup_7x30', finalistId: p.id });
                          setTab('controls');
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 px-3 py-2 text-xs font-bold text-amber-100 cursor-pointer"
                      >
                        <PlayerAvatar avatar={p.avatar} name={p.name} inline className="w-5 h-5" />
                        <span>{p.name}</span>
                        <span className="text-[10px] text-amber-300">({p.score})</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={gameState.totalTracks === 0}
                      onClick={() => {
                        ytRef.current?.pause();
                        sendAction({ type: 'setup_7x30', finalistId: 'studio_guest' });
                        setTab('controls');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-dashed border-white/25 bg-white/5 hover:bg-white/12 disabled:opacity-40 px-3 py-2 text-xs font-semibold text-white/80 cursor-pointer"
                    >
                      Finalista in Studio
                    </button>
                  </div>
                </div>

                {/* Room Session Actions */}
                <div className="stage-card rounded-2xl p-4 space-y-2.5">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-white/65">
                    Azioni Stanza
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        ytRef.current?.stop();
                        sendAction({ type: 'back_to_lobby' });
                        setTab('controls');
                      }}
                      className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer"
                    >
                      Torna alla Lobby
                    </button>
                    <button
                      type="button"
                      onClick={() => sendAction({ type: 'unlock_buzzers' })}
                      className="py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold cursor-pointer"
                    >
                      Sblocca Buzzer
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm('Azzerare i punteggi di tutti i giocatori?')) {
                          sendAction({ type: 'reset_scores' });
                        }
                      }}
                      className="py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-xs font-bold text-rose-200 cursor-pointer"
                    >
                      Azzera Punteggi
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </aside>
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigazione Regia Mobile"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-white/15 bg-[#08051f]/95 backdrop-blur-lg px-2 pt-2 pb-safe shadow-[0_-10px_30px_rgba(0,0,0,0.6)]"
      >
        <div className="max-w-lg mx-auto grid grid-cols-4 gap-1.5">
          {[
            { id: 'controls', label: 'Live', icon: Mic, badge: null as number | null },
            { id: 'tracks', label: 'Brani', icon: ListMusic, badge: secret.upcomingTracks.length },
            { id: 'players', label: 'Punti', icon: Users, badge: gameState.players.length },
            { id: 'match', label: 'Partita', icon: Sliders, badge: null as number | null },
          ].map(({ id, label, icon: Icon, badge }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => {
                  const next = id as typeof tab;
                  setTab(next);
                  if (next !== 'controls') setDesktopSideTab(next);
                }}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-2xl py-2 px-1 text-[10px] font-extrabold transition cursor-pointer ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-lg shadow-amber-500/25'
                    : 'bg-white/5 text-white/70 active:bg-white/15'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate max-w-full">{label}</span>
                {badge !== null && (
                  <span
                    className={`absolute top-1 right-2 rounded-full px-1.5 text-[9px] font-black leading-tight ${
                      active ? 'bg-slate-950/20 text-slate-950' : 'bg-white/15 text-white/90'
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
