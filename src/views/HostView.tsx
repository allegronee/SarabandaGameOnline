import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  Flame,
  Home,
  ListMusic,
  Loader2,
  LogIn,
  Maximize2,
  Mic,
  Minimize2,
  Pause,
  Play,
  QrCode,
  RefreshCw,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sliders,
  Smartphone,
  Sparkles,
  Timer,
  Tv,
  Unlock,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
  XCircle,
} from 'lucide-react';
import {
  GLOBAL_CLIP_DURATIONS,
  GLOBAL_PLAYBACK_RATES,
  PROGRESSIVE_CLIP_STEPS,
  PROGRESSIVE_SCORE_FACTORS,
  type BuzzTimingEntry,
  type ControlMode,
  type DirectorSecretState,
  type GameModeId,
  type GamePhase,
  type GlobalClipDuration,
  type GlobalPlaybackRate,
  type Player,
  type PublicGameState,
  type QuizChoice,
  type RevealSyncState,
  type RoomRules,
  type RouletteRoll,
  type ScoringModeId,
  type Slot7x30,
  type Track,
} from '../types/game';
import {
  buildRandomCustomMix,
  computeCorrectPoints,
  computeWrongPenalty,
  describeScoringSimulation,
  formatClipDurationLabel,
  formatScoringComboLabel,
  GAME_MODE_OPTIONS,
  getActiveScoringModes,
  getGameModeMeta,
  normalizeGlobalClipDuration,
  normalizeGlobalPlaybackRate,
  normalizeScoringModes,
  QUICK_RULE_PRESETS,
  resolveTrackRoundModifiers,
  rollRouletteRound,
  SCORING_MODE_OPTIONS,
  toggleScoringModeInList,
} from '../utils/gameModes';
import { sfx } from '../audio/sfx';
import { HostPeerManager, type HostPeerStatus } from '../net/hostPeer';
import type { DirectorAction } from '../net/protocol';
import {
  buildQuizChoices,
  createTrackId,
  loadPlaylistFromStorage,
  savePlaylistToStorage,
} from '../utils/playlist';
import { buildJoinUrl, generatePin, generateRoomCode, PLAYER_AVATARS, PLAYER_COLORS } from '../utils/room';
import { clearHostSession, loadHostSession, saveHostSession } from '../utils/session';
import {
  subscribeAdminCloseCommand,
  telemetryCloseRoom,
  telemetryHeartbeatRoom,
  telemetryRecord7x30,
  telemetryRecordBuzz,
  telemetryRecordOutcome,
  telemetryRecordPlayerJoin,
  telemetryRegisterRoom,
} from '../utils/telemetry';
import { useFullscreen } from '../utils/useFullscreen';
import {
  computeLevelInfo,
  getActiveAccount,
  recordHostSessionActivity,
  subscribeAccountChanges,
  type UserProfile,
} from '../utils/accounts';
import { AuthModal } from '../components/AuthModal';
import { Equalizer } from '../components/Equalizer';
import { PlayerAvatar } from '../components/PlayerAvatar';
import { PlaylistEditor } from '../components/PlaylistEditor';
import { ProfileModal } from '../components/ProfileModal';
import { QRBadge } from '../components/QRBadge';
import { Scoreboard } from '../components/Scoreboard';
import { Stage7x30 } from '../components/Stage7x30';
import { WrongPopup, type WrongPopupInfo } from '../components/WrongPopup';
import { YouTubeOfficialPlayer } from '../components/YouTubeOfficialPlayer';

interface HostViewProps {
  resumeSavedSession?: boolean;
  onExitHome: () => void;
}

const AUTO_ANSWER_MS = 9000;
const POINTS_7X30_WIN = 500;
const POINTS_7X30_PER_SONG = 50;
const INACTIVITY_TIMEOUT_MS = 15 * 60 * 1000;
const INACTIVITY_WARNING_MS = 2 * 60 * 1000;

export function HostView({ resumeSavedSession = false, onExitHome }: HostViewProps) {
  const restoredSessionRef = useRef(resumeSavedSession ? loadHostSession() : null);
  const restored = restoredSessionRef.current;

  const [roomCode, setRoomCode] = useState(() => restored?.roomCode || generateRoomCode());
  const [directorPin, setDirectorPin] = useState(() => restored?.directorPin || generatePin());
  const [isResumingRoom, setIsResumingRoom] = useState(() => Boolean(restored));
  const [showRestoredBanner, setShowRestoredBanner] = useState(() => Boolean(restored));
  const [peerStatus, setPeerStatus] = useState<HostPeerStatus>('connecting');
  const [peerError, setPeerError] = useState<string | null>(null);
  const [directorCount, setDirectorCount] = useState(0);

  const [tracks, setTracks] = useState<Track[]>(() => (restored ? loadPlaylistFromStorage() : []));
  const [trackIndex, setTrackIndex] = useState(() => restored?.trackIndex ?? 0);
  const [players, setPlayers] = useState<Player[]>(() => restored?.players ?? []);
  const [playerStreaks, setPlayerStreaks] = useState<Record<string, number>>({});
  const [controlMode, setControlMode] = useState<ControlMode>(() => restored?.controlMode ?? 'host');
  const [gameMode, setGameMode] = useState<GameModeId>(() => restored?.gameMode ?? 'classic');
  const [scoringModes, setScoringModes] = useState<ScoringModeId[]>(() =>
    normalizeScoringModes(restored?.scoringModes, restored?.scoringMode)
  );
  const [basePoints, setBasePoints] = useState<number>(() => restored?.basePoints ?? 100);
  const [globalPlaybackRate, setGlobalPlaybackRate] = useState<GlobalPlaybackRate>(() =>
    normalizeGlobalPlaybackRate(restored?.playbackRate)
  );
  const [globalClipDuration, setGlobalClipDuration] = useState<GlobalClipDuration>(() =>
    restored?.clipDuration !== undefined ? normalizeGlobalClipDuration(restored.clipDuration) : 15
  );
  const [progressiveStepIndex, setProgressiveStepIndex] = useState<number>(0);
  const [rouletteRoll, setRouletteRoll] = useState<RouletteRoll | null>(() => rollRouletteRound());
  const [phase, setPhase] = useState<GamePhase>(() => restored?.phase ?? 'lobby');
  const [buzzedPlayerId, setBuzzedPlayerId] = useState<string | null>(null);
  const [buzzedReactionMs, setBuzzedReactionMs] = useState<number | null>(null);
  const [buzzTimings, setBuzzTimings] = useState<BuzzTimingEntry[]>([]);
  const [lockedPlayerIds, setLockedPlayerIds] = useState<string[]>(() => restored?.lockedPlayerIds ?? []);
  const [answerDeadlineMs, setAnswerDeadlineMs] = useState<number | null>(null);
  const [quizChoices, setQuizChoices] = useState<QuizChoice[] | null>(null);
  const [lastOutcome, setLastOutcome] = useState<PublicGameState['lastOutcome']>(null);
  const [wrongPopupInfo, setWrongPopupInfo] = useState<WrongPopupInfo | null>(null);

  // Playback telemetry reported by Regia (sole audio source during guessing!)
  const [directorPlaying, setDirectorPlaying] = useState(false);
  const [directorBuffering, setDirectorBuffering] = useState(false);
  const [directorCurrentTime, setDirectorCurrentTime] = useState(0);
  const directorCurrentTimeRef = useRef(0);
  directorCurrentTimeRef.current = directorCurrentTime;
  const [directorCommandSeq, setDirectorCommandSeq] = useState(0);
  const [clipEndedNotice, setClipEndedNotice] = useState(false);

  // Reveal video sync state — populated ONLY during phase === 'revealed'
  const [revealSync, setRevealSync] = useState<RevealSyncState | null>(null);
  const revealSeqRef = useRef(0);

  const rules: RoomRules = useMemo(() => {
    const normalized = normalizeScoringModes(scoringModes);
    return {
      gameMode,
      scoringMode: normalized[0] ?? 'standard',
      scoringModes: normalized,
      basePoints,
      playbackRate: globalPlaybackRate,
      clipDuration: globalClipDuration,
    };
  }, [gameMode, scoringModes, basePoints, globalPlaybackRate, globalClipDuration]);

  // Stage preferences
  const [showVideoOnReveal, setShowVideoOnReveal] = useState(() => restored?.showVideoOnReveal ?? true);
  const [passAudioToTvOnReveal, setPassAudioToTvOnReveal] = useState(() => Boolean(restored?.passAudioToTvOnReveal));
  const [sfxMuted, setSfxMuted] = useState(false);

  // Modals / Drawers
  const [qrModal, setQrModal] = useState<'none' | 'players' | 'director'>('none');
  const [showPlaylistDrawer, setShowPlaylistDrawer] = useState(false);
  const [show7x30Modal, setShow7x30Modal] = useState(false);
  const [account, setAccount] = useState<UserProfile | null>(() => getActiveAccount());
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const { isFullscreen, toggleFullscreen, exitFullscreen } = useFullscreen();
  const [showSidebarInFullscreen, setShowSidebarInFullscreen] = useState(true);
  const [roomAutoClosed, setRoomAutoClosed] = useState(false);
  const [roomClosedByAdmin, setRoomClosedByAdmin] = useState(false);
  const [idleWarningSec, setIdleWarningSec] = useState<number | null>(null);
  const lastActivityAtRef = useRef<number>(Date.now());
  const telemetrySessionIdRef = useRef<string>(
    `rm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
  );

  const touchActivity = useCallback(() => {
    lastActivityAtRef.current = Date.now();
    setIdleWarningSec((prev) => (prev !== null ? null : prev));
  }, []);

  useEffect(() => {
    return subscribeAccountChanges(() => setAccount(getActiveAccount()));
  }, []);

  // 7x30 State
  const [finalistId, setFinalistId] = useState<string | null>(() => restored?.finalistId ?? null);
  const [finalistName, setFinalistName] = useState<string>(() => restored?.finalistName ?? 'Finalista');
  const [slots7x30, setSlots7x30] = useState<Slot7x30[]>(() => restored?.slots7x30 ?? []);
  const [currentSlot7x30, setCurrentSlot7x30] = useState(() => restored?.currentSlot7x30 ?? 0);
  const [time7x30Ms, setTime7x30Ms] = useState(() => restored?.time7x30Ms ?? 30000);

  const [autoAdvanceSec, setAutoAdvanceSec] = useState<number | null>(null);
  const [autoAdvancePaused, setAutoAdvancePaused] = useState(false);
  const [lobbyStep, setLobbyStep] = useState<'rules' | 'playlist' | 'waiting'>(() =>
    restored && (restored.players?.length ?? 0) > 0 ? 'waiting' : 'rules'
  );
  const [copiedJoinLink, setCopiedJoinLink] = useState(false);

  const peerRef = useRef<HostPeerManager | null>(null);
  const lastTickSecRef = useRef<number>(30);
  const autoTimeoutRef = useRef<number | null>(null);
  const playStartPerfRef = useRef<number | null>(null);
  const phaseOpenedPerfRef = useRef<number | null>(null);
  const firstBuzzPerfRef = useRef<number | null>(null);
  const wasDirectorPlayingRef = useRef<boolean>(false);

  // Persist lightweight metadata playlist automatically
  useEffect(() => {
    savePlaylistToStorage(tracks);
  }, [tracks]);

  // Persist active Host room & scores
  useEffect(() => {
    if (roomAutoClosed) return;
    saveHostSession({
      roomCode,
      directorPin,
      players,
      trackIndex,
      controlMode,
      gameMode,
      scoringMode: scoringModes[0] ?? 'standard',
      scoringModes,
      basePoints,
      playbackRate: globalPlaybackRate,
      clipDuration: globalClipDuration,
      phase,
      lockedPlayerIds,
      finalistId,
      finalistName,
      slots7x30,
      currentSlot7x30,
      time7x30Ms,
      showVideoOnReveal,
      passAudioToTvOnReveal,
    });
  }, [
    roomAutoClosed,
    roomCode,
    directorPin,
    players,
    trackIndex,
    controlMode,
    gameMode,
    scoringModes,
    basePoints,
    globalPlaybackRate,
    globalClipDuration,
    phase,
    lockedPlayerIds,
    finalistId,
    finalistName,
    slots7x30,
    currentSlot7x30,
    time7x30Ms,
    showVideoOnReveal,
    passAudioToTvOnReveal,
  ]);

  // Warn before accidental tab close while a match is underway
  useEffect(() => {
    const hasActiveMatch = !roomAutoClosed && (players.length > 0 || phase !== 'lobby');
    if (!hasActiveMatch) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [roomAutoClosed, players.length, phase]);

  // Clamp trackIndex when tracks list shrinks
  useEffect(() => {
    if (tracks.length > 0 && trackIndex >= tracks.length) {
      setTrackIndex(tracks.length - 1);
    }
  }, [tracks.length, trackIndex]);

  // Latch exact reaction timer when Regia starts playing
  useEffect(() => {
    if (directorPlaying && !wasDirectorPlayingRef.current && phase === 'playing') {
      playStartPerfRef.current = performance.now();
    }
    wasDirectorPlayingRef.current = directorPlaying;
  }, [directorPlaying, phase]);

  // Clear revealSync whenever phase leaves 'revealed'
  useEffect(() => {
    if (phase !== 'revealed') {
      setRevealSync(null);
    }
  }, [phase]);

  const currentTrack: Track | null = tracks[trackIndex] ?? null;

  // Compute public & secret states
  const publicState: PublicGameState = useMemo(() => {
    const is7x30 = phase.startsWith('7x30_');
    const activeRound = resolveTrackRoundModifiers(currentTrack, rules, {
      progressiveStepIndex,
      rouletteRoll,
    });

    return {
      roomCode,
      controlMode,
      rules,
      activeRound,
      roundType: is7x30 ? '7x30' : 'classic',
      phase,
      players,
      playerStreaks,
      trackIndex,
      totalTracks: tracks.length,
      isAudioPlaying: directorPlaying,
      isAudioBuffering: directorBuffering,
      directorConnected: directorCount > 0,
      roundElapsedSec: directorCurrentTime,
      buzzedPlayerId,
      buzzedReactionMs,
      lockedPlayerIds,
      answerDeadlineMs,
      blitzDeadlineMs: null,
      lastOutcome,
      revealedTrack:
        (phase === 'revealed' || phase === 'all_wrong') && currentTrack
          ? {
              title: currentTrack.title,
              artist: currentTrack.artist,
              youtubeId: currentTrack.youtubeId,
            }
          : null,
      revealSync: phase === 'revealed' ? revealSync : null,
      quizChoices,
      state7x30: is7x30
        ? {
            finalistId,
            finalistName,
            timeRemainingMs: time7x30Ms,
            isBuffering: directorBuffering,
            currentSlotIndex: currentSlot7x30,
            guessedCount: slots7x30.filter((s) => s.status === 'guessed').length,
            slots: slots7x30.map((s) => ({
              status: s.status,
              revealedTitle:
                s.status === 'guessed' || phase === '7x30_won' || phase === '7x30_lost' ? s.title : undefined,
              revealedArtist:
                s.status === 'guessed' || phase === '7x30_won' || phase === '7x30_lost' ? s.artist : undefined,
            })),
          }
        : null,
    };
  }, [
    roomCode,
    controlMode,
    rules,
    phase,
    players,
    playerStreaks,
    trackIndex,
    tracks.length,
    directorPlaying,
    directorBuffering,
    directorCount,
    directorCurrentTime,
    buzzedPlayerId,
    buzzedReactionMs,
    lockedPlayerIds,
    answerDeadlineMs,
    progressiveStepIndex,
    rouletteRoll,
    lastOutcome,
    currentTrack,
    revealSync,
    quizChoices,
    finalistId,
    finalistName,
    time7x30Ms,
    currentSlot7x30,
    slots7x30,
  ]);

  const directorSecret: DirectorSecretState = useMemo(() => {
    const is7x30 = phase.startsWith('7x30_');
    return {
      currentTrack: currentTrack
        ? {
            id: currentTrack.id,
            title: currentTrack.title,
            artist: currentTrack.artist,
            startTime: currentTrack.startTime,
            youtubeId: currentTrack.youtubeId,
            durationSeconds: currentTrack.durationSeconds,
            videoDurationSec: currentTrack.videoDurationSec,
            playbackRate: currentTrack.playbackRate,
            pointsMultiplier: currentTrack.pointsMultiplier,
            embedStatus: currentTrack.embedStatus,
            embedError: currentTrack.embedError,
          }
        : null,
      upcomingTracks: tracks.map((t, index) => ({
        index,
        id: t.id,
        title: t.title,
        artist: t.artist,
        startTime: t.startTime,
        youtubeId: t.youtubeId,
        durationSeconds: t.durationSeconds,
        videoDurationSec: t.videoDurationSec,
        playbackRate: t.playbackRate,
        pointsMultiplier: t.pointsMultiplier,
        embedStatus: t.embedStatus,
        embedError: t.embedError,
      })),
      slots7x30Secret: is7x30 ? slots7x30 : null,
      isAudioPlaying: directorPlaying,
      isAudioBuffering: directorBuffering,
      showVideoOnReveal,
      passAudioToTvOnReveal,
      sfxMuted,
      directorCommandSeq,
      buzzedReactionMs,
      buzzTimings,
    };
  }, [
    currentTrack,
    tracks,
    phase,
    slots7x30,
    directorPlaying,
    directorBuffering,
    showVideoOnReveal,
    passAudioToTvOnReveal,
    sfxMuted,
    directorCommandSeq,
    buzzedReactionMs,
    buzzTimings,
  ]);

  // Keep latest values in refs so PeerJS callbacks & timers never see stale state
  const liveRef = useRef({
    tracks,
    trackIndex,
    players,
    playerStreaks,
    controlMode,
    rules,
    phase,
    buzzedPlayerId,
    buzzedReactionMs,
    buzzTimings,
    lockedPlayerIds,
    slots7x30,
    currentSlot7x30,
    finalistId,
    finalistName,
    time7x30Ms,
    directorPlaying,
    directorBuffering,
    passAudioToTvOnReveal,
    progressiveStepIndex,
    rouletteRoll,
    publicState,
    directorSecret,
  });
  liveRef.current = {
    tracks,
    trackIndex,
    players,
    playerStreaks,
    controlMode,
    rules,
    phase,
    buzzedPlayerId,
    buzzedReactionMs,
    buzzTimings,
    lockedPlayerIds,
    slots7x30,
    currentSlot7x30,
    finalistId,
    finalistName,
    time7x30Ms,
    directorPlaying,
    directorBuffering,
    passAudioToTvOnReveal,
    progressiveStepIndex,
    rouletteRoll,
    publicState,
    directorSecret,
  };

  // Broadcast state whenever it changes
  useEffect(() => {
    peerRef.current?.broadcastState(publicState, directorSecret);
  }, [publicState, directorSecret]);

  // Clear auto-answer timer helper
  const clearAutoTimer = useCallback(() => {
    if (autoTimeoutRef.current !== null) {
      window.clearTimeout(autoTimeoutRef.current);
      autoTimeoutRef.current = null;
    }
    setAnswerDeadlineMs(null);
  }, []);

  const handleForceCloseByAdmin = useCallback(
    (reason: string) => {
      if (roomAutoClosed) return;
      clearAutoTimer();
      clearHostSession();
      void exitFullscreen();
      telemetryCloseRoom(telemetrySessionIdRef.current, 'admin');
      peerRef.current?.closeRoom(reason || "La stanza è stata chiusa dall'amministratore.");
      peerRef.current = null;
      setIdleWarningSec(null);
      setRoomClosedByAdmin(true);
      setRoomAutoClosed(true);
    },
    [roomAutoClosed, clearAutoTimer, exitFullscreen]
  );

  useEffect(() => {
    if (roomAutoClosed) return;
    return subscribeAdminCloseCommand(telemetrySessionIdRef.current, roomCode, handleForceCloseByAdmin);
  }, [roomAutoClosed, roomCode, handleForceCloseByAdmin]);

  // Auto-close room after extended inactivity
  useEffect(() => {
    if (roomAutoClosed) return;
    const onUserActivity = () => touchActivity();
    window.addEventListener('pointerdown', onUserActivity, { passive: true });
    window.addEventListener('keydown', onUserActivity);

    const interval = window.setInterval(() => {
      if (liveRef.current.directorPlaying) {
        lastActivityAtRef.current = Date.now();
        setIdleWarningSec((prev) => (prev !== null ? null : prev));
        return;
      }

      const elapsed = Date.now() - lastActivityAtRef.current;
      const remaining = INACTIVITY_TIMEOUT_MS - elapsed;

      if (remaining <= 0) {
        window.clearInterval(interval);
        clearAutoTimer();
        clearHostSession();
        void exitFullscreen();
        telemetryCloseRoom(telemetrySessionIdRef.current, 'inactivity');
        peerRef.current?.closeRoom('La stanza è stata chiusa automaticamente per inattività.');
        peerRef.current = null;
        setIdleWarningSec(null);
        setRoomAutoClosed(true);
        return;
      }

      if (remaining <= INACTIVITY_WARNING_MS) {
        setIdleWarningSec(Math.ceil(remaining / 1000));
      } else {
        setIdleWarningSec((prev) => (prev !== null ? null : prev));
      }
    }, 1000);

    return () => {
      window.removeEventListener('pointerdown', onUserActivity);
      window.removeEventListener('keydown', onUserActivity);
      window.clearInterval(interval);
    };
  }, [roomAutoClosed, touchActivity, clearAutoTimer, exitFullscreen]);

  useEffect(() => {
    touchActivity();
  }, [phase, trackIndex, touchActivity]);

  // Admin Telemetry registration & heartbeat
  useEffect(() => {
    if (roomAutoClosed) return;
    const sessionId = telemetrySessionIdRef.current;
    telemetryRegisterRoom({
      sessionId,
      roomCode,
      controlMode: liveRef.current.controlMode,
      tracksCount: liveRef.current.tracks.length,
      hostUsername: account?.username,
    });

    const sendHeartbeat = () => {
      const cur = liveRef.current;
      telemetryHeartbeatRoom({
        sessionId,
        roomCode,
        phase: cur.phase,
        controlMode: cur.controlMode,
        connectedPlayers: cur.players.filter((p) => p.connected).length,
        totalPlayers: cur.players.length,
        tracksCount: cur.tracks.length,
      });
    };

    sendHeartbeat();
    const hb = window.setInterval(sendHeartbeat, 10000);
    return () => window.clearInterval(hb);
  }, [roomCode, roomAutoClosed, account?.username]);

  useEffect(() => {
    if (roomAutoClosed) return;
    telemetryHeartbeatRoom({
      sessionId: telemetrySessionIdRef.current,
      roomCode,
      phase,
      controlMode,
      connectedPlayers: players.filter((p) => p.connected).length,
      totalPlayers: players.length,
      tracksCount: tracks.length,
    });
  }, [roomAutoClosed, roomCode, phase, controlMode, players, tracks.length]);

  useEffect(() => {
    const sid = telemetrySessionIdRef.current;
    return () => {
      telemetryCloseRoom(sid, 'manual');
    };
  }, []);

  // === GAME ACTIONS (TV = State & UI Authority; Regia = Audio Source!) ===

  const buildRevealSyncPayload = useCallback(
    (tr: Track | null, overrideTime?: number, overrideSentAt?: number, overrideAudioOnTv?: boolean): RevealSyncState | null => {
      if (!tr || !tr.youtubeId) return null;
      const syncTime =
        typeof overrideTime === 'number' && Number.isFinite(overrideTime)
          ? Math.max(0, overrideTime)
          : Math.max(tr.startTime || 0, directorCurrentTimeRef.current || 0);
      return {
        videoId: tr.youtubeId,
        currentTime: syncTime,
        sentAt: overrideSentAt ?? Date.now(),
        audioOnTv: overrideAudioOnTv ?? liveRef.current.passAudioToTvOnReveal,
        isPlaying: true,
        seq: ++revealSeqRef.current,
      };
    },
    []
  );

  const loadClassicTrack = useCallback(
    (index: number, openPlayingImmediately: boolean) => {
      clearAutoTimer();
      const list = liveRef.current.tracks;
      if (list.length === 0) return;
      const safeIdx = ((index % list.length) + list.length) % list.length;
      const tr = list[safeIdx];

      setTrackIndex(safeIdx);
      setBuzzedPlayerId(null);
      setBuzzedReactionMs(null);
      setBuzzTimings([]);
      setLockedPlayerIds([]);
      setQuizChoices(liveRef.current.controlMode === 'auto' ? buildQuizChoices(tr, list) : null);
      setAutoAdvancePaused(false);
      setAutoAdvanceSec(null);
      setLastOutcome(null);
      setWrongPopupInfo(null);
      setClipEndedNotice(false);
      setRevealSync(null);
      setDirectorPlaying(false);
      setDirectorCurrentTime(tr.startTime || 0);
      setProgressiveStepIndex(0);
      setRouletteRoll(rollRouletteRound());
      playStartPerfRef.current = null;
      firstBuzzPerfRef.current = null;
      phaseOpenedPerfRef.current = openPlayingImmediately ? performance.now() : null;
      setPhase(openPlayingImmediately ? 'playing' : 'ready');
    },
    [clearAutoTimer]
  );

  const handleStartGame = useCallback(() => {
    sfx.unlock();
    const { tracks: list, trackIndex: idx } = liveRef.current;
    if (list.length === 0) return;
    // Start in 'ready' so Regia clicks explicit "Avvia Round / Play" (mobile autoplay compliant!)
    loadClassicTrack(idx, false);
  }, [loadClassicTrack]);

  const handlePlay = useCallback(
    (currentTimeFromDirector?: number) => {
      sfx.unlock();
      const { phase: p, tracks: list, trackIndex: idx } = liveRef.current;
      if (list.length === 0) return;
      if (typeof currentTimeFromDirector === 'number' && Number.isFinite(currentTimeFromDirector)) {
        setDirectorCurrentTime(currentTimeFromDirector);
      }
      if (p === 'lobby') {
        loadClassicTrack(idx, true);
        setDirectorPlaying(true);
        return;
      }
      if (p === 'ready' || p === 'revealed') {
        const tr = list[idx];
        if (!tr) return;
        setBuzzedPlayerId(null);
        setBuzzedReactionMs(null);
        setBuzzTimings([]);
        setQuizChoices(liveRef.current.controlMode === 'auto' ? buildQuizChoices(tr, list) : null);
        setAutoAdvancePaused(false);
        setAutoAdvanceSec(null);
        setLastOutcome(null);
        setWrongPopupInfo(null);
        setClipEndedNotice(false);
        setRevealSync(null);
        playStartPerfRef.current = performance.now();
        firstBuzzPerfRef.current = null;
        phaseOpenedPerfRef.current = performance.now();
        setPhase('playing');
        setDirectorPlaying(true);
        return;
      }
      if (p === 'wrong_pause') {
        setWrongPopupInfo(null);
        setLastOutcome(null);
        setClipEndedNotice(false);
        playStartPerfRef.current = performance.now();
        firstBuzzPerfRef.current = null;
        phaseOpenedPerfRef.current = performance.now();
        setPhase('playing');
        setDirectorPlaying(true);
        return;
      }
      if (p === 'playing') {
        setClipEndedNotice(false);
        phaseOpenedPerfRef.current = performance.now();
        setDirectorPlaying(true);
      }
    },
    [loadClassicTrack]
  );

  const handlePause = useCallback((currentTimeFromDirector?: number) => {
    setDirectorPlaying(false);
    if (typeof currentTimeFromDirector === 'number' && Number.isFinite(currentTimeFromDirector)) {
      setDirectorCurrentTime(currentTimeFromDirector);
    }
  }, []);

  const handleRestartTrack = useCallback(() => {
    sfx.unlock();
    const { tracks: list, trackIndex: idx } = liveRef.current;
    const tr = list[idx];
    if (!tr) return;
    clearAutoTimer();
    setBuzzedPlayerId(null);
    setBuzzedReactionMs(null);
    setBuzzTimings([]);
    setQuizChoices(liveRef.current.controlMode === 'auto' ? buildQuizChoices(tr, list) : null);
    setAutoAdvancePaused(false);
    setAutoAdvanceSec(null);
    setLastOutcome(null);
    setWrongPopupInfo(null);
    setClipEndedNotice(false);
    setRevealSync(null);
    setDirectorCurrentTime(tr.startTime || 0);
    setProgressiveStepIndex(0);
    playStartPerfRef.current = performance.now();
    firstBuzzPerfRef.current = null;
    phaseOpenedPerfRef.current = performance.now();
    setPhase('playing');
    setDirectorCommandSeq((s) => s + 1);
  }, [clearAutoTimer]);

  const handleAdvanceProgressiveStep = useCallback((notifyDirector = false) => {
    setClipEndedNotice(false);
    setProgressiveStepIndex((prev) => Math.min(PROGRESSIVE_CLIP_STEPS.length - 1, prev + 1));
    if (liveRef.current.phase === 'ready' || liveRef.current.phase === 'wrong_pause') {
      setWrongPopupInfo(null);
      setLastOutcome(null);
      setPhase('playing');
    }
    if (notifyDirector) {
      setDirectorCommandSeq((s) => s + 1);
    }
  }, []);

  const handleReveal = useCallback(
    (opts?: { forceVideo?: boolean; currentTime?: number; sentAt?: number; audioOnTv?: boolean }) => {
      clearAutoTimer();
      if (opts?.forceVideo) {
        setShowVideoOnReveal(true);
      }
      const { tracks: list, trackIndex: idx } = liveRef.current;
      const tr = list[idx] ?? null;
      setBuzzedPlayerId(null);
      setQuizChoices(null);
      setWrongPopupInfo(null);
      setClipEndedNotice(false);
      setRevealSync(buildRevealSyncPayload(tr, opts?.currentTime, opts?.sentAt, opts?.audioOnTv));
      setPhase('revealed');
      setLastOutcome((prev) => prev ?? { type: 'reveal', message: 'Soluzione rivelata!' });
    },
    [clearAutoTimer, buildRevealSyncPayload]
  );

  const handleJudgeCorrect = useCallback(
    (overridePlayerId?: string, overrideReactionMs?: number | null, revealTiming?: { currentTime?: number; sentAt?: number }) => {
      clearAutoTimer();
      const {
        buzzedPlayerId: pid,
        players: plist,
        buzzedReactionMs: reactMs,
        rules: activeRules,
        playerStreaks: streaks,
        lockedPlayerIds: currentLocked,
        tracks: list,
        trackIndex: idx,
      } = liveRef.current;
      const effectivePid = overridePlayerId ?? pid;
      const effectiveReactMs = overrideReactionMs !== undefined ? overrideReactionMs : reactMs;
      const winner = plist.find((p) => p.id === effectivePid);
      const tr = list[idx] ?? null;
      const { pointsMultiplier, progressiveScoreFactor } = resolveTrackRoundModifiers(tr, activeRules, {
        progressiveStepIndex: liveRef.current.progressiveStepIndex,
        rouletteRoll: liveRef.current.rouletteRoll,
      });
      sfx.playCorrect();
      confetti({ particleCount: pointsMultiplier > 1 ? 110 : 70, spread: 70, origin: { y: 0.65 } });

      if (winner) {
        const prevStreak = streaks[winner.id] ?? 0;
        const leaderScoreBefore = Math.max(0, ...plist.map((p) => p.score));
        const { total: earnedPts, breakdown } = computeCorrectPoints({
          rules: activeRules,
          reactionMs: effectiveReactMs,
          streakBefore: prevStreak,
          playerScoreBefore: winner.score,
          leaderScoreBefore,
          wrongAttemptsThisRound: currentLocked.length,
          pointsMultiplier,
          progressiveScoreFactor,
        });

        setPlayers((prev) =>
          prev.map((p) => (p.id === winner.id ? { ...p, score: p.score + earnedPts } : p))
        );
        setPlayerStreaks((prev) => ({ ...prev, [winner.id]: prevStreak + 1 }));

        const timeSuffix = effectiveReactMs !== null ? ` • ${effectiveReactMs.toLocaleString('it-IT')} ms` : '';
        setLastOutcome({
          eventId: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          type: 'correct',
          playerId: winner.id,
          playerName: winner.name,
          pointsDelta: earnedPts,
          reactionMs: effectiveReactMs ?? undefined,
          message: `${winner.name} INDOVINA! ${breakdown}${timeSuffix}`,
        });
        const topScore = Math.max(winner.score + earnedPts, ...plist.map((p) => p.score));
        recordHostSessionActivity({ roomCode: liveRef.current.publicState.roomCode, totalPlayers: plist.length, topScore });
        telemetryRecordOutcome(telemetrySessionIdRef.current, liveRef.current.publicState.roomCode, true, winner.name);
      } else {
        telemetryRecordOutcome(telemetrySessionIdRef.current, liveRef.current.publicState.roomCode, true);
        setLastOutcome({
          eventId: `ev_${Date.now().toString(36)}`,
          type: 'correct',
          message: 'Risposta esatta!',
        });
      }
      setBuzzedPlayerId(null);
      setQuizChoices(null);
      setAutoAdvancePaused(false);
      setClipEndedNotice(false);
      setRevealSync(buildRevealSyncPayload(tr, revealTiming?.currentTime, revealTiming?.sentAt));
      setPhase('revealed');
    },
    [clearAutoTimer, buildRevealSyncPayload]
  );

  const handleResumeAfterWrong = useCallback(() => {
    sfx.unlock();
    clearAutoTimer();
    const { tracks: list, trackIndex: idx, controlMode: mode } = liveRef.current;
    const tr = list[idx];
    setWrongPopupInfo(null);
    setBuzzedPlayerId(null);
    setBuzzedReactionMs(null);
    setBuzzTimings([]);
    setQuizChoices(mode === 'auto' && tr ? buildQuizChoices(tr, list) : null);
    setLastOutcome(null);
    setClipEndedNotice(false);
    playStartPerfRef.current = performance.now();
    firstBuzzPerfRef.current = null;
    phaseOpenedPerfRef.current = performance.now();
    setPhase('playing');
  }, [clearAutoTimer]);

  const handleJudgeWrong = useCallback(
    (isTimeout = false, overridePlayerId?: string) => {
      clearAutoTimer();
      setDirectorPlaying(false);
      const { buzzedPlayerId: pid, players: plist, lockedPlayerIds: currentLocked, rules: activeRules } = liveRef.current;
      const effectivePid = overridePlayerId ?? pid;
      const culprit = plist.find((p) => p.id === effectivePid);
      const penalty = computeWrongPenalty(activeRules);
      sfx.playWrong();

      const nextLocked = culprit
        ? currentLocked.includes(culprit.id)
          ? currentLocked
          : [...currentLocked, culprit.id]
        : currentLocked;

      const connectedPlayers = plist.filter((p) => p.connected);
      const activePool = connectedPlayers.length > 0 ? connectedPlayers : plist;
      const remainingPlayersCount = activePool.filter((p) => !nextLocked.includes(p.id)).length;
      const allFailed =
        activeRules.gameMode === 'one_shot' ||
        (activePool.length > 0 ? remainingPlayersCount === 0 : overridePlayerId === '__studio__');

      if (culprit) {
        setLockedPlayerIds(nextLocked);
        setPlayerStreaks((prev) => ({ ...prev, [culprit.id]: 0 }));
        if (penalty > 0) {
          setPlayers((prev) =>
            prev.map((p) => (p.id === culprit.id ? { ...p, score: Math.max(0, p.score - penalty) } : p))
          );
        }
        const penaltyTag = penalty > 0 ? ` (-${penalty} pt)` : '';
        setLastOutcome({
          eventId: `ev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          type: isTimeout ? 'timeout' : 'wrong',
          playerId: culprit.id,
          playerName: culprit.name,
          pointsDelta: penalty > 0 ? -penalty : 0,
          message: allFailed
            ? 'NESSUNO HA INDOVINATO!'
            : isTimeout
            ? `${culprit.name}: tempo scaduto!${penaltyTag}`
            : `${culprit.name} ha sbagliato!${penaltyTag}`,
        });
        telemetryRecordOutcome(telemetrySessionIdRef.current, liveRef.current.publicState.roomCode, false, culprit.name);
      } else if (allFailed) {
        setLastOutcome({
          eventId: `ev_${Date.now().toString(36)}`,
          type: 'wrong',
          message: 'NESSUNO HA INDOVINATO!',
        });
      }

      if (allFailed) {
        window.setTimeout(() => sfx.playTimeUp(), 260);
      }

      setWrongPopupInfo({
        playerName: culprit?.name,
        playerAvatar: culprit?.avatar,
        playerColor: culprit?.color,
        isTimeout,
        remainingPlayersCount,
      });

      setBuzzedPlayerId(null);
      setBuzzedReactionMs(null);
      setBuzzTimings([]);
      setQuizChoices(null);
      playStartPerfRef.current = null;
      firstBuzzPerfRef.current = null;
      setPhase(allFailed ? 'all_wrong' : 'wrong_pause');
    },
    [clearAutoTimer]
  );

  const handleUnlockBuzzers = useCallback(() => {
    clearAutoTimer();
    setLockedPlayerIds([]);
    setBuzzedPlayerId(null);
    setBuzzedReactionMs(null);
    setBuzzTimings([]);
    setQuizChoices(null);
    setLastOutcome(null);
    setWrongPopupInfo(null);
    firstBuzzPerfRef.current = null;
    if (
      liveRef.current.phase === 'buzzed' ||
      liveRef.current.phase === 'wrong_pause' ||
      liveRef.current.phase === 'all_wrong'
    ) {
      playStartPerfRef.current = performance.now();
      phaseOpenedPerfRef.current = performance.now();
      setPhase('playing');
    }
  }, [clearAutoTimer]);

  const handleBuzz = useCallback(
    (playerId: string): { accepted: boolean; winnerName?: string } => {
      const now = performance.now();
      const {
        phase: p,
        buzzedPlayerId: currentBuzzed,
        buzzedReactionMs: firstReactionMs,
        lockedPlayerIds: locked,
        players: plist,
        controlMode: mode,
        tracks: list,
        trackIndex: idx,
      } = liveRef.current;

      const player = plist.find((pl) => pl.id === playerId);
      const winner = plist.find((pl) => pl.id === currentBuzzed);

      // Photo-finish: record late buzzes arriving within 4s
      if (p === 'buzzed' && currentBuzzed && player && playerId !== currentBuzzed && !locked.includes(playerId)) {
        const firstPerf = firstBuzzPerfRef.current;
        if (firstPerf !== null && now - firstPerf <= 4000) {
          const deltaMs = Math.max(1, Math.round(now - firstPerf));
          const reactionMs = (firstReactionMs ?? 0) + deltaMs;
          setBuzzTimings((prev) => {
            if (prev.some((e) => e.playerId === playerId)) return prev;
            return [
              ...prev,
              {
                playerId: player.id,
                playerName: player.name,
                playerAvatar: player.avatar,
                playerColor: player.color,
                reactionMs,
                deltaFromFirstMs: deltaMs,
                pingMs: player.pingMs,
                accepted: false,
              },
            ];
          });
        }
        return { accepted: false, winnerName: winner?.name };
      }

      if (p !== 'playing' || currentBuzzed || locked.includes(playerId) || !player) {
        return { accepted: false, winnerName: winner?.name };
      }

      const baseRef = playStartPerfRef.current ?? phaseOpenedPerfRef.current ?? now;
      const reactionMs = Math.max(0, Math.round(now - baseRef));
      firstBuzzPerfRef.current = now;

      // Transition immediately to BUZZED (Regia auto-pauses its YouTube player upon seeing phase === 'buzzed'!)
      setDirectorPlaying(false);
      sfx.playBuzzer();
      setBuzzedPlayerId(playerId);
      setBuzzedReactionMs(reactionMs);
      setBuzzTimings([
        {
          playerId: player.id,
          playerName: player.name,
          playerAvatar: player.avatar,
          playerColor: player.color,
          reactionMs,
          deltaFromFirstMs: 0,
          pingMs: player.pingMs,
          accepted: true,
        },
      ]);
      setPhase('buzzed');
      setLastOutcome(null);
      telemetryRecordBuzz(telemetrySessionIdRef.current, liveRef.current.publicState.roomCode, player.name, reactionMs);

      if (mode === 'auto') {
        const tr = list[idx];
        if (tr) {
          const choices = buildQuizChoices(tr, list);
          setQuizChoices(choices);
          const deadline = Date.now() + AUTO_ANSWER_MS;
          setAnswerDeadlineMs(deadline);
          autoTimeoutRef.current = window.setTimeout(() => {
            if (liveRef.current.phase === 'buzzed' && liveRef.current.buzzedPlayerId === playerId) {
              handleJudgeWrong(true);
            }
          }, AUTO_ANSWER_MS);
        }
      }

      return { accepted: true, winnerName: player.name };
    },
    [handleJudgeWrong]
  );

  // === 7x30 ACTIONS ===

  const selectSlot7x30 = useCallback((slotIdx: number, slotsArr: Slot7x30[]) => {
    const slot = slotsArr[slotIdx];
    if (!slot) return;
    const tr = liveRef.current.tracks.find((t) => t.id === slot.trackId);
    setCurrentSlot7x30(slotIdx);
    setDirectorCurrentTime(slot.startTime || 0);
    if (liveRef.current.controlMode === 'auto' && tr) {
      setQuizChoices(buildQuizChoices(tr, liveRef.current.tracks));
    } else {
      setQuizChoices(null);
    }
  }, []);

  const handleSetup7x30 = useCallback(
    (chosenFinalistId: string) => {
      clearAutoTimer();
      setDirectorPlaying(false);
      const { tracks: list, players: plist, trackIndex: curIdx } = liveRef.current;
      if (list.length === 0) return;

      const chosenPlayer = plist.find((p) => p.id === chosenFinalistId);
      setFinalistId(chosenPlayer ? chosenPlayer.id : null);
      setFinalistName(chosenPlayer ? chosenPlayer.name : 'Finalista in Studio');

      const ordered: Track[] = [];
      for (let i = 0; i < Math.min(7, list.length); i++) {
        ordered.push(list[(curIdx + i) % list.length]);
      }
      while (ordered.length < 7 && list.length > 0) {
        ordered.push(list[ordered.length % list.length]);
      }

      const slots: Slot7x30[] = ordered.map((t) => ({
        trackId: t.id,
        youtubeId: t.youtubeId,
        startTime: t.startTime,
        title: t.title,
        artist: t.artist,
        status: 'pending',
      }));

      setSlots7x30(slots);
      setCurrentSlot7x30(0);
      setTime7x30Ms(30000);
      lastTickSecRef.current = 30;
      setBuzzedPlayerId(null);
      setLockedPlayerIds([]);
      setQuizChoices(null);
      setLastOutcome(null);
      setRevealSync(null);
      setPhase('7x30_ready');
      setShow7x30Modal(false);
    },
    [clearAutoTimer]
  );

  const handleStart7x30 = useCallback(() => {
    sfx.unlock();
    const { slots7x30: slots } = liveRef.current;
    if (slots.length === 0) return;
    const updated = slots.map((s, i) => ({ ...s, status: i === 0 ? ('active' as const) : ('pending' as const) }));
    setSlots7x30(updated);
    setTime7x30Ms(30000);
    lastTickSecRef.current = 30;
    setPhase('7x30_active');
    telemetryRecord7x30(
      telemetrySessionIdRef.current,
      liveRef.current.publicState.roomCode,
      'started',
      liveRef.current.finalistName
    );
    selectSlot7x30(0, updated);
  }, [selectSlot7x30]);

  const findNextUnguessedSlot = (slots: Slot7x30[], afterIdx: number): number => {
    for (let offset = 1; offset <= slots.length; offset++) {
      const idx = (afterIdx + offset) % slots.length;
      if (slots[idx].status !== 'guessed') return idx;
    }
    return -1;
  };

  const handle7x30Correct = useCallback(() => {
    const { phase: p, slots7x30: slots, currentSlot7x30: idx, finalistId: fid } = liveRef.current;
    if (p !== '7x30_active') return;

    sfx.playCorrect();
    const nextSlots = slots.map((s, i) => (i === idx ? { ...s, status: 'guessed' as const } : s));
    const nextIdx = findNextUnguessedSlot(nextSlots, idx);

    if (nextIdx === -1) {
      setDirectorPlaying(false);
      sfx.playFanfare();
      confetti({ particleCount: 160, spread: 100, origin: { y: 0.55 } });
      setSlots7x30(nextSlots);
      setQuizChoices(null);
      setPhase('7x30_won');
      telemetryRecord7x30(
        telemetrySessionIdRef.current,
        liveRef.current.publicState.roomCode,
        'won',
        liveRef.current.finalistName,
        7
      );
      if (fid) {
        setPlayers((prev) => prev.map((pl) => (pl.id === fid ? { ...pl, score: pl.score + POINTS_7X30_WIN } : pl)));
      }
      return;
    }

    const activated = nextSlots.map((s, i) => (i === nextIdx ? { ...s, status: 'active' as const } : s));
    setSlots7x30(activated);
    selectSlot7x30(nextIdx, activated);
  }, [selectSlot7x30]);

  const handle7x30Pass = useCallback(() => {
    const { phase: p, slots7x30: slots, currentSlot7x30: idx } = liveRef.current;
    if (p !== '7x30_active') return;

    sfx.playPass();
    const nextSlots = slots.map((s, i) => (i === idx ? { ...s, status: 'passed' as const } : s));
    const nextIdx = findNextUnguessedSlot(nextSlots, idx);

    if (nextIdx === -1) return;
    const activated = nextSlots.map((s, i) => (i === nextIdx ? { ...s, status: 'active' as const } : s));
    setSlots7x30(activated);
    if (nextIdx === idx) {
      setDirectorCommandSeq((s) => s + 1);
    } else {
      selectSlot7x30(nextIdx, activated);
    }
  }, [selectSlot7x30]);

  const handle7x30Abort = useCallback(() => {
    setDirectorPlaying(false);
    setQuizChoices(null);
    setPhase('ready');
  }, []);

  // 7x30 Countdown Loop (auto-pauses while Regia YouTube player is buffering!)
  useEffect(() => {
    if (phase !== '7x30_active') return;

    let lastTime = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = now - lastTime;
      lastTime = now;

      if (liveRef.current.directorBuffering) return;

      setTime7x30Ms((prev) => {
        const next = Math.max(0, prev - dt);
        const secCeil = Math.ceil(next / 1000);
        if (secCeil < lastTickSecRef.current && secCeil > 0 && secCeil <= 10) {
          lastTickSecRef.current = secCeil;
          sfx.playTick(secCeil <= 5);
        }

        if (next <= 0) {
          window.clearInterval(timer);
          setDirectorPlaying(false);
          sfx.playTimeUp();
          setQuizChoices(null);
          setPhase('7x30_lost');

          const { finalistId: fid, slots7x30: slots } = liveRef.current;
          const guessed = slots.filter((s) => s.status === 'guessed').length;
          telemetryRecord7x30(
            telemetrySessionIdRef.current,
            liveRef.current.publicState.roomCode,
            'lost',
            liveRef.current.finalistName,
            guessed
          );
          if (fid && guessed > 0) {
            setPlayers((pl) =>
              pl.map((p) => (p.id === fid ? { ...p, score: p.score + guessed * POINTS_7X30_PER_SONG } : p))
            );
          }
          return 0;
        }
        return next;
      });
    }, 80);

    return () => window.clearInterval(timer);
  }, [phase]);

  // Quiz Answer Handler (Auto Mode)
  const handleQuizAnswer = useCallback(
    (playerId: string, choiceId: string) => {
      const {
        phase: p,
        controlMode: mode,
        buzzedPlayerId: buzzed,
        lockedPlayerIds: locked,
        players: plist,
        tracks: list,
        trackIndex: idx,
        finalistId: fid,
        slots7x30: slots,
        currentSlot7x30: slotIdx,
      } = liveRef.current;

      if (p === 'playing' && mode === 'auto') {
        const tr = list[idx];
        if (!tr) return;
        if (playerId !== '__studio__' && locked.includes(playerId)) return;

        const now = performance.now();
        const baseRef = playStartPerfRef.current ?? phaseOpenedPerfRef.current ?? now;
        const reactionMs = Math.max(0, Math.round(now - baseRef));
        const player = plist.find((pl) => pl.id === playerId);
        if (player) {
          setBuzzedReactionMs(reactionMs);
          setBuzzTimings([
            {
              playerId: player.id,
              playerName: player.name,
              playerAvatar: player.avatar,
              playerColor: player.color,
              reactionMs,
              deltaFromFirstMs: 0,
              pingMs: player.pingMs,
              accepted: true,
            },
          ]);
          telemetryRecordBuzz(
            telemetrySessionIdRef.current,
            liveRef.current.publicState.roomCode,
            player.name,
            reactionMs
          );
        }

        if (choiceId === tr.id) {
          handleJudgeCorrect(playerId, reactionMs);
        } else {
          handleJudgeWrong(false, playerId);
        }
        return;
      }

      if (p === 'buzzed' && (buzzed === playerId || playerId === '__studio__')) {
        const tr = list[idx];
        if (!tr) return;
        if (choiceId === tr.id) {
          handleJudgeCorrect();
        } else {
          handleJudgeWrong(false);
        }
        return;
      }

      if (p === '7x30_active' && (!fid || fid === playerId)) {
        const activeSlot = slots[slotIdx];
        if (!activeSlot) return;
        if (choiceId === activeSlot.trackId) {
          handle7x30Correct();
        } else {
          sfx.playWrong();
          handle7x30Pass();
        }
      }
    },
    [handleJudgeCorrect, handleJudgeWrong, handle7x30Correct, handle7x30Pass]
  );

  // Director Remote Action Dispatcher
  const handleDirectorAction = useCallback(
    (action: DirectorAction) => {
      switch (action.type) {
        case 'start_game':
          handleStartGame();
          break;
        case 'back_to_lobby':
          clearAutoTimer();
          setDirectorPlaying(false);
          setRevealSync(null);
          setPhase('lobby');
          break;
        case 'play':
          handlePlay(action.currentTime);
          break;
        case 'pause':
          handlePause(action.currentTime);
          break;
        case 'restart':
          handleRestartTrack();
          break;
        case 'seek_audio':
          setDirectorCurrentTime(Math.max(0, action.seconds));
          break;
        case 'director_playback_status': {
          setDirectorPlaying(action.isPlaying);
          setDirectorBuffering(action.isBuffering);
          setDirectorCurrentTime(action.currentTime);
          if (action.videoDuration && action.videoDuration > 10 && action.trackId) {
            setTracks((prev) =>
              prev.map((t) =>
                t.id === action.trackId && t.videoDurationSec !== action.videoDuration
                  ? { ...t, videoDurationSec: action.videoDuration }
                  : t
              )
            );
          }
          break;
        }
        case 'clip_duration_reached': {
          setDirectorPlaying(false);
          setClipEndedNotice(true);
          break;
        }
        case 'advance_progressive_step': {
          handleAdvanceProgressiveStep(false);
          break;
        }
        case 'next_track':
          loadClassicTrack(liveRef.current.trackIndex + 1, false);
          break;
        case 'prev_track':
          loadClassicTrack(liveRef.current.trackIndex - 1, false);
          break;
        case 'select_track':
          loadClassicTrack(action.index, false);
          break;
        case 'set_track_start_time': {
          const safeStart = Math.max(0, Math.round(action.startTime));
          setTracks((prev) =>
            prev.map((t) => (t.id === action.trackId ? { ...t, startTime: safeStart } : t))
          );
          break;
        }
        case 'add_tracks': {
          const incoming: Track[] = (action.tracks || [])
            .filter((t) => t && t.youtubeId)
            .map((t) => ({
              id: createTrackId(),
              title: (t.title || '').trim() || `Brano YouTube (${t.youtubeId})`,
              artist: (t.artist || '').trim() || 'YouTube',
              youtubeId: t.youtubeId,
              youtubeUrl: t.youtubeUrl || `https://www.youtube.com/watch?v=${t.youtubeId}`,
              startTime: Math.max(0, Math.round(t.startTime ?? 0)),
              durationSeconds: t.durationSeconds && t.durationSeconds > 0 ? Math.round(t.durationSeconds) : undefined,
              videoDurationSec: t.videoDurationSec,
              playbackRate: t.playbackRate,
              pointsMultiplier: t.pointsMultiplier,
              embedStatus: 'untested' as const,
            }));
          if (incoming.length === 0) break;
          setTracks((prev) => {
            if (action.replace) return incoming;
            const existingIds = new Set(prev.map((t) => t.youtubeId).filter(Boolean));
            const uniqueNew = incoming.filter((t) => !existingIds.has(t.youtubeId));
            return [...prev, ...uniqueNew];
          });
          break;
        }
        case 'remove_track': {
          setTracks((prev) => {
            const removedIdx = prev.findIndex((t) => t.id === action.trackId);
            if (removedIdx < 0) return prev;
            const next = prev.filter((t) => t.id !== action.trackId);
            setTrackIndex((curIdx) => {
              if (next.length === 0) return 0;
              if (removedIdx < curIdx) return Math.max(0, curIdx - 1);
              return Math.min(curIdx, next.length - 1);
            });
            return next;
          });
          break;
        }
        case 'move_track': {
          setTracks((prev) => {
            const { fromIndex, toIndex } = action;
            if (
              fromIndex === toIndex ||
              fromIndex < 0 ||
              toIndex < 0 ||
              fromIndex >= prev.length ||
              toIndex >= prev.length
            ) {
              return prev;
            }
            const copy = [...prev];
            const [moved] = copy.splice(fromIndex, 1);
            copy.splice(toIndex, 0, moved);
            setTrackIndex((curIdx) => {
              if (curIdx === fromIndex) return toIndex;
              if (fromIndex < curIdx && toIndex >= curIdx) return curIdx - 1;
              if (fromIndex > curIdx && toIndex <= curIdx) return curIdx + 1;
              return curIdx;
            });
            return copy;
          });
          break;
        }
        case 'update_track_meta': {
          setTracks((prev) =>
            prev.map((t) => {
              if (t.id !== action.trackId) return t;
              return {
                ...t,
                title: action.title !== undefined ? action.title : t.title,
                artist: action.artist !== undefined ? action.artist : t.artist,
                startTime:
                  action.startTime !== undefined ? Math.max(0, Math.round(action.startTime)) : t.startTime,
                durationSeconds:
                  action.durationSeconds === null
                    ? undefined
                    : action.durationSeconds !== undefined
                    ? Math.max(1, Math.round(action.durationSeconds))
                    : t.durationSeconds,
                playbackRate: action.playbackRate !== undefined ? action.playbackRate : t.playbackRate,
                pointsMultiplier:
                  action.pointsMultiplier !== undefined ? action.pointsMultiplier : t.pointsMultiplier,
                embedStatus: action.embedStatus !== undefined ? action.embedStatus : t.embedStatus,
                embedError: action.embedError !== undefined ? action.embedError : t.embedError,
              };
            })
          );
          break;
        }
        case 'apply_custom_mix': {
          setGameMode('custom');
          setTracks((prev) => buildRandomCustomMix(prev));
          break;
        }
        case 'shuffle_tracks': {
          setTracks((prev) => {
            const copy = [...prev];
            for (let i = copy.length - 1; i > 0; i--) {
              const j = Math.floor(Math.random() * (i + 1));
              [copy[i], copy[j]] = [copy[j], copy[i]];
            }
            return copy;
          });
          break;
        }
        case 'clear_tracks': {
          clearAutoTimer();
          setDirectorPlaying(false);
          setRevealSync(null);
          setTracks([]);
          setTrackIndex(0);
          break;
        }
        case 'reveal':
          handleReveal({
            forceVideo: Boolean(action.forceVideo),
            currentTime: action.currentTime,
            sentAt: action.sentAt,
            audioOnTv: action.audioOnTv,
          });
          break;
        case 'judge_correct':
          handleJudgeCorrect(undefined, undefined, {
            currentTime: action.currentTime,
            sentAt: action.sentAt,
          });
          break;
        case 'judge_wrong':
          handleJudgeWrong(false);
          break;
        case 'resume_after_wrong':
          handleResumeAfterWrong();
          break;
        case 'unlock_buzzers':
          handleUnlockBuzzers();
          break;
        case 'set_control_mode':
          setControlMode(action.mode);
          break;
        case 'set_room_rules':
          if (action.gameMode) {
            setGameMode(action.gameMode);
            if (action.gameMode === 'progressive') setProgressiveStepIndex(0);
            if (action.gameMode === 'roulette') setRouletteRoll(rollRouletteRound());
          }
          if (action.playbackRate !== undefined) {
            setGlobalPlaybackRate(normalizeGlobalPlaybackRate(action.playbackRate));
          }
          if (action.clipDuration !== undefined) {
            setGlobalClipDuration(normalizeGlobalClipDuration(action.clipDuration));
          }
          if (action.scoringModes && action.scoringModes.length > 0) {
            setScoringModes(normalizeScoringModes(action.scoringModes));
          } else if (action.scoringMode) {
            setScoringModes(normalizeScoringModes([action.scoringMode]));
          }
          if (typeof action.basePoints === 'number' && action.basePoints >= 25) {
            setBasePoints(Math.round(action.basePoints));
          }
          break;
        case 'toggle_video_reveal':
          setShowVideoOnReveal((v) => !v);
          break;
        case 'toggle_pass_audio_to_tv':
          setPassAudioToTvOnReveal((v) => !v);
          break;
        case 'toggle_sfx_mute':
          setSfxMuted((prev) => {
            const next = !prev;
            sfx.muted = next;
            return next;
          });
          break;
        case 'adjust_score':
          setPlayers((prev) =>
            prev.map((p) => (p.id === action.playerId ? { ...p, score: Math.max(0, p.score + action.delta) } : p))
          );
          break;
        case 'kick_player':
          peerRef.current?.kickPlayer(action.playerId);
          setPlayers((prev) => prev.filter((p) => p.id !== action.playerId));
          break;
        case 'reset_scores':
          setPlayers((prev) => prev.map((p) => ({ ...p, score: 0 })));
          setPlayerStreaks({});
          break;
        case 'setup_7x30':
          handleSetup7x30(action.finalistId);
          break;
        case 'start_7x30':
          handleStart7x30();
          break;
        case '7x30_correct':
          handle7x30Correct();
          break;
        case '7x30_pass':
          handle7x30Pass();
          break;
        case '7x30_abort':
          handle7x30Abort();
          break;
      }
    },
    [
      clearAutoTimer,
      handle7x30Abort,
      handle7x30Correct,
      handle7x30Pass,
      handleAdvanceProgressiveStep,
      handleJudgeCorrect,
      handleJudgeWrong,
      handlePause,
      handlePlay,
      handleRestartTrack,
      handleResumeAfterWrong,
      handleReveal,
      handleSetup7x30,
      handleStart7x30,
      handleStartGame,
      handleUnlockBuzzers,
      loadClassicTrack,
    ]
  );

  // Initialize HostPeerManager
  useEffect(() => {
    if (roomAutoClosed) return;
    const manager = new HostPeerManager(
      roomCode,
      directorPin,
      {
        onStatusChange: (status, err) => {
          setPeerStatus(status);
          setPeerError(err ?? null);
        },
        onPlayerJoin: (playerId, name, avatar) => {
          touchActivity();
          const safeAvatar = avatar && avatar.length <= 40000 ? avatar : undefined;
          const currentPlayers = liveRef.current.players;
          const normalizedName = name.trim().toLowerCase();
          const existing =
            currentPlayers.find((p) => p.id === playerId) ??
            currentPlayers.find((p) => !p.connected && p.name.trim().toLowerCase() === normalizedName);
          let joinedPlayer: Player;
          if (existing) {
            joinedPlayer = { ...existing, name, avatar: safeAvatar || existing.avatar, connected: true };
            setPlayers((prev) => prev.map((p) => (p.id === existing.id ? joinedPlayer : p)));
          } else {
            const idx = currentPlayers.length;
            joinedPlayer = {
              id: playerId,
              name,
              avatar: safeAvatar || PLAYER_AVATARS[idx % PLAYER_AVATARS.length],
              color: PLAYER_COLORS[idx % PLAYER_COLORS.length],
              score: 0,
              connected: true,
            };
            sfx.playJoin();
            telemetryRecordPlayerJoin(telemetrySessionIdRef.current, roomCode, name);
            setPlayers((prev) => {
              if (prev.some((p) => p.id === playerId)) {
                return prev.map((p) =>
                  p.id === playerId ? { ...p, name, avatar: joinedPlayer.avatar, connected: true } : p
                );
              }
              return [...prev, joinedPlayer];
            });
          }
          return joinedPlayer;
        },
        onPlayerDisconnect: (playerId) => {
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, connected: false } : p)));
        },
        onPlayerPing: (playerId, pingMs) => {
          setPlayers((prev) => prev.map((p) => (p.id === playerId ? { ...p, pingMs } : p)));
        },
        onBuzz: (playerId) => {
          touchActivity();
          return handleBuzz(playerId);
        },
        onQuizAnswer: (playerId, choiceId) => {
          touchActivity();
          handleQuizAnswer(playerId, choiceId);
        },
        onQuiz7x30Pass: (playerId) => {
          touchActivity();
          const { finalistId: fid } = liveRef.current;
          if (!fid || fid === playerId) handle7x30Pass();
        },
        onDirectorAction: (action) => {
          touchActivity();
          handleDirectorAction(action);
        },
        onDirectorCountChange: (count) => {
          setDirectorCount(count);
          if (count === 0) {
            setDirectorPlaying(false);
            setDirectorBuffering(false);
          }
        },
        onAdminForceClose: handleForceCloseByAdmin,
        getPublicState: () => liveRef.current.publicState,
        getDirectorSecret: () => liveRef.current.directorSecret,
      },
      { isResuming: isResumingRoom }
    );

    peerRef.current = manager;
    manager.start();

    return () => {
      manager.destroy();
      peerRef.current = null;
    };
  }, [
    roomAutoClosed,
    roomCode,
    directorPin,
    isResumingRoom,
    touchActivity,
    handleBuzz,
    handleQuizAnswer,
    handle7x30Pass,
    handleDirectorAction,
    handleForceCloseByAdmin,
  ]);

  // Automatic Quiz Director Loop
  useEffect(() => {
    if (controlMode !== 'auto') {
      setAutoAdvanceSec(null);
      return;
    }

    if ((phase === 'playing' || phase === 'ready') && !quizChoices && tracks[trackIndex]) {
      setQuizChoices(buildQuizChoices(tracks[trackIndex], tracks));
    }

    if (phase === 'wrong_pause') {
      setAutoAdvanceSec(null);
      const t = window.setTimeout(() => {
        if (liveRef.current.controlMode === 'auto' && liveRef.current.phase === 'wrong_pause') {
          handleResumeAfterWrong();
        }
      }, 2200);
      return () => window.clearTimeout(t);
    }

    if ((phase === 'revealed' || phase === 'all_wrong') && !autoAdvancePaused) {
      const hasNextTrack = trackIndex + 1 < tracks.length;
      if (!hasNextTrack) {
        setAutoAdvanceSec(null);
        return;
      }
      const totalSec = phase === 'all_wrong' ? 4 : 5;
      setAutoAdvanceSec(totalSec);
      const startedAt = Date.now();
      const iv = window.setInterval(() => {
        const left = Math.max(0, Math.ceil(totalSec - (Date.now() - startedAt) / 1000));
        setAutoAdvanceSec(left);
        if (left <= 0) {
          window.clearInterval(iv);
          if (
            liveRef.current.controlMode === 'auto' &&
            (liveRef.current.phase === 'revealed' || liveRef.current.phase === 'all_wrong')
          ) {
            loadClassicTrack(liveRef.current.trackIndex + 1, false);
          }
        }
      }, 250);
      return () => window.clearInterval(iv);
    }

    setAutoAdvanceSec(null);
  }, [
    controlMode,
    phase,
    quizChoices,
    tracks,
    trackIndex,
    autoAdvancePaused,
    handleResumeAfterWrong,
    loadClassicTrack,
  ]);

  // Keyboard shortcuts for fast TV hosting
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }

      const { phase: p } = liveRef.current;
      const lowerKey = e.key.toLowerCase();
      const noCtrlAlt = !e.ctrlKey && !e.metaKey && !e.altKey;

      if (lowerKey === 'f' && noCtrlAlt) {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (p === '7x30_active') {
        if (e.key === 'Enter') {
          e.preventDefault();
          handle7x30Correct();
        } else if (e.key === ' ' || lowerKey === 'p') {
          e.preventDefault();
          handle7x30Pass();
        }
        return;
      }

      if (p === 'buzzed' && liveRef.current.controlMode === 'host') {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleJudgeCorrect();
          return;
        } else if (lowerKey === 'x' || e.key === 'Backspace') {
          e.preventDefault();
          handleJudgeWrong(false);
          return;
        }
      }

      if (p === 'wrong_pause') {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          handleResumeAfterWrong();
          return;
        }
      }

      if (p === 'all_wrong') {
        if (lowerKey === 'r' && noCtrlAlt) {
          e.preventDefault();
          handleReveal({ forceVideo: true });
          return;
        }
        if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight' || (lowerKey === 'n' && noCtrlAlt)) {
          e.preventDefault();
          loadClassicTrack(liveRef.current.trackIndex + 1, false);
          return;
        }
      }

      if (p === 'ready' || p === 'playing' || p === 'revealed' || p === 'buzzed' || p === 'wrong_pause') {
        if ((e.key === 'ArrowRight' || (lowerKey === 'n' && noCtrlAlt)) && !e.repeat) {
          e.preventDefault();
          loadClassicTrack(liveRef.current.trackIndex + 1, false);
          return;
        }
        if ((e.key === 'ArrowLeft' || (lowerKey === 'b' && noCtrlAlt)) && !e.repeat) {
          e.preventDefault();
          loadClassicTrack(liveRef.current.trackIndex - 1, false);
          return;
        }
      }

      if (p === 'ready' || p === 'playing' || p === 'revealed') {
        if (lowerKey === 'r' && noCtrlAlt) {
          e.preventDefault();
          handleReveal();
        } else if (p === 'revealed' && e.key === 'Enter') {
          e.preventDefault();
          loadClassicTrack(liveRef.current.trackIndex + 1, false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handle7x30Correct,
    handle7x30Pass,
    handleJudgeCorrect,
    handleJudgeWrong,
    handleResumeAfterWrong,
    handleReveal,
    loadClassicTrack,
    toggleFullscreen,
  ]);

  const playerJoinUrl = buildJoinUrl('play', roomCode);
  const directorJoinUrl = buildJoinUrl('director', roomCode, directorPin);
  const buzzedPlayer = players.find((p) => p.id === buzzedPlayerId) ?? null;
  const is7x30Phase = phase.startsWith('7x30_');
  const isGameFullscreen = isFullscreen && phase !== 'lobby';
  const currentRound = resolveTrackRoundModifiers(currentTrack, rules, {
    progressiveStepIndex,
    rouletteRoll,
  });
  const scoringSim = describeScoringSimulation(rules);

  // TV mounts official visible YouTube player STRICTLY ONLY during REVEAL!
  const shouldMountRevealYouTube =
    phase === 'revealed' && showVideoOnReveal && Boolean(revealSync?.videoId);

  // Compute latency-compensated sync time at Reveal mount
  const revealStartSeconds = useMemo(() => {
    if (!revealSync) return 0;
    const latencySec = revealSync.isPlaying
      ? Math.min(2.5, Math.max(0, (Date.now() - revealSync.sentAt) / 1000))
      : 0;
    return Math.max(0, revealSync.currentTime + latencySec);
  }, [revealSync]);

  if (roomAutoClosed) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4">
        <div className="stage-card rounded-3xl p-7 max-w-md w-full text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto">
            <Clock className="w-8 h-8 text-amber-300" />
          </div>
          <div className="space-y-2">
            <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">
              Stanza {roomCode}
            </div>
            <h1 className="font-display text-3xl font-extrabold text-white">
              {roomClosedByAdmin ? "Stanza chiusa dall'Admin" : 'Stanza chiusa per inattività'}
            </h1>
            <p className="text-sm text-white/70 leading-relaxed">
              {roomClosedByAdmin
                ? "La stanza è stata chiusa manualmente dalla console di amministrazione e tutti i dispositivi sono stati scollegati."
                : 'Nessuna attività rilevata negli ultimi 15 minuti. La stanza è stata chiusa automaticamente e tutti i dispositivi sono stati scollegati.'}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                telemetrySessionIdRef.current = `rm_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
                setIsResumingRoom(false);
                setShowRestoredBanner(false);
                setPlayers([]);
                setPhase('lobby');
                setBuzzedPlayerId(null);
                setLockedPlayerIds([]);
                setLastOutcome(null);
                setRevealSync(null);
                setDirectorPin(generatePin());
                setRoomCode(generateRoomCode());
                touchActivity();
                setRoomClosedByAdmin(false);
                setRoomAutoClosed(false);
              }}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 to-amber-500 hover:brightness-110 py-3.5 px-4 text-sm font-extrabold shadow-lg cursor-pointer transition"
            >
              <Play className="w-4 h-4 fill-current" /> Crea Nuova Stanza
            </button>
            <button
              type="button"
              onClick={onExitHome}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-white/15 py-3.5 px-4 text-sm font-bold text-white/85 cursor-pointer transition"
            >
              <Home className="w-4 h-4" /> Home
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-dvh flex flex-col ${isGameFullscreen ? 'bg-[#050314]' : ''}`}>
      {/* Compact Floating TV HUD when in Fullscreen Gameplay Mode */}
      {isGameFullscreen ? (
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#060417]/90 backdrop-blur-md">
          <div className="w-full px-4 sm:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-base sm:text-lg font-extrabold tracking-wider bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
                SONGSHOT
              </span>
              <span className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-0.5 font-display text-xs sm:text-sm font-bold tracking-widest text-cyan-200">
                STANZA {roomCode}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5 text-xs text-white/60">
                <span
                  className={`w-2 h-2 rounded-full ${
                    peerStatus === 'open' ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                  }`}
                />
                {players.filter((p) => p.connected).length} online
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !sfxMuted;
                  setSfxMuted(next);
                  sfx.muted = next;
                }}
                className="p-2 rounded-xl bg-white/8 hover:bg-white/15 text-white/80 cursor-pointer transition"
                title={sfxMuted ? 'Attiva effetti sonori' : 'Silenzia effetti sonori'}
              >
                {sfxMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
              </button>

              <button
                type="button"
                onClick={() => setQrModal('director')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 px-2.5 py-1.5 text-xs font-bold text-amber-200 cursor-pointer transition"
                title="Mostra QR Regia Audio"
              >
                <Smartphone className="w-4 h-4" />
                <span className="hidden md:inline">Regia</span>
                {directorCount > 0 && (
                  <span className="rounded-full bg-emerald-400 text-slate-950 px-1.5 text-[10px] font-extrabold">
                    {directorCount}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setQrModal('players')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 px-2.5 py-1.5 text-xs font-bold text-cyan-100 cursor-pointer transition"
              >
                <QrCode className="w-4 h-4" />
                <span className="hidden md:inline">QR</span>
              </button>

              <button
                type="button"
                onClick={() => setShowSidebarInFullscreen((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold cursor-pointer transition ${
                  showSidebarInFullscreen
                    ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                    : 'border-white/15 bg-white/8 text-white/70 hover:text-white'
                }`}
              >
                <Users className="w-4 h-4" />
                <span className="hidden sm:inline">Classifica</span>
              </button>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-600/30 hover:bg-fuchsia-600/45 border border-fuchsia-400/50 px-3 py-1.5 text-xs font-extrabold text-fuchsia-100 cursor-pointer transition"
                title="Esci da schermo intero [F / Esc]"
              >
                <Minimize2 className="w-4 h-4" /> Esci [F]
              </button>
            </div>
          </div>
        </header>
      ) : (
        /* Standard Top Studio Header */
        <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08051f]/85 backdrop-blur-md">
          <div className="w-full max-w-[2400px] mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-wrap xl:flex-nowrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  void exitFullscreen();
                  onExitHome();
                }}
                className="p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer transition"
                title="Torna alla Home"
              >
                <Home className="w-4 h-4" />
              </button>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base sm:text-lg xl:text-xl font-extrabold tracking-wider bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
                    SONGSHOT
                  </span>
                  <span className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2 py-0.5 font-display text-xs sm:text-sm font-bold tracking-widest text-cyan-200">
                    {roomCode}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-white/60">
                  <span className="inline-flex items-center gap-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        peerStatus === 'open'
                          ? 'bg-emerald-400'
                          : peerStatus === 'connecting'
                          ? 'bg-amber-400 animate-pulse'
                          : 'bg-rose-500'
                      }`}
                    />
                    {peerStatus === 'open'
                      ? 'Schermo TV attivo'
                      : peerStatus === 'connecting'
                      ? peerError || 'Apertura stanza...'
                      : peerError || 'Errore rete'}
                  </span>
                  {(peerStatus === 'disconnected' || peerStatus === 'error') && (
                    <button
                      type="button"
                      onClick={() => peerRef.current?.reconnectNow()}
                      className="inline-flex items-center gap-1 underline text-cyan-300 hover:text-cyan-200 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Riconnetti
                    </button>
                  )}
                  {peerStatus === 'error' && (
                    <button
                      type="button"
                      onClick={() => {
                        clearHostSession();
                        setIsResumingRoom(false);
                        setDirectorPin(generatePin());
                        setRoomCode(generateRoomCode());
                      }}
                      className="underline text-amber-300 cursor-pointer"
                    >
                      Nuovo codice
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Right Quick Actions */}
            <div className="flex flex-wrap xl:flex-nowrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto justify-between sm:justify-end">
              <button
                type="button"
                onClick={() => {
                  const next = !sfxMuted;
                  setSfxMuted(next);
                  sfx.muted = next;
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 hover:bg-white/12 border border-white/10 px-2.5 py-1.5 text-xs font-bold text-white/80 cursor-pointer transition"
                title={sfxMuted ? 'Attiva effetti sonori TV' : 'Silenzia effetti sonori TV'}
              >
                {sfxMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
                <span className="hidden xl:inline">{sfxMuted ? 'SFX Off' : 'SFX On'}</span>
              </button>

              <button
                type="button"
                onClick={() => setQrModal('players')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 px-2.5 xl:px-3 py-1.5 text-xs font-bold text-cyan-100 cursor-pointer transition whitespace-nowrap"
              >
                <QrCode className="w-4 h-4" />
                <span className="hidden xl:inline">QR Giocatori</span> ({players.filter((p) => p.connected).length})
              </button>

              <button
                type="button"
                onClick={() => setQrModal('director')}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 xl:px-3 py-1.5 text-xs font-bold cursor-pointer transition whitespace-nowrap ${
                  directorCount > 0
                    ? 'bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/50 text-emerald-100'
                    : 'bg-amber-500/25 hover:bg-amber-500/35 border-amber-400/60 text-amber-100 animate-pulse'
                }`}
                title="Apri QR Regia Audio (sorgente audio YouTube)"
              >
                <Smartphone className="w-4 h-4" />
                <span className="hidden xl:inline">Regia Audio</span>
                {directorCount > 0 ? (
                  <span className="rounded-full bg-emerald-400 text-slate-950 px-1.5 text-[10px] font-extrabold">
                    {directorCount}
                  </span>
                ) : (
                  <span className="rounded-full bg-amber-400 text-slate-950 px-1.5 text-[10px] font-extrabold">
                    0
                  </span>
                )}
              </button>

              {phase !== 'lobby' && (
                <button
                  type="button"
                  onClick={() => setShowPlaylistDrawer((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-2.5 xl:px-3 py-1.5 text-xs font-bold cursor-pointer transition whitespace-nowrap"
                >
                  <ListMusic className="w-4 h-4" />
                  <span className="hidden xl:inline">Scaletta</span> ({tracks.length})
                </button>
              )}

              {phase !== 'lobby' && (
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/35 border border-fuchsia-400/45 px-2.5 xl:px-3 py-1.5 text-xs font-extrabold text-fuchsia-100 cursor-pointer transition whitespace-nowrap"
                >
                  {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                  <span className="hidden 2xl:inline">{isFullscreen ? 'Riduci' : 'Schermo intero'}</span>
                </button>
              )}

              {account ? (
                <button
                  type="button"
                  onClick={() => setShowProfileModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-400/40 px-2.5 py-1.5 text-xs font-bold text-fuchsia-100 cursor-pointer transition shrink-0"
                >
                  <PlayerAvatar avatar={account.avatar} name={account.displayName} inline className="w-5 h-5" />
                  <span className="hidden 2xl:inline max-w-[90px] truncate">{account.displayName}</span>
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-300">
                    <Crown className="w-3 h-3" />
                    {computeLevelInfo(account.stats.xp).level}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowAuthModal(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/8 hover:bg-white/15 border border-white/15 px-2.5 xl:px-3 py-1.5 text-xs font-bold text-white/85 cursor-pointer transition whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="hidden sm:inline">Accedi</span>
                </button>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Main Layout */}
      <main
        className={`flex-1 w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-6 items-start ${
          isGameFullscreen
            ? 'max-w-none px-4 sm:px-8 py-4'
            : 'max-w-[2400px] px-3 sm:px-6 lg:px-8 py-4 sm:py-5'
        }`}
      >
        {idleWarningSec !== null && (
          <div className="lg:col-span-12 rounded-2xl border-2 border-amber-400/60 bg-amber-500/20 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm text-amber-100 shadow-lg">
            <div className="flex items-center gap-2.5">
              <Clock className="w-5 h-5 text-amber-300 shrink-0 animate-pulse" />
              <span>
                <strong>Inattività rilevata:</strong> la stanza {roomCode} si chiuderà automaticamente tra{' '}
                <strong className="font-display text-base tabular-nums text-white">
                  {Math.floor(idleWarningSec / 60)}:{String(idleWarningSec % 60).padStart(2, '0')}
                </strong>
                .
              </span>
            </div>
            <button
              type="button"
              onClick={touchActivity}
              className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs px-3.5 py-2 cursor-pointer transition shrink-0"
            >
              Mantieni stanza aperta
            </button>
          </div>
        )}

        {showRestoredBanner && (
          <div className="lg:col-span-12 rounded-2xl border border-emerald-400/45 bg-emerald-500/15 px-4 py-3 flex items-center justify-between gap-3 text-xs sm:text-sm text-emerald-100">
            <div className="flex items-center gap-2.5">
              <RefreshCw className="w-4 h-4 text-emerald-300 shrink-0" />
              <span>
                <strong>Stanza {roomCode} ripristinata!</strong> Classifica, PIN Regia ({directorPin}) e posizione
                scaletta recuperati.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowRestoredBanner(false)}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Left / Center Stage Column */}
        <div
          className={`space-y-5 ${
            phase === 'lobby'
              ? 'lg:col-span-12 max-w-[1400px] mx-auto w-full'
              : isGameFullscreen && !showSidebarInFullscreen
              ? 'lg:col-span-12'
              : 'lg:col-span-8 xl:col-span-9'
          }`}
        >
          {/* Regia Audio Connection Banner during gameplay when no Regia is connected yet */}
          {phase !== 'lobby' && directorCount === 0 && (
            <div className="rounded-2xl border-2 border-amber-400/60 bg-gradient-to-r from-amber-500/20 via-fuchsia-950/50 to-amber-500/15 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-400/20 border border-amber-400/50 flex items-center justify-center shrink-0">
                  <Mic className="w-5 h-5 text-amber-300" />
                </div>
                <div className="min-w-0">
                  <div className="font-display text-sm sm:text-base font-extrabold text-amber-200">
                    Connetti la Regia per riprodurre la musica
                  </div>
                  <p className="text-xs text-white/75 mt-0.5 leading-snug">
                    L&apos;audio dei round parte dal player ufficiale YouTube sulla <strong>Schermata Regia</strong>{' '}
                    (PIN <strong className="font-mono text-amber-300">{directorPin}</strong>), così questo schermo TV
                    resta 100% privo di spoiler durante l&apos;indovinello.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setQrModal('director')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3.5 py-2 text-xs font-black cursor-pointer transition"
                >
                  <QrCode className="w-4 h-4" /> QR Regia
                </button>
                <a
                  href={directorJoinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2 text-xs font-bold text-white transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Apri Regia qui
                </a>
              </div>
            </div>
          )}

          {phase !== 'lobby' && (
            <div>
              {is7x30Phase ? (
                <Stage7x30
                  phase={phase}
                  controlMode={controlMode}
                  finalistName={finalistName}
                  timeRemainingMs={time7x30Ms}
                  isBuffering={directorBuffering}
                  isAudioPlaying={directorPlaying}
                  slots={slots7x30}
                  currentSlotIndex={currentSlot7x30}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                  onStart={handleStart7x30}
                  onCorrect={handle7x30Correct}
                  onPass={handle7x30Pass}
                  onExit={handle7x30Abort}
                />
              ) : (
                /* CLASSIC / AUTO STAGE (ZERO YOUTUBE IFRAME DURING GUESSING!) */
                <div className="stage-card rounded-3xl p-4 sm:p-6 xl:p-7 space-y-4 sm:space-y-5 relative overflow-hidden">
                  {/* Stage Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 px-3 py-1 text-xs font-bold text-fuchsia-200">
                        <Tv className="w-3.5 h-3.5" />
                        Brano {tracks.length > 0 ? trackIndex + 1 : 0} / {tracks.length}
                      </span>
                      <span className="text-xs text-white/60">
                        {controlMode === 'host' ? 'Conduttore' : 'Quiz Auto'} • {getGameModeMeta(gameMode).emoji}{' '}
                        {getGameModeMeta(gameMode).label} • {formatScoringComboLabel(rules)}
                      </span>
                      {currentRound.isRoulette && phase !== 'revealed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-fuchsia-500/25 border border-fuchsia-400/55 px-2.5 py-0.5 text-[11px] font-extrabold text-fuchsia-100">
                          🎲 Roulette
                        </span>
                      )}
                      {currentRound.pointsMultiplier > 1 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider shadow shadow-amber-400/40">
                          ⚡ PUNTI x{currentRound.pointsMultiplier}!
                        </span>
                      )}
                      {currentRound.playbackRate !== 1 && phase !== 'revealed' && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                            currentRound.playbackRate < 1
                              ? 'bg-violet-500/25 border-violet-400/55 text-violet-100'
                              : 'bg-pink-500/20 border-pink-400/45 text-pink-200'
                          }`}
                        >
                          {currentRound.playbackRate < 1 ? '🐢' : '🚀'} {currentRound.playbackRate}x
                        </span>
                      )}
                      {currentRound.durationSeconds && phase !== 'revealed' && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 border border-cyan-400/45 px-2.5 py-0.5 text-[11px] font-extrabold text-cyan-200">
                          {gameMode === 'progressive'
                            ? `📈 Step ${(currentRound.progressiveStepIndex ?? 0) + 1}/${PROGRESSIVE_CLIP_STEPS.length} • ${currentRound.durationSeconds}s`
                            : `⏱️ Clip ${currentRound.durationSeconds}s`}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setPassAudioToTvOnReveal((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition ${
                          passAudioToTvOnReveal
                            ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                            : 'border-white/10 bg-white/5 text-white/65 hover:text-white'
                        }`}
                        title="Se attivo, al Reveal la Regia va in pausa e la TV riproduce con audio attivo"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                        {passAudioToTvOnReveal ? 'Audio TV al Reveal' : 'Audio Regia al Reveal'}
                      </button>

                      <button
                        type="button"
                        onClick={() => setShowVideoOnReveal((v) => !v)}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition ${
                          showVideoOnReveal
                            ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                            : 'border-white/10 bg-white/5 text-white/55'
                        }`}
                      >
                        {showVideoOnReveal ? <Video className="w-3.5 h-3.5" /> : <VideoOff className="w-3.5 h-3.5" />}
                        Video al reveal
                      </button>

                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition ${
                          isFullscreen
                            ? 'border-fuchsia-400/60 bg-fuchsia-500/25 text-fuchsia-100'
                            : 'border-white/10 bg-white/5 text-white/75 hover:text-white'
                        }`}
                      >
                        {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
                        {isFullscreen ? 'Esci' : 'Schermo intero'}
                      </button>
                    </div>
                  </div>

                  {/* === REVEAL VIDEO VIEWPORT (MOUNTED ONLY IN phase === 'revealed' — 100% VISIBLE & UNCOVERED!) === */}
                  {shouldMountRevealYouTube && revealSync && currentTrack ? (
                    <div className="space-y-4">
                      <YouTubeOfficialPlayer
                        key={`${revealSync.videoId}-${revealSync.seq}`}
                        videoId={revealSync.videoId}
                        startSeconds={revealStartSeconds}
                        playbackRate={1}
                        autoPlay
                        muted={!revealSync.audioOnTv}
                        controls
                        className={
                          isGameFullscreen ? 'max-h-[62vh]' : 'max-h-[54vh]'
                        }
                      />

                      {/* Solution & Next Controls sit STRICTLY BELOW the YouTube player (zero overlays!) */}
                      <div className="rounded-2xl bg-black/55 border border-fuchsia-400/35 px-4 sm:px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[10px] font-bold uppercase tracking-widest">
                            <span className="text-emerald-300">Soluzione Rivelata</span>
                            <span className="rounded-full bg-white/10 px-2 py-0.5 text-white/70">
                              {revealSync.audioOnTv
                                ? '🔊 Audio attivo su TV'
                                : '🔇 TV in muto • Audio continuo dalla Regia'}
                            </span>
                          </div>
                          <div className="font-display text-xl sm:text-2xl font-extrabold text-white mt-0.5">
                            {currentTrack.title}{' '}
                            <span className="text-amber-300 font-semibold">— {currentTrack.artist}</span>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {lastOutcome?.playerName && lastOutcome.type === 'correct' && (
                            <span className="rounded-xl bg-emerald-500/25 border border-emerald-400/50 px-3 py-1.5 text-xs font-extrabold text-emerald-200">
                              {lastOutcome.playerName} +{lastOutcome.pointsDelta ?? basePoints} pt
                            </span>
                          )}
                          {controlMode === 'auto' && trackIndex + 1 < tracks.length && (
                            <>
                              {autoAdvancePaused ? (
                                <button
                                  type="button"
                                  onClick={() => setAutoAdvancePaused(false)}
                                  className="rounded-xl bg-cyan-500/25 border border-cyan-400/50 px-3 py-1.5 text-xs font-extrabold text-cyan-100 cursor-pointer"
                                >
                                  ▶ Riprendi auto
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setAutoAdvancePaused(true)}
                                  className="rounded-xl bg-cyan-500/20 border border-cyan-400/45 px-3 py-1.5 text-xs font-extrabold text-cyan-100 tabular-nums cursor-pointer"
                                >
                                  🤖 Avanti tra {autoAdvanceSec ?? 5}s (⏸)
                                </button>
                              )}
                            </>
                          )}
                          {trackIndex + 1 < tracks.length && (
                            <button
                              type="button"
                              onClick={() => loadClassicTrack(trackIndex + 1, false)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-4 py-2 text-xs sm:text-sm font-black cursor-pointer"
                            >
                              Prossimo Brano <SkipForward className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* === GUESSING / BUZZED / TEXT-REVEAL GAME VIEWPORT (ZERO YOUTUBE IFRAMES IN DOM!) === */
                    <div
                      className={`relative rounded-2xl border border-white/15 bg-[#060417] overflow-hidden w-full flex items-center justify-center ${
                        isGameFullscreen
                          ? 'h-[clamp(320px,62vh,840px)]'
                          : 'h-[clamp(260px,50vh,680px)]'
                      }`}
                    >
                      <div className="relative z-10 w-full h-full flex flex-col items-center justify-between p-5 sm:p-7">
                        {/* Top Status Pill */}
                        <div className="flex flex-wrap items-center justify-center gap-2">
                          {currentRound.pointsMultiplier > 1 && phase !== 'revealed' && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400 text-slate-950 px-3.5 py-1 text-xs font-black uppercase tracking-widest shadow-lg shadow-amber-400/35">
                              ⚡ ROUND PUNTI x{currentRound.pointsMultiplier}!
                            </span>
                          )}
                          {directorBuffering && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/25 border border-amber-400/50 px-3 py-1 text-xs font-bold text-amber-200">
                              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Caricamento sulla Regia...
                            </span>
                          )}
                          {clipEndedNotice && phase === 'playing' && (
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 border border-cyan-400/50 px-3 py-1 text-xs font-bold text-cyan-200">
                              {gameMode === 'progressive' &&
                              (currentRound.progressiveStepIndex ?? 0) < PROGRESSIVE_CLIP_STEPS.length - 1
                                ? `📈 Step ${currentRound.durationSeconds}s terminato — Sblocca ${
                                    PROGRESSIVE_CLIP_STEPS[(currentRound.progressiveStepIndex ?? 0) + 1]
                                  }s dalla Regia o prenota!`
                                : `⏱️ Fine clip (${currentRound.durationSeconds}s) — Buzzer ancora aperti!`}
                            </span>
                          )}
                          {!directorBuffering && phase === 'playing' && (
                            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-1 text-xs font-extrabold uppercase tracking-widest text-emerald-300">
                              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" /> BUZZER APERTI!
                            </span>
                          )}
                          {gameMode === 'progressive' && phase !== 'revealed' && (
                            <div className="w-full flex items-center justify-center gap-1.5 pt-1">
                              {PROGRESSIVE_CLIP_STEPS.map((sec, idx) => {
                                const activeIdx = currentRound.progressiveStepIndex ?? 0;
                                const isCurrent = idx === activeIdx;
                                const isPast = idx < activeIdx;
                                return (
                                  <span
                                    key={sec}
                                    className={`rounded-lg border px-2 py-0.5 text-[11px] font-mono font-extrabold transition ${
                                      isCurrent
                                        ? 'border-amber-300 bg-amber-400 text-slate-950 shadow'
                                        : isPast
                                        ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                        : 'border-white/10 bg-white/5 text-white/40'
                                    }`}
                                  >
                                    {sec}s
                                    {isCurrent && (
                                      <span className="ml-1 font-sans text-[10px]">
                                        ({Math.round(PROGRESSIVE_SCORE_FACTORS[idx] * 100)}%)
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          )}
                          {phase === 'ready' && (
                            <span className="rounded-full bg-white/10 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-white/75">
                              Pronto — Premi &ldquo;Avvia Round / Play&rdquo; dalla Regia
                            </span>
                          )}
                        </div>

                        {/* Center Focal Area */}
                        <div className="flex-1 w-full flex flex-col items-center justify-center text-center px-2">
                          {phase === 'buzzed' && buzzedPlayer ? (
                            <div className="flex flex-col items-center gap-3">
                              <div
                                className="rounded-full shadow-2xl"
                                style={{ boxShadow: `0 0 45px ${buzzedPlayer.color}88` }}
                              >
                                <PlayerAvatar
                                  avatar={buzzedPlayer.avatar}
                                  name={buzzedPlayer.name}
                                  color={buzzedPlayer.color}
                                  className={`border-4 ${
                                    isGameFullscreen ? 'w-32 h-32 text-6xl' : 'w-24 h-24 text-5xl'
                                  }`}
                                />
                              </div>
                              <div className="text-xs font-extrabold uppercase tracking-[0.25em] text-amber-300">
                                SI È PRENOTATO
                              </div>
                              <div
                                className={`font-display font-extrabold text-white neon-gold ${
                                  isGameFullscreen ? 'text-5xl sm:text-7xl' : 'text-4xl sm:text-5xl'
                                }`}
                              >
                                {buzzedPlayer.name}
                              </div>
                              {controlMode === 'auto' && (
                                <div className="text-sm text-cyan-200 font-semibold">
                                  Sta scegliendo la risposta dallo smartphone...
                                </div>
                              )}
                            </div>
                          ) : phase === 'revealed' && currentTrack ? (
                            <div className="space-y-3">
                              <div className="text-xs font-bold uppercase tracking-[0.25em] text-emerald-300">
                                LA CANZONE ERA
                              </div>
                              <div
                                className={`font-display font-extrabold text-white neon-pink ${
                                  isGameFullscreen ? 'text-4xl sm:text-6xl' : 'text-3xl sm:text-5xl'
                                }`}
                              >
                                {currentTrack.title}
                              </div>
                              <div
                                className={`font-semibold text-amber-300 ${
                                  isGameFullscreen ? 'text-2xl sm:text-3xl' : 'text-xl sm:text-2xl'
                                }`}
                              >
                                {currentTrack.artist}
                              </div>
                              {controlMode === 'auto' && trackIndex + 1 < tracks.length && (
                                <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                                  {autoAdvancePaused ? (
                                    <button
                                      type="button"
                                      onClick={() => setAutoAdvancePaused(false)}
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/25 border border-cyan-400/50 px-3.5 py-1.5 text-xs font-extrabold text-cyan-100 cursor-pointer"
                                    >
                                      <Play className="w-3.5 h-3.5 fill-current" /> Riprendi auto
                                    </button>
                                  ) : (
                                    <>
                                      <span className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-500/20 border border-cyan-400/45 px-3.5 py-1.5 text-xs font-extrabold text-cyan-100 tabular-nums">
                                        🤖 Prossimo brano tra {autoAdvanceSec ?? 5}s...
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setAutoAdvancePaused(true)}
                                        className="rounded-xl bg-white/10 hover:bg-white/20 px-3 py-1.5 text-xs font-bold text-white/85 cursor-pointer"
                                      >
                                        ⏸ Resta qui
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => loadClassicTrack(trackIndex + 1, false)}
                                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 px-3.5 py-1.5 text-xs font-black cursor-pointer"
                                  >
                                    Avanti ora <SkipForward className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div
                              className={`w-full px-2 sm:px-6 ${
                                isGameFullscreen
                                  ? 'max-w-6xl h-[clamp(180px,32vh,380px)]'
                                  : 'max-w-5xl h-[clamp(140px,24vh,300px)]'
                              }`}
                            >
                              <Equalizer
                                isPlaying={directorPlaying}
                                isBuffering={directorBuffering}
                              />
                            </div>
                          )}
                        </div>

                        {/* 4 Quiz Choices on TV in Automatic Quiz Mode */}
                        {controlMode === 'auto' &&
                          quizChoices &&
                          (phase === 'playing' || phase === 'buzzed') && (
                            <div className="w-full max-w-4xl mx-auto pt-3 space-y-2">
                              <div className="text-[11px] font-extrabold uppercase tracking-wider text-cyan-200/85">
                                {players.filter((p) => p.connected).length === 0
                                  ? '🤖 Quiz Automatico (Modalità Studio) — Clicca la risposta giusta!'
                                  : '🤖 Quiz Automatico — Scegli subito la canzone dal tuo smartphone!'}
                              </div>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                                {quizChoices.map((c, idx) => {
                                  const optionColors = [
                                    'border-rose-300/60 border-b-rose-800 bg-rose-600/85 hover:bg-rose-500 text-white',
                                    'border-blue-300/60 border-b-blue-800 bg-blue-600/85 hover:bg-blue-500 text-white',
                                    'border-amber-200/70 border-b-amber-800 bg-amber-500/90 hover:bg-amber-400 text-slate-950',
                                    'border-emerald-200/70 border-b-emerald-800 bg-emerald-500/90 hover:bg-emerald-400 text-slate-950',
                                  ];
                                  const letters = ['A', 'B', 'C', 'D'];
                                  const canClickOnTv =
                                    phase === 'playing' && players.filter((p) => p.connected).length === 0;
                                  return (
                                    <button
                                      key={c.id}
                                      type="button"
                                      disabled={!canClickOnTv}
                                      onClick={() => {
                                        if (canClickOnTv) handleQuizAnswer('__studio__', c.id);
                                      }}
                                      className={`rounded-2xl border border-b-4 px-4 py-3 text-left flex items-center gap-3 shadow-lg transition ${
                                        optionColors[idx % 4]
                                      } ${canClickOnTv ? 'cursor-pointer active:translate-y-0.5' : 'cursor-default'}`}
                                    >
                                      <span className="w-8 h-8 rounded-xl bg-black/25 font-display text-sm font-black flex items-center justify-center shrink-0">
                                        {letters[idx] ?? idx + 1}
                                      </span>
                                      <div className="min-w-0">
                                        <div className="font-display text-sm sm:text-base font-black leading-tight truncate">
                                          {c.label}
                                        </div>
                                        {c.sublabel && (
                                          <div className="text-xs font-semibold opacity-85 truncate">{c.sublabel}</div>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                        <div className="min-h-[20px] text-[11px] text-white/45">
                          Schermo TV • Audio in onda esclusivamente dalla Regia ({directorCount > 0 ? 'connessa' : 'in attesa'})
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Outcome Notification Banner */}
                  {lastOutcome?.message && phase !== 'wrong_pause' && phase !== 'all_wrong' && (
                    <div
                      className={`rounded-2xl border px-4 py-3 text-center font-bold text-sm sm:text-base ${
                        lastOutcome.type === 'correct'
                          ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                          : lastOutcome.type === 'wrong' || lastOutcome.type === 'timeout'
                          ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                          : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      {lastOutcome.message}
                    </div>
                  )}

                  {/* Reaction Time & Photo-Finish Panel */}
                  {buzzTimings.length > 0 && (phase === 'buzzed' || phase === 'revealed') && (
                    <div className="rounded-2xl border border-cyan-400/35 bg-cyan-950/25 px-4 py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-cyan-300">
                          <Timer className="w-4 h-4" /> Tempo di Reazione
                        </div>
                        {buzzedReactionMs !== null && (
                          <div className="font-display text-lg sm:text-xl font-extrabold text-amber-300 tabular-nums">
                            ⚡ {buzzedReactionMs.toLocaleString('it-IT')} ms
                            <span className="text-xs font-sans font-semibold text-white/60 ml-1.5">
                              ({(buzzedReactionMs / 1000).toFixed(2).replace('.', ',')} s)
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {buzzTimings.map((entry, idx) => (
                          <div
                            key={entry.playerId}
                            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
                              entry.accepted
                                ? 'border-amber-400/60 bg-amber-500/20 text-amber-100 font-bold'
                                : 'border-white/15 bg-white/5 text-white/75'
                            }`}
                          >
                            <span className="font-display font-bold text-white/60">#{idx + 1}</span>
                            <PlayerAvatar avatar={entry.playerAvatar} name={entry.playerName} inline className="w-4 h-4" />
                            <span>{entry.playerName}</span>
                            <span className="font-display font-bold tabular-nums text-cyan-200">
                              {entry.deltaFromFirstMs === 0
                                ? `${entry.reactionMs.toLocaleString('it-IT')} ms`
                                : `+${entry.deltaFromFirstMs.toLocaleString('it-IT')} ms`}
                            </span>
                            {entry.pingMs !== undefined && (
                              <span className="text-[10px] text-white/45">(ping {entry.pingMs}ms)</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Host Judgment Bar when someone buzzed */}
                  {phase === 'buzzed' && controlMode === 'host' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <button
                        type="button"
                        onClick={() => handleJudgeCorrect()}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-5 py-3.5 font-extrabold text-base shadow-lg shadow-emerald-500/30 cursor-pointer transition"
                      >
                        <CheckCircle2 className="w-5 h-5" /> ESATTO! (+{basePoints * currentRound.pointsMultiplier}
                        {getActiveScoringModes(rules).some((m) => m !== 'standard' && m !== 'penalty') ? '+' : ''})
                        [Invio]
                      </button>
                      <button
                        type="button"
                        onClick={() => handleJudgeWrong(false)}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white px-5 py-3.5 font-extrabold text-base shadow-lg shadow-rose-500/30 cursor-pointer transition"
                      >
                        <XCircle className="w-5 h-5" /> ERRORE
                        {computeWrongPenalty(rules) > 0 ? ` (-${computeWrongPenalty(rules)})` : ''} [X]
                      </button>
                      <button
                        type="button"
                        onClick={handleUnlockBuzzers}
                        className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white/10 hover:bg-white/20 px-4 py-3.5 font-bold text-sm cursor-pointer transition"
                      >
                        <Unlock className="w-4 h-4" /> Annulla & Sblocca
                      </button>
                    </div>
                  )}

                  {/* Stage Round Navigation Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadClassicTrack(trackIndex - 1, false)}
                        className="p-2.5 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer transition"
                        title="Brano precedente [B / ←]"
                      >
                        <SkipBack className="w-5 h-5" />
                      </button>

                      <button
                        type="button"
                        onClick={handleRestartTrack}
                        className="p-2.5 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer transition"
                        title="Segnala riavvio brano alla Regia"
                      >
                        <RotateCcw className="w-4 h-4" />
                      </button>

                      <button
                        type="button"
                        onClick={() => loadClassicTrack(trackIndex + 1, false)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2.5 text-sm font-bold cursor-pointer transition"
                        title="Prossimo brano [N / →]"
                      >
                        Prossimo <span className="text-[11px] font-semibold text-white/60">[N / →]</span>{' '}
                        <SkipForward className="w-4 h-4" />
                      </button>

                      {directorPlaying ? (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 px-3 py-2 text-xs font-bold text-emerald-200">
                          <Pause className="w-3.5 h-3.5" /> Audio in onda sulla Regia
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-xs font-semibold text-white/65">
                          <Play className="w-3.5 h-3.5" /> Avvia/Pausa audio dalla Regia
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {phase !== 'revealed' && (
                        <button
                          type="button"
                          onClick={() => handleReveal()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 px-3.5 py-2.5 text-xs font-bold text-cyan-200 cursor-pointer transition"
                        >
                          <Eye className="w-4 h-4" /> Rivela [R]
                        </button>
                      )}

                      {lockedPlayerIds.length > 0 && (
                        <button
                          type="button"
                          onClick={handleUnlockBuzzers}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 px-3 py-2.5 text-xs font-semibold cursor-pointer transition"
                        >
                          <Unlock className="w-4 h-4" /> Sblocca tutti
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setShow7x30Modal(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-rose-600 hover:brightness-110 px-4 py-2.5 text-xs font-extrabold uppercase tracking-wider shadow-lg shadow-amber-500/25 cursor-pointer transition"
                      >
                        <Flame className="w-4 h-4" /> Finale 7x30
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* GUIDED MATCH CREATOR & WAITING LOBBY */}
          {phase === 'lobby' && (
            <div className="space-y-5">
              {/* 3-Step Studio Navigation Bar */}
              <div className="rounded-3xl border border-white/15 bg-gradient-to-r from-[#1a0d47]/95 via-[#25115c]/95 to-[#161042]/95 p-3 sm:p-4 shadow-2xl">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-between gap-2.5 sm:gap-3">
                  <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-stretch gap-1.5 sm:gap-2 flex-1 min-w-0">
                    {(
                      [
                        {
                          id: 'rules' as const,
                          num: 1,
                          title: 'Modalità & Regole',
                          shortTitle: 'Regole',
                          sub: `${getGameModeMeta(gameMode).emoji} ${getGameModeMeta(gameMode).label}`,
                          activeBg: 'bg-fuchsia-600 border-fuchsia-300 border-b-fuchsia-800 text-white shadow-lg shadow-fuchsia-600/30',
                          done: true,
                        },
                        {
                          id: 'playlist' as const,
                          num: 2,
                          title: 'Scaletta Brani',
                          shortTitle: 'Scaletta',
                          sub: tracks.length > 0 ? `${tracks.length} brani pronti` : 'Aggiungi canzoni',
                          activeBg: 'bg-cyan-500 border-cyan-200 border-b-cyan-800 text-slate-950 shadow-lg shadow-cyan-500/30',
                          done: tracks.length > 0,
                        },
                        {
                          id: 'waiting' as const,
                          num: 3,
                          title: "Sala d'Attesa",
                          shortTitle: 'Attesa',
                          sub: `PIN ${roomCode} • ${players.filter((p) => p.connected).length} giocatori`,
                          activeBg: 'bg-emerald-500 border-emerald-200 border-b-emerald-800 text-slate-950 shadow-lg shadow-emerald-500/30',
                          done: players.length > 0,
                        },
                      ] as const
                    ).map((step) => {
                      const active = lobbyStep === step.id;
                      return (
                        <button
                          key={step.id}
                          type="button"
                          onClick={() => setLobbyStep(step.id)}
                          className={`sm:flex-1 sm:min-w-[165px] rounded-2xl border border-b-4 px-2 py-2 sm:px-3.5 sm:py-2.5 text-left transition cursor-pointer flex flex-col sm:flex-row items-center sm:items-center gap-1 sm:gap-3 ${
                            active
                              ? step.activeBg
                              : 'border-white/15 border-b-black/40 bg-white/[0.05] hover:bg-white/[0.1] text-white'
                          }`}
                        >
                          <span
                            className={`w-6 h-6 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl font-display text-xs sm:text-sm font-black flex items-center justify-center shrink-0 ${
                              active
                                ? 'bg-black/25 text-current'
                                : step.done
                                ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                                : 'bg-white/10 text-white/75'
                            }`}
                          >
                            {!active && step.done && step.num !== 1 ? <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> : step.num}
                          </span>
                          <div className="min-w-0 text-center sm:text-left">
                            <div className="font-display text-[11px] sm:text-sm font-extrabold leading-tight truncate">
                              <span className="sm:hidden">{step.shortTitle}</span>
                              <span className="hidden sm:inline">{step.title}</span>
                            </div>
                            <div
                              className={`hidden sm:block text-[11px] font-semibold truncate mt-0.5 ${
                                active ? 'opacity-85' : 'text-white/60'
                              }`}
                            >
                              {step.sub}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    disabled={tracks.length === 0}
                    onClick={handleStartGame}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-2xl border-b-4 border-emerald-800 bg-emerald-500 hover:bg-emerald-400 active:translate-y-0.5 disabled:opacity-40 text-slate-950 px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-black uppercase tracking-wider shadow-lg shadow-emerald-500/25 cursor-pointer transition shrink-0"
                  >
                    <Play className="w-4 h-4 fill-current" /> AVVIA
                  </button>
                </div>
              </div>

              {/* STEP 1: MODE & RULES STUDIO */}
              {lobbyStep === 'rules' && (
                <div key="step-rules" className="animate-tab-enter space-y-5">
                  <div className="stage-card rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-fuchsia-200 mb-1.5">
                          <Sparkles className="w-3.5 h-3.5" /> Step 1 di 3 • Crea Partita SONGSHOT
                        </div>
                        <h1 className="font-display text-2xl sm:text-3xl font-black text-white">
                          Scegli come vuoi giocare!
                        </h1>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {QUICK_RULE_PRESETS.map((qp) => {
                          const activeScoring = getActiveScoringModes(rules);
                          const isSelected =
                            gameMode === qp.gameMode &&
                            globalPlaybackRate === qp.playbackRate &&
                            globalClipDuration === qp.clipDuration &&
                            basePoints === qp.basePoints &&
                            activeScoring.length === qp.scoringModes.length &&
                            qp.scoringModes.every((m) => activeScoring.includes(m));
                          return (
                            <button
                              key={qp.id}
                              type="button"
                              onClick={() => {
                                setGameMode(qp.gameMode);
                                setGlobalPlaybackRate(qp.playbackRate);
                                setGlobalClipDuration(qp.clipDuration);
                                setScoringModes(normalizeScoringModes(qp.scoringModes));
                                setBasePoints(qp.basePoints);
                                if (qp.gameMode === 'progressive') setProgressiveStepIndex(0);
                                if (qp.gameMode === 'roulette') setRouletteRoll(rollRouletteRound());
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-xl border border-b-2 px-3 py-1.5 text-xs font-extrabold cursor-pointer transition ${
                                isSelected
                                  ? 'border-amber-300 border-b-amber-600 bg-amber-400 text-slate-950 shadow'
                                  : 'border-white/15 border-b-black/40 bg-white/[0.06] text-white/85 hover:bg-white/12'
                              }`}
                            >
                              <span>{qp.emoji}</span>
                              <span>{qp.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 6 Clean Non-Redundant Modes (3×2 Grid) */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
                      {GAME_MODE_OPTIONS.map((opt, idx) => {
                        const active = gameMode === opt.id;
                        const modePalettes = [
                          {
                            idle: 'border-blue-400/35 border-b-blue-800/80 bg-blue-600/20 hover:bg-blue-600/30',
                            active: 'border-blue-300 border-b-blue-900 bg-blue-600 text-white shadow-xl shadow-blue-600/35 ring-2 ring-white/70',
                          },
                          {
                            idle: 'border-cyan-400/40 border-b-cyan-800/80 bg-cyan-600/20 hover:bg-cyan-600/30',
                            active: 'border-cyan-200 border-b-cyan-900 bg-cyan-500 text-slate-950 shadow-xl shadow-cyan-500/35 ring-2 ring-white/70',
                          },
                          {
                            idle: 'border-rose-400/40 border-b-rose-800/80 bg-rose-600/20 hover:bg-rose-600/30',
                            active: 'border-rose-200 border-b-rose-900 bg-rose-600 text-white shadow-xl shadow-rose-600/35 ring-2 ring-white/70',
                          },
                          {
                            idle: 'border-orange-400/40 border-b-orange-800/80 bg-orange-600/20 hover:bg-orange-600/30',
                            active: 'border-orange-200 border-b-orange-900 bg-orange-500 text-slate-950 shadow-xl shadow-orange-500/35 ring-2 ring-white/70',
                          },
                          {
                            idle: 'border-fuchsia-400/40 border-b-fuchsia-800/80 bg-fuchsia-600/20 hover:bg-fuchsia-600/30',
                            active: 'border-fuchsia-200 border-b-fuchsia-900 bg-fuchsia-600 text-white shadow-xl shadow-fuchsia-600/35 ring-2 ring-white/70',
                          },
                          {
                            idle: 'border-amber-400/40 border-b-amber-800/80 bg-amber-500/20 hover:bg-amber-500/30',
                            active: 'border-amber-200 border-b-amber-800 bg-amber-500 text-slate-950 shadow-xl shadow-amber-500/35 ring-2 ring-white/70',
                          },
                        ];
                        const pal = modePalettes[idx % modePalettes.length];
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setGameMode(opt.id);
                              setScoringModes(normalizeScoringModes(opt.suggestedScoringModes));
                              if (opt.id === 'progressive') setProgressiveStepIndex(0);
                              if (opt.id === 'roulette') setRouletteRoll(rollRouletteRound());
                            }}
                            className={`rounded-2xl border border-b-4 p-4 text-left transition cursor-pointer active:translate-y-0.5 flex flex-col justify-between min-h-[112px] ${
                              active ? pal.active : `${pal.idle} text-white`
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-2xl leading-none">{opt.emoji}</span>
                              <div className="flex items-center gap-1.5">
                                {opt.badgeText && (
                                  <span className="rounded-lg bg-black/30 px-2 py-0.5 text-[10px] font-mono font-extrabold">
                                    {opt.badgeText}
                                  </span>
                                )}
                                {active && (
                                  <span className="w-5 h-5 rounded-full bg-white text-slate-950 flex items-center justify-center shadow">
                                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="mt-2.5">
                              <div className="font-display text-base font-black leading-tight">{opt.label}</div>
                              <p
                                className={`text-xs mt-1 leading-snug ${
                                  active ? 'opacity-90 font-semibold' : 'text-white/70'
                                }`}
                              >
                                {opt.shortDesc}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {gameMode === 'custom' && (
                      <div className="rounded-2xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 text-xs text-amber-100 flex flex-wrap items-center justify-between gap-2.5">
                        <span>
                          <strong>🎛️ Partita Personalizzata:</strong> nello Step 2 imposti per ogni canzone la velocità
                          (<strong>0.5x–2x</strong>), la durata clip (<strong>5s–30s</strong>) e i punti (
                          <strong>1x, ⚡ x2, 🔥 x3</strong>).
                        </span>
                        {tracks.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setTracks((prev) => buildRandomCustomMix(prev))}
                            className="rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 px-3 py-1.5 text-[11px] font-black cursor-pointer transition shrink-0"
                          >
                            🎲 Distribuisci Mix Casuale
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Scoring, Control Mode, Global Speed/Duration & Audio Routing Card */}
                  <div className="stage-card rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 font-display text-lg font-extrabold text-white">
                        <Sliders className="w-5 h-5 text-cyan-400" /> Punteggi, Controllo & Audio Reveal
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="rounded-xl bg-emerald-500/15 border border-emerald-400/40 px-3 py-1 font-extrabold text-emerald-200 tabular-nums">
                          Esatta: +{scoringSim.minCorrect}
                          {scoringSim.maxCorrect > scoringSim.minCorrect ? ` → +${scoringSim.maxCorrect}` : ''} pt
                        </span>
                        {scoringSim.wrongPenalty > 0 && (
                          <span className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-3 py-1 font-extrabold text-rose-200 tabular-nums">
                            Errore: -{scoringSim.wrongPenalty} pt
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Row 1: Conduzione | Punti Base | Audio al Reveal */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
                          Conduzione
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setControlMode('host')}
                            className={`rounded-xl py-2 px-2 text-xs font-extrabold cursor-pointer transition ${
                              controlMode === 'host'
                                ? 'bg-fuchsia-600 text-white shadow'
                                : 'bg-white/6 text-white/65 hover:text-white'
                            }`}
                          >
                            🎤 Conduttore
                          </button>
                          <button
                            type="button"
                            onClick={() => setControlMode('auto')}
                            className={`rounded-xl py-2 px-2 text-xs font-extrabold cursor-pointer transition ${
                              controlMode === 'auto'
                                ? 'bg-cyan-500 text-slate-950 shadow'
                                : 'bg-white/6 text-white/65 hover:text-white'
                            }`}
                          >
                            🤖 Quiz Auto
                          </button>
                        </div>
                      </div>

                      <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
                          Punti Base per Round
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {[50, 100, 200].map((pts) => (
                            <button
                              key={pts}
                              type="button"
                              onClick={() => setBasePoints(pts)}
                              className={`rounded-xl py-2 text-xs font-black cursor-pointer transition ${
                                basePoints === pts
                                  ? 'bg-amber-400 text-slate-950 shadow'
                                  : 'bg-white/6 text-white/75 hover:bg-white/12'
                              }`}
                            >
                              {pts} pt
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
                        <div className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
                          Audio al Reveal
                        </div>
                        <button
                          type="button"
                          onClick={() => setPassAudioToTvOnReveal((v) => !v)}
                          className={`w-full rounded-xl py-2 px-3 text-xs font-extrabold flex items-center justify-between gap-2 cursor-pointer transition border ${
                            passAudioToTvOnReveal
                              ? 'border-cyan-400/60 bg-cyan-500/20 text-cyan-100'
                              : 'border-white/10 bg-white/6 text-white/75 hover:text-white'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <Tv className="w-4 h-4 text-cyan-300" />
                            Passa l&apos;audio alla TV al Reveal
                          </span>
                          <span
                            className={`rounded-md px-1.5 py-0.5 text-[10px] font-black ${
                              passAudioToTvOnReveal ? 'bg-cyan-400 text-slate-950' : 'bg-white/10 text-white/60'
                            }`}
                          >
                            {passAudioToTvOnReveal ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Row 2: Global Selectors — VELOCITÀ AUDIO & DURATA CLIP */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* VELOCITÀ AUDIO */}
                      <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
                            Velocità Audio
                          </span>
                          {(gameMode === 'roulette' || gameMode === 'custom') && (
                            <span className="rounded-md bg-fuchsia-500/20 border border-fuchsia-400/40 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                              {gameMode === 'roulette'
                                ? '🎲 Gestita a sorpresa per round'
                                : '🎛️ Sovrascrivibile per singolo brano'}
                            </span>
                          )}
                        </div>
                        <div
                          className={`grid grid-cols-4 gap-1.5 transition ${
                            gameMode === 'roulette' ? 'opacity-45 pointer-events-none' : ''
                          }`}
                        >
                          {GLOBAL_PLAYBACK_RATES.map((rate) => {
                            const selected = globalPlaybackRate === rate;
                            return (
                              <button
                                key={rate}
                                type="button"
                                disabled={gameMode === 'roulette'}
                                onClick={() => setGlobalPlaybackRate(rate)}
                                className={`rounded-xl py-2 text-xs font-black cursor-pointer transition ${
                                  selected
                                    ? rate < 1
                                      ? 'bg-violet-500 text-white shadow'
                                      : rate > 1
                                      ? 'bg-pink-500 text-white shadow'
                                      : 'bg-fuchsia-600 text-white shadow'
                                    : 'bg-white/6 text-white/75 hover:bg-white/12'
                                }`}
                              >
                                {rate}x
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* DURATA CLIP */}
                      <div className="rounded-2xl border border-white/10 bg-black/30 p-3 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="text-[11px] font-extrabold uppercase tracking-wider text-white/55">
                            Durata Clip
                          </span>
                          {gameMode === 'progressive' && (
                            <span className="rounded-md bg-cyan-500/20 border border-cyan-400/50 px-2 py-0.5 text-[10px] font-extrabold text-cyan-200">
                              📈 Gestita a step: 1s→15s
                            </span>
                          )}
                          {(gameMode === 'roulette' || gameMode === 'custom') && (
                            <span className="rounded-md bg-fuchsia-500/20 border border-fuchsia-400/40 px-2 py-0.5 text-[10px] font-bold text-fuchsia-200">
                              {gameMode === 'roulette'
                                ? '🎲 Gestita a sorpresa per round'
                                : '🎛️ Sovrascrivibile per singolo brano'}
                            </span>
                          )}
                        </div>
                        <div
                          className={`grid grid-cols-4 gap-1.5 transition ${
                            gameMode === 'progressive' || gameMode === 'roulette'
                              ? 'opacity-40 pointer-events-none'
                              : ''
                          }`}
                        >
                          {GLOBAL_CLIP_DURATIONS.map((dur) => {
                            const selected = globalClipDuration === dur;
                            const label = formatClipDurationLabel(dur);
                            return (
                              <button
                                key={label}
                                type="button"
                                disabled={gameMode === 'progressive' || gameMode === 'roulette'}
                                onClick={() => setGlobalClipDuration(dur)}
                                className={`rounded-xl py-2 text-xs font-black cursor-pointer transition ${
                                  selected
                                    ? 'bg-cyan-400 text-slate-950 shadow'
                                    : 'bg-white/6 text-white/75 hover:bg-white/12'
                                }`}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {(gameMode === 'roulette' || gameMode === 'custom') && (
                      <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-[11px] text-white/70">
                        {gameMode === 'roulette' ? (
                          <span>
                            🎲 In modalità <strong>Roulette (Caos)</strong> velocità, durata clip e moltiplicatore
                            vengono estratti automaticamente a sorpresa ad ogni round.
                          </span>
                        ) : (
                          <span>
                            🎛️ In modalità <strong>Personalizzata (Mix)</strong> i valori selezionati qui fungono da
                            base e possono essere personalizzati su ogni singolo brano nello Step 2.
                          </span>
                        )}
                      </div>
                    )}

                    {/* Combinable Scoring Modifier Cards */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-white/70">Modificatori Punteggio (combinabili):</span>
                        <span className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-bold text-cyan-200">
                          {formatScoringComboLabel(rules)}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                        {SCORING_MODE_OPTIONS.map((opt) => {
                          const active = getActiveScoringModes(rules).includes(opt.id);
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setScoringModes((prev) => toggleScoringModeInList(prev, opt.id))}
                              className={`rounded-2xl border border-b-4 p-3 text-left transition cursor-pointer ${
                                active
                                  ? 'border-cyan-300 border-b-cyan-700 bg-cyan-500/20 text-white shadow-lg shadow-cyan-500/15'
                                  : 'border-white/10 border-b-black/40 bg-white/[0.03] hover:bg-white/[0.07] text-white/85'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1.5 font-bold text-sm">
                                <span className="flex items-center gap-1.5">
                                  <span>{opt.emoji}</span>
                                  <span>{opt.label}</span>
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                                    active ? 'bg-cyan-400 text-slate-950' : 'bg-white/8 text-white/55'
                                  }`}
                                >
                                  {active ? '✓ Attivo' : opt.badgeText}
                                </span>
                              </div>
                              <p className="text-[11px] text-white/60 mt-1 leading-snug">{opt.shortDesc}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Step 1 Footer CTA */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setLobbyStep('waiting')}
                      className="inline-flex items-center gap-2 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/15 px-4 py-3 text-xs font-bold text-white/80 cursor-pointer transition"
                    >
                      <QrCode className="w-4 h-4 text-cyan-300" /> Vai diretto a Sala d&apos;Attesa (PIN {roomCode})
                    </button>
                    <button
                      type="button"
                      onClick={() => setLobbyStep('playlist')}
                      className="inline-flex items-center gap-2 rounded-2xl border-b-4 border-cyan-800 bg-gradient-to-r from-cyan-400 to-blue-500 hover:brightness-110 active:translate-y-0.5 text-slate-950 px-6 py-3.5 text-sm sm:text-base font-black shadow-xl shadow-cyan-500/25 cursor-pointer transition"
                    >
                      Avanti: Scaletta Brani ({tracks.length}) <ArrowRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 2: ROUND / PLAYLIST BUILDER */}
              {lobbyStep === 'playlist' && (
                <div key="step-playlist" className="animate-tab-enter space-y-4">
                  <div className="stage-card rounded-3xl p-5 sm:p-6 space-y-4">
                    <div>
                      <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-500/20 border border-cyan-400/40 px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-widest text-cyan-200 mb-1.5">
                        <ListMusic className="w-3.5 h-3.5" /> Step 2 di 3 • Round & Canzoni YouTube
                      </div>
                      <h2 className="font-display text-2xl font-black text-white">
                        Costruisci la Scaletta ({tracks.length} {tracks.length === 1 ? 'brano' : 'brani'})
                      </h2>
                      <p className="text-xs text-white/60 mt-0.5">
                        Cerca su YouTube, scegli dai Preset o dalle playlist Community. Imposta punto d&apos;inizio,
                        velocità (0.5x–2x), durata clip e punti x2/x3 per ogni round.
                      </p>
                    </div>

                    <PlaylistEditor
                      tracks={tracks}
                      currentTrackIndex={trackIndex}
                      onChange={setTracks}
                      onSelectTrack={(i) => setTrackIndex(i)}
                      account={account}
                      onRequestLogin={() => setShowAuthModal(true)}
                      defaultPlaybackRate={globalPlaybackRate}
                      isCustomMixMode={gameMode === 'custom'}
                      onEnableCustomMix={() => setGameMode('custom')}
                      defaultAutoCueStrategy={gameMode === 'chorus_rush' ? 'chorus' : 'skip_intro'}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setLobbyStep('rules')}
                      className="inline-flex items-center gap-2 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 px-5 py-3 text-sm font-bold text-white cursor-pointer transition"
                    >
                      <ArrowLeft className="w-4 h-4" /> Indietro: Modalità
                    </button>
                    <button
                      type="button"
                      onClick={() => setLobbyStep('waiting')}
                      className="inline-flex items-center gap-2 rounded-2xl border-b-4 border-emerald-800 bg-gradient-to-r from-emerald-400 to-teal-500 hover:brightness-110 active:translate-y-0.5 text-slate-950 px-6 py-3.5 text-sm sm:text-base font-black shadow-xl shadow-emerald-500/25 cursor-pointer transition"
                    >
                      Avanti: Apri Sala d&apos;Attesa (PIN {roomCode}) <ArrowRight className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              )}

              {/* STEP 3: LIVE WAITING ROOM */}
              {lobbyStep === 'waiting' && (
                <div key="step-waiting" className="animate-tab-enter space-y-5">
                  <div className="rounded-3xl border-2 border-cyan-400/45 bg-gradient-to-br from-[#1d0f52] via-[#2b1066] to-[#0f1d4d] p-5 sm:p-7 shadow-2xl">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
                      <div className="lg:col-span-7 space-y-4">
                        <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/50 px-3.5 py-1 text-xs font-black uppercase tracking-widest text-emerald-200">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                          Step 3 di 3 • Sala d&apos;Attesa Aperta
                        </div>

                        <div className="w-full sm:w-auto inline-flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-5 rounded-3xl bg-white text-slate-950 px-5 sm:px-6 py-4 shadow-2xl border-b-4 border-slate-300">
                          <div className="text-center sm:text-left">
                            <div className="text-[10px] sm:text-[11px] font-black uppercase tracking-[0.2em] text-slate-500">
                              CODICE STANZA (GAME PIN)
                            </div>
                            <div className="font-display text-4xl sm:text-6xl font-black tracking-[0.16em] sm:tracking-[0.22em] text-indigo-950 leading-none mt-1 select-all">
                              {roomCode}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(playerJoinUrl).catch(() => {});
                              setCopiedJoinLink(true);
                              window.setTimeout(() => setCopiedJoinLink(false), 2500);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-100 hover:bg-indigo-200 text-indigo-950 px-3 py-2 text-xs font-extrabold cursor-pointer transition shrink-0"
                          >
                            {copiedJoinLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                            {copiedJoinLink ? 'Link copiato!' : 'Copia link'}
                          </button>
                        </div>

                        <p className="text-sm text-white/80 leading-relaxed max-w-xl">
                          I concorrenti inquadrano il QR Code per collegare il proprio <strong>Buzzer</strong>. Il
                          conduttore apre la{' '}
                          <button
                            type="button"
                            onClick={() => setQrModal('director')}
                            className="underline font-extrabold text-amber-300 hover:text-amber-200 cursor-pointer"
                          >
                            Regia Audio (PIN {directorPin})
                          </button>{' '}
                          sul dispositivo collegato alle casse per avviare i brani YouTube ufficiali.
                        </p>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => setLobbyStep('rules')}
                            className="rounded-xl border border-fuchsia-400/45 bg-fuchsia-500/20 hover:bg-fuchsia-500/30 px-3 py-1.5 font-bold text-fuchsia-100 cursor-pointer transition"
                          >
                            {getGameModeMeta(gameMode).emoji} {getGameModeMeta(gameMode).label}
                          </button>
                          <button
                            type="button"
                            onClick={() => setLobbyStep('rules')}
                            className="rounded-xl border border-violet-400/45 bg-violet-500/15 hover:bg-violet-500/25 px-3 py-1.5 font-bold text-violet-100 cursor-pointer transition"
                          >
                            {gameMode === 'roulette'
                              ? '🎲 Velocità/Clip Casuali'
                              : `⚡ ${globalPlaybackRate}x • ${
                                  gameMode === 'progressive'
                                    ? '📈 1s→15s'
                                    : `⏱️ ${formatClipDurationLabel(globalClipDuration)}`
                                }`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setLobbyStep('rules')}
                            className="rounded-xl border border-cyan-400/45 bg-cyan-500/15 hover:bg-cyan-500/25 px-3 py-1.5 font-bold text-cyan-100 cursor-pointer transition"
                          >
                            🏆 {formatScoringComboLabel(rules)}
                          </button>
                          <button
                            type="button"
                            onClick={() => setLobbyStep('playlist')}
                            className={`rounded-xl border px-3 py-1.5 font-bold cursor-pointer transition ${
                              tracks.length > 0
                                ? 'border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200'
                                : 'border-rose-400/60 bg-rose-500/25 text-rose-100 animate-pulse'
                            }`}
                          >
                            🎵 {tracks.length} {tracks.length === 1 ? 'brano' : 'brani'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setQrModal('director')}
                            className={`rounded-xl border px-3 py-1.5 font-bold cursor-pointer transition ${
                              directorCount > 0
                                ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200'
                                : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                            }`}
                          >
                            🎙️ Regia Audio: {directorCount > 0 ? 'Connessa ✓' : `PIN ${directorPin}`}
                          </button>
                        </div>
                      </div>

                      <div className="lg:col-span-5 flex justify-center">
                        <QRBadge
                          url={playerJoinUrl}
                          label={`STANZA ${roomCode}`}
                          sublabel="Inquadra con la fotocamera per entrare"
                          size={196}
                          accent="cyan"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Animated Live Players Wall */}
                  <div className="stage-card rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span className="inline-flex items-center justify-center rounded-2xl bg-amber-400 text-slate-950 font-display text-xl font-black px-3.5 py-1.5 shadow">
                          {players.filter((p) => p.connected).length}
                        </span>
                        <div>
                          <h2 className="font-display text-xl font-black text-white">
                            Giocatori in Sala d&apos;Attesa
                          </h2>
                          <p className="text-xs text-white/60">
                            Appena qualcuno scansiona il QR compare qui in tempo reale!
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={tracks.length === 0}
                          onClick={() => setShow7x30Modal(true)}
                          className="inline-flex items-center gap-2 rounded-2xl border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 px-4 py-3 text-xs sm:text-sm font-extrabold text-amber-200 cursor-pointer transition"
                        >
                          <Flame className="w-4 h-4" /> Vai dritto al 7x30
                        </button>
                        <button
                          type="button"
                          disabled={tracks.length === 0}
                          onClick={handleStartGame}
                          className="inline-flex items-center gap-2.5 rounded-2xl border-b-4 border-emerald-800 bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 hover:brightness-110 active:translate-y-0.5 disabled:opacity-40 text-slate-950 px-7 py-3.5 text-base sm:text-lg font-black uppercase tracking-wider shadow-xl shadow-emerald-500/30 cursor-pointer transition"
                        >
                          <Play className="w-5 h-5 fill-current" /> INIZIA LA PARTITA!
                        </button>
                      </div>
                    </div>

                    {tracks.length === 0 && (
                      <div className="rounded-2xl border border-rose-400/50 bg-rose-500/15 px-4 py-3 text-xs sm:text-sm font-bold text-rose-100 flex flex-wrap items-center justify-between gap-2">
                        <span>⚠️ La scaletta è ancora vuota: aggiungi almeno un brano prima di avviare!</span>
                        <button
                          type="button"
                          onClick={() => setLobbyStep('playlist')}
                          className="rounded-xl bg-white text-slate-950 px-3.5 py-1.5 text-xs font-black cursor-pointer"
                        >
                          Aggiungi brani ora
                        </button>
                      </div>
                    )}

                    {players.length === 0 ? (
                      <div className="rounded-2xl border-2 border-dashed border-white/15 bg-black/25 py-10 px-4 text-center space-y-2">
                        <Users className="w-10 h-10 text-cyan-300/60 mx-auto animate-bounce" />
                        <div className="font-display text-lg font-bold text-white/85">
                          In attesa dei concorrenti...
                        </div>
                        <p className="text-xs text-white/55 max-w-md mx-auto">
                          Fai inquadrare il QR Code qui sopra oppure avvia comunque la partita per giocare dal vivo in
                          studio!
                        </p>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-3 pt-1">
                        {players.map((p) => (
                          <div
                            key={p.id}
                            className={`group inline-flex items-center gap-2.5 rounded-2xl border border-b-4 px-4 py-2.5 shadow-lg transition ${
                              p.connected
                                ? 'border-white/25 border-b-black/50 bg-white/12 hover:bg-white/18 text-white'
                                : 'border-white/10 border-b-black/40 bg-white/5 text-white/50 opacity-70'
                            }`}
                          >
                            <PlayerAvatar
                              avatar={p.avatar}
                              name={p.name}
                              color={p.color}
                              className="w-10 h-10 text-xl border-2 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-display text-base font-extrabold leading-tight break-words">
                                {p.name}
                              </div>
                              <div className="text-[10px] font-bold flex items-center gap-1 text-white/65">
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    p.connected ? 'bg-emerald-400' : 'bg-rose-400'
                                  }`}
                                />
                                {p.connected ? 'Pronto' : 'Disconnesso'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                peerRef.current?.kickPlayer(p.id);
                                setPlayers((prev) => prev.filter((x) => x.id !== p.id));
                              }}
                              className="ml-1 p-1 rounded-lg opacity-50 group-hover:opacity-100 hover:bg-rose-500/35 text-white/75 hover:text-rose-200 cursor-pointer transition"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Expandable Playlist Drawer during live game */}
          {phase !== 'lobby' && showPlaylistDrawer && (
            <div className="stage-card rounded-3xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold flex items-center gap-2">
                  <ListMusic className="w-5 h-5 text-fuchsia-400" /> Gestione Scaletta Live
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPlaylistDrawer(false)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <PlaylistEditor
                tracks={tracks}
                currentTrackIndex={trackIndex}
                onChange={setTracks}
                onSelectTrack={(i) => {
                  loadClassicTrack(i, false);
                  setShowPlaylistDrawer(false);
                }}
                account={account}
                onRequestLogin={() => setShowAuthModal(true)}
                defaultPlaybackRate={globalPlaybackRate}
                isCustomMixMode={gameMode === 'custom'}
                onEnableCustomMix={() => setGameMode('custom')}
                defaultAutoCueStrategy={gameMode === 'chorus_rush' ? 'chorus' : 'skip_intro'}
              />
            </div>
          )}
        </div>

        {/* Right Sidebar: Scoreboard & Live Players */}
        {phase !== 'lobby' && (!isGameFullscreen || showSidebarInFullscreen) && (
          <aside className="lg:col-span-4 xl:col-span-3 space-y-4 lg:sticky lg:top-[74px]">
            <div className="stage-card rounded-3xl p-4 sm:p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-bold uppercase tracking-wider flex items-center gap-2 text-amber-300">
                  <Users className="w-4 h-4" /> Classifica ({players.length})
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setDirectorPlaying(false);
                    setRevealSync(null);
                    setPhase('lobby');
                  }}
                  className="text-[11px] font-semibold text-white/60 hover:text-white underline cursor-pointer"
                >
                  Lobby
                </button>
              </div>
              <div className="lg:max-h-[calc(100dvh-16rem)] lg:overflow-y-auto lg:pr-1">
                <Scoreboard
                  players={players}
                  buzzedPlayerId={buzzedPlayerId}
                  lockedPlayerIds={lockedPlayerIds}
                  editable
                  compact
                  onAdjustScore={(pid, delta) =>
                    setPlayers((prev) =>
                      prev.map((p) => (p.id === pid ? { ...p, score: Math.max(0, p.score + delta) } : p))
                    )
                  }
                  onKick={(pid) => {
                    peerRef.current?.kickPlayer(pid);
                    setPlayers((prev) => prev.filter((p) => p.id !== pid));
                  }}
                />
              </div>
            </div>

            {!isGameFullscreen && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs text-white/65 space-y-2">
                <div className="font-bold text-white/90 flex items-center gap-1.5">
                  <Mic className="w-3.5 h-3.5 text-amber-400" /> Scorciatoie TV PC
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">Invio</kbd> Esatto / Avanti</div>
                  <div><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">X</kbd> Errore</div>
                  <div><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">N / →</kbd> Prossimo brano</div>
                  <div><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">B / ←</kbd> Precedente</div>
                  <div><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">R</kbd> Rivela brano</div>
                  <div><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">P</kbd> Passo (7x30)</div>
                  <div className="col-span-2"><kbd className="px-1.5 py-0.5 rounded bg-white/10 text-white">F</kbd> Schermo intero TV</div>
                </div>
              </div>
            )}
          </aside>
        )}
      </main>

      {/* QR Code Modal (Players or Director) */}
      {qrModal !== 'none' && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setQrModal('none')}
        >
          <div
            className="stage-card rounded-3xl p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto space-y-4 text-center relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setQrModal('none')}
              className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>

            {qrModal === 'players' ? (
              <>
                <h3 className="font-display text-2xl font-bold text-cyan-300">Entra come Giocatore</h3>
                <p className="text-xs text-white/70">
                  Inquadra il QR Code dal telefono oppure inserisci il codice stanza{' '}
                  <strong className="text-white">{roomCode}</strong>.
                </p>
                <div className="flex justify-center">
                  <QRBadge url={playerJoinUrl} label={`STANZA ${roomCode}`} size={220} accent="cyan" />
                </div>
              </>
            ) : (
              <>
                <h3 className="font-display text-2xl font-bold text-amber-300">Regia Audio SONGSHOT</h3>
                <p className="text-xs text-white/70">
                  Apri questo link sul <strong>dispositivo del conduttore collegato alle casse</strong>: riproduce il
                  player ufficiale YouTube visibile e comanda la TV senza spoiler.
                </p>
                <div className="inline-flex items-center gap-3 rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2 text-sm">
                  <span>Stanza: <strong>{roomCode}</strong></span>
                  <span>•</span>
                  <span>PIN Regia: <strong className="font-display text-amber-300 tracking-widest">{directorPin}</strong></span>
                </div>
                <div className="flex justify-center">
                  <QRBadge url={directorJoinUrl} label="ACCESSO RISERVATO REGIA" size={210} accent="amber" />
                </div>
                <a
                  href={directorJoinUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-xs py-2.5 transition"
                >
                  <ExternalLink className="w-4 h-4" /> Apri Regia in una nuova scheda di questo PC
                </a>
              </>
            )}
          </div>
        </div>
      )}

      {/* 7x30 Setup Modal */}
      {show7x30Modal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShow7x30Modal(false)}
        >
          <div
            className="stage-card rounded-3xl p-6 max-w-md w-full max-h-[90dvh] overflow-y-auto space-y-4 relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShow7x30Modal(false)}
              className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-amber-300 font-display text-2xl font-bold">
              <Flame className="w-6 h-6" /> Avvia la Finale 7x30
            </div>
            <p className="text-xs text-white/75">
              Verranno caricati 7 brani dalla scaletta. Seleziona il finalista che affronterà i 30 secondi:
            </p>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {players.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSetup7x30(p.id)}
                  className="w-full flex items-center justify-between rounded-xl border border-white/15 bg-white/5 hover:border-amber-400 hover:bg-amber-500/15 px-4 py-3 transition cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <PlayerAvatar
                      avatar={p.avatar}
                      name={p.name}
                      color={p.color}
                      className="w-9 h-9 text-xl border-2"
                    />
                    <span className="font-bold">{p.name}</span>
                  </div>
                  <span className="font-display text-amber-300 font-bold">{p.score} pt</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => handleSetup7x30('studio_guest')}
                className="w-full rounded-xl border border-dashed border-white/25 bg-white/[0.03] hover:bg-white/10 px-4 py-3 text-sm font-semibold text-white/80 cursor-pointer transition"
              >
                Gioca con Finalista in Studio (senza smartphone)
              </button>
            </div>
          </div>
        </div>
      )}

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
          onLoadPlaylist={(loadedTracks) => {
            setTracks(loadedTracks);
            setTrackIndex(0);
          }}
        />
      )}

      {(phase === 'wrong_pause' || phase === 'all_wrong') && (
        <WrongPopup
          variant={phase === 'all_wrong' ? 'all_wrong' : 'wrong'}
          info={wrongPopupInfo}
          revealedTrack={currentTrack ? { title: currentTrack.title, artist: currentTrack.artist } : null}
          onResume={handleResumeAfterWrong}
          onNextTrack={() => loadClassicTrack(trackIndex + 1, false)}
          onRevealVideo={() => handleReveal({ forceVideo: true })}
        />
      )}
    </div>
  );
}
