export type EmbedStatus = 'untested' | 'ok' | 'error';

export const SUPPORTED_PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2] as const;
export type PlaybackRate = (typeof SUPPORTED_PLAYBACK_RATES)[number];

export const GLOBAL_PLAYBACK_RATES = [0.5, 1, 1.5, 2] as const;
export type GlobalPlaybackRate = (typeof GLOBAL_PLAYBACK_RATES)[number];

export const GLOBAL_CLIP_DURATIONS = [5, 15, 30, null] as const;
export type GlobalClipDuration = (typeof GLOBAL_CLIP_DURATIONS)[number];

export const PROGRESSIVE_CLIP_STEPS = [1, 2, 4, 8, 15] as const;
export const PROGRESSIVE_SCORE_FACTORS = [1, 0.85, 0.7, 0.55, 0.4] as const;

/**
 * Lightweight track metadata ONLY (100% YouTube IFrame API compliant — zero audio files or streams stored).
 */
export interface Track {
  id: string;
  title: string;
  artist: string;
  /** Official 11-character YouTube video ID */
  youtubeId: string;
  youtubeUrl?: string;
  /** Start offset in seconds (startSeconds) */
  startTime: number;
  /** Optional round clip duration limit in seconds (auto-stops on Regia after PLAYING + durationSeconds) */
  durationSeconds?: number;
  /** Optional total YouTube video length in seconds (for timeline UI) */
  videoDurationSec?: number;
  /** Native YouTube IFrame API playback rate during guessing (always reset to 1 on REVEAL) */
  playbackRate?: PlaybackRate;
  /** Per-track points multiplier (1 = normal, 2 = Punti x2, 3 = Punti x3) */
  pointsMultiplier?: 1 | 2 | 3;
  /** Optional embed verification status (populated via onError 101/150 or oEmbed check) */
  embedStatus?: EmbedStatus;
  embedError?: string;
  /** Optional year or hint */
  year?: string;
}

export type ControlMode = 'host' | 'auto';
export type RoundType = 'classic' | '7x30';
export type GameModeId =
  | 'classic'
  | 'progressive'
  | 'one_shot'
  | 'chorus_rush'
  | 'roulette'
  | 'custom';
export type ScoringModeId =
  | 'standard'
  | 'penalty'
  | 'speed_bonus'
  | 'streak'
  | 'comeback'
  | 'first_try';

export interface RoomRules {
  gameMode: GameModeId;
  /** Primary scoring mode (kept for backward compatibility) */
  scoringMode: ScoringModeId;
  /** Active combinable scoring systems / modifiers */
  scoringModes: ScoringModeId[];
  basePoints: number;
  /** Global audio playback speed (0.5 | 1 | 1.5 | 2). Overridden per round/track in Roulette & Custom. */
  playbackRate: GlobalPlaybackRate;
  /** Global clip auto-stop duration in seconds (5 | 15 | 30 | null = Libera). Overridden in Progressive/Roulette/Custom. */
  clipDuration: GlobalClipDuration;
}

export type GamePhase =
  | 'lobby'
  | 'ready'       // Track loaded, waiting for Regia Play click
  | 'playing'     // Audio playing on Regia, buzzers open (ZERO YouTube iframe on TV/Players!)
  | 'buzzed'      // A player buzzed (Regia player paused), waiting for answer
  | 'wrong_pause' // A player answered wrong; waiting to resume
  | 'all_wrong'   // All players answered wrong; ready for reveal or next track
  | 'revealed'    // Answer revealed (TV mounts visible official YouTube player synced to Regia!)
  | '7x30_ready'  // Finalist selected, 7 tracks queued, waiting to start 30s
  | '7x30_active' // 30s timer running (audio exclusively from Regia)
  | '7x30_won'    // All 7 guessed within 30s!
  | '7x30_lost';  // Time expired before all 7 were guessed

export interface Player {
  id: string;
  name: string;
  color: string;
  avatar: string;
  score: number;
  connected: boolean;
  pingMs?: number;
}

export interface QuizChoice {
  id: string;
  label: string;
  sublabel?: string;
}

export interface Slot7x30 {
  trackId: string;
  youtubeId: string;
  startTime: number;
  title: string;
  artist: string;
  status: 'pending' | 'active' | 'guessed' | 'passed';
}

export interface BuzzTimingEntry {
  playerId: string;
  playerName: string;
  playerAvatar: string;
  playerColor: string;
  /** Milliseconds elapsed from round start/resume to buzz */
  reactionMs: number;
  /** Milliseconds behind the first player who buzzed (0 for winner) */
  deltaFromFirstMs: number;
  pingMs?: number;
  accepted: boolean;
}

/**
 * Reveal video synchronization payload sent from Regia -> TV ONLY when phase === 'revealed'.
 * TV mounts the official visible YouTube player muted (default) or with audio (if audioOnTv=true).
 */
export interface RevealSyncState {
  videoId: string;
  currentTime: number;
  /** Epoch ms when currentTime was sampled (used for latency compensation) */
  sentAt: number;
  /** False = Regia continues uninterrupted audio & TV is muted; True = Regia pauses & TV plays audio */
  audioOnTv: boolean;
  isPlaying: boolean;
  seq: number;
}

export interface RouletteRoll {
  playbackRate: GlobalPlaybackRate;
  durationSeconds?: number;
  pointsMultiplier: 1 | 2 | 3;
}

export interface ActiveRoundModifiers {
  playbackRate: PlaybackRate;
  durationSeconds?: number;
  pointsMultiplier: 1 | 2 | 3;
  /** Active step index (0..4) when gameMode === 'progressive' */
  progressiveStepIndex?: number;
  /** Score multiplier percentage (e.g. 1.0 -> 0.4) when gameMode === 'progressive' */
  progressiveScoreFactor?: number;
  /** True when modifiers were rolled dynamically by Roulette (Caos) */
  isRoulette?: boolean;
}

/** Public state broadcasted to TV & Player smartphones (NO YouTube IDs & NO spoilers before Reveal!) */
export interface PublicGameState {
  roomCode: string;
  controlMode: ControlMode;
  rules: RoomRules;
  activeRound?: ActiveRoundModifiers;
  roundType: RoundType;
  phase: GamePhase;
  players: Player[];
  playerStreaks: Record<string, number>;
  trackIndex: number;
  totalTracks: number;
  /** Reported live by Regia (sole audio source during guessing) */
  isAudioPlaying: boolean;
  isAudioBuffering: boolean;
  /** Whether a Regia device is currently connected to play audio */
  directorConnected: boolean;
  /** Current playback progress in seconds reported by Regia (for UI bar/timer only) */
  roundElapsedSec?: number;
  buzzedPlayerId: string | null;
  buzzedReactionMs: number | null;
  lockedPlayerIds: string[];
  answerDeadlineMs: number | null;
  blitzDeadlineMs: number | null;
  lastOutcome: {
    eventId?: string;
    type: 'correct' | 'wrong' | 'timeout' | 'reveal';
    playerId?: string;
    playerName?: string;
    pointsDelta?: number;
    reactionMs?: number;
    message?: string;
  } | null;
  /** Populated ONLY in phase === 'revealed' or 'all_wrong' */
  revealedTrack: {
    title: string;
    artist: string;
    youtubeId: string;
  } | null;
  /** Populated ONLY in phase === 'revealed' to mount the visible YouTube player on TV */
  revealSync?: RevealSyncState | null;
  /** Auto mode multiple-choice options */
  quizChoices: QuizChoice[] | null;
  /** 7x30 public progress (titles hidden until guessed or finished) */
  state7x30: {
    finalistId: string | null;
    finalistName: string | null;
    timeRemainingMs: number;
    isBuffering: boolean;
    currentSlotIndex: number;
    guessedCount: number;
    slots: Array<{
      status: Slot7x30['status'];
      revealedTitle?: string;
      revealedArtist?: string;
    }>;
  } | null;
}

/** Secret extra info sent ONLY to authenticated Director/Regia devices */
export interface DirectorSecretState {
  currentTrack: {
    id: string;
    title: string;
    artist: string;
    startTime: number;
    youtubeId: string;
    durationSeconds?: number;
    videoDurationSec?: number;
    playbackRate?: PlaybackRate;
    pointsMultiplier?: 1 | 2 | 3;
    embedStatus?: EmbedStatus;
    embedError?: string;
  } | null;
  upcomingTracks: Array<{
    index: number;
    id: string;
    title: string;
    artist: string;
    startTime: number;
    youtubeId: string;
    durationSeconds?: number;
    videoDurationSec?: number;
    playbackRate?: PlaybackRate;
    pointsMultiplier?: 1 | 2 | 3;
    embedStatus?: EmbedStatus;
    embedError?: string;
  }>;
  slots7x30Secret: Slot7x30[] | null;
  isAudioPlaying: boolean;
  isAudioBuffering: boolean;
  showVideoOnReveal: boolean;
  /** Toggle: when true, Regia pauses at Reveal and transfers audio playback to the TV */
  passAudioToTvOnReveal: boolean;
  sfxMuted: boolean;
  /** Incremented when TV/Host requests Regia to restart or seek */
  directorCommandSeq: number;
  buzzedReactionMs: number | null;
  buzzTimings: BuzzTimingEntry[];
}
