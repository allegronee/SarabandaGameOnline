export type TrackSource = 'youtube' | 'local';

export type EmbedStatus = 'untested' | 'testing' | 'ok' | 'error';

export type TrackPlayStyle = 'normal' | 'instrumental' | 'reverse';

export interface Track {
  id: string;
  title: string;
  artist: string;
  source: TrackSource;
  /** For YouTube tracks */
  youtubeId?: string;
  youtubeUrl?: string;
  /** For local audio tracks (ObjectURL, valid for current browser session) */
  localUrl?: string;
  fileName?: string;
  /** Start offset in seconds */
  startTime: number;
  /** Optional known duration in seconds (used for smart auto start-time) */
  durationSec?: number;
  /** Optional embed verification state for YouTube */
  embedStatus?: EmbedStatus;
  embedError?: string;
  /** Per-track playback style (used in Custom Mix mode or as explicit per-track override) */
  playStyle?: TrackPlayStyle;
  /** Per-track points multiplier (1 = normal, 2 = Punti x2, 3 = Punti x3) */
  pointsMultiplier?: 1 | 2 | 3;
  /** Auto-extracted instrumental/karaoke YouTube ID for Modalità Strumentale */
  instrumentalYoutubeId?: string;
  /** Auto-extraction status for Modalità Strumentale */
  instrumentalStatus?: 'idle' | 'searching' | 'ready' | 'dsp' | 'unavailable';
  /** Auto-extracted reversed YouTube ID for Modalità Reverse */
  reverseYoutubeId?: string;
  /** Auto-extraction status for Modalità Reverse */
  reverseStatus?: 'idle' | 'searching' | 'ready' | 'pcm' | 'step';
  /** Optional custom year or hint */
  year?: string;
}

export type ControlMode = 'host' | 'auto';
export type RoundType = 'classic' | '7x30';
export type GameModeId =
  | 'classic'
  | 'custom'
  | 'instrumental'
  | 'reverse'
  | 'speed'
  | 'hardcore'
  | 'blitz'
  | 'flash'
  | 'one_shot'
  | 'chorus_rush';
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
  blitzSeconds: number;
}

export type GamePhase =
  | 'lobby'
  | 'ready'       // Track loaded, waiting for Play
  | 'playing'     // Audio playing, buzzers open
  | 'buzzed'      // A player buzzed, waiting for answer (or auto-mode choice)
  | 'wrong_pause' // A player answered wrong; cartoon popup shown, waiting to resume
  | 'all_wrong'   // All players answered wrong; cartoon popup shown, ready for next track
  | 'revealed'    // Answer revealed (show title/artist/YouTube video)
  | '7x30_ready'  // Finalist selected, 7 tracks queued, waiting to start 30s
  | '7x30_active' // 30s timer running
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
  title: string;
  artist: string;
  status: 'pending' | 'active' | 'guessed' | 'passed';
}

export interface BuzzTimingEntry {
  playerId: string;
  playerName: string;
  playerAvatar: string;
  playerColor: string;
  /** Milliseconds elapsed from actual audio start (or resume) to buzz */
  reactionMs: number;
  /** Milliseconds behind the first player who buzzed (0 for the winner) */
  deltaFromFirstMs: number;
  pingMs?: number;
  accepted: boolean;
}

/** Spoiler-free audio sync state so Modalità View players can hear the song on their own device */
export interface PlaybackSyncState {
  trackId: string;
  source: TrackSource;
  /** YouTube ID only (NEVER title/artist!) for hidden synchronized audio playback */
  youtubeId?: string;
  startTime: number;
  /** Known track duration in seconds (if available from player/metadata) */
  durationSec?: number;
  /** Playback position in seconds when this update was emitted */
  positionSec: number;
  isPlaying: boolean;
  /** Increments on explicit track load, restart, or live seek */
  seq: number;
}

export interface ActiveRoundModifiers {
  playStyle: TrackPlayStyle;
  pointsMultiplier: 1 | 2 | 3;
}

/** Public state broadcasted to smartphones (NO SPOILERS while playing!) */
export interface PublicGameState {
  roomCode: string;
  controlMode: ControlMode;
  rules: RoomRules;
  /** Effective playback style & multiplier for the current track (no spoilers!) */
  activeRound?: ActiveRoundModifiers;
  roundType: RoundType;
  phase: GamePhase;
  players: Player[];
  playerStreaks: Record<string, number>;
  trackIndex: number;
  totalTracks: number;
  isAudioPlaying: boolean;
  isAudioBuffering: boolean;
  /** Synchronized audio state for Modalità View (zero spoilers) */
  playbackSync?: PlaybackSyncState | null;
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
  /** Only populated in phase === 'revealed' or 'all_wrong' */
  revealedTrack: {
    title: string;
    artist: string;
    source: TrackSource;
    youtubeId?: string;
  } | null;
  /** Auto mode multiple-choice options sent when buzzed or active in 7x30 */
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
    source: TrackSource;
    startTime: number;
    youtubeId?: string;
    durationSec?: number;
    playStyle?: TrackPlayStyle;
    pointsMultiplier?: 1 | 2 | 3;
    instrumentalStatus?: Track['instrumentalStatus'];
    reverseStatus?: Track['reverseStatus'];
  } | null;
  upcomingTracks: Array<{
    index: number;
    id: string;
    title: string;
    artist: string;
    source: TrackSource;
    startTime: number;
    youtubeId?: string;
    durationSec?: number;
    playStyle?: TrackPlayStyle;
    pointsMultiplier?: 1 | 2 | 3;
  }>;
  slots7x30Secret: Slot7x30[] | null;
  isAudioPlaying: boolean;
  isAudioBuffering: boolean;
  showVideoOnReveal: boolean;
  showTitlesOnHost: boolean;
  volume: number;
  sfxMuted: boolean;
  /** Reaction time in ms of the currently buzzed player */
  buzzedReactionMs: number | null;
  /** Ordered buzz timings for the current turn (photo-finish in ms) */
  buzzTimings: BuzzTimingEntry[];
}
