import type {
  ControlMode,
  GameModeId,
  GamePhase,
  GlobalClipDuration,
  GlobalPlaybackRate,
  Player,
  ScoringModeId,
  Slot7x30,
} from '../types/game';

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

const PLAYER_ID_KEY = 'sarabanda_player_id_v1';
const PLAYER_SESSION_KEY = 'sarabanda_player_session_v1';
const DIRECTOR_SESSION_KEY = 'sarabanda_director_session_v1';
const HOST_SESSION_KEY = 'sarabanda_host_session_v1';

export interface SavedPlayerSession {
  role: 'player';
  roomCode: string;
  playerId: string;
  name: string;
  avatar: string;
  lastScore?: number;
  updatedAt: number;
}

export interface SavedDirectorSession {
  role: 'director';
  roomCode: string;
  pin: string;
  updatedAt: number;
}

export interface SavedHostSession {
  role: 'host';
  roomCode: string;
  directorPin: string;
  players: Player[];
  trackIndex: number;
  controlMode: ControlMode;
  gameMode?: GameModeId;
  scoringMode?: ScoringModeId;
  scoringModes?: ScoringModeId[];
  basePoints?: number;
  playbackRate?: GlobalPlaybackRate;
  clipDuration?: GlobalClipDuration;
  phase: GamePhase;
  lockedPlayerIds: string[];
  finalistId: string | null;
  finalistName: string;
  slots7x30: Slot7x30[];
  currentSlot7x30: number;
  time7x30Ms: number;
  showVideoOnReveal: boolean;
  passAudioToTvOnReveal?: boolean;
  updatedAt: number;
}

export type AnySavedSession = SavedPlayerSession | SavedDirectorSession | SavedHostSession;

function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore quota / private mode errors
  }
}

function safeRemoveItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

function isFresh(updatedAt: unknown): boolean {
  return typeof updatedAt === 'number' && Number.isFinite(updatedAt) && Date.now() - updatedAt <= SESSION_TTL_MS;
}

export function getOrCreatePersistentPlayerId(): string {
  const existing = safeGetItem(PLAYER_ID_KEY);
  if (existing && existing.trim().length > 0) return existing;
  // Migrate from legacy sessionStorage if present
  try {
    const legacy = sessionStorage.getItem('sarabanda_player_id');
    if (legacy && legacy.trim().length > 0) {
      safeSetItem(PLAYER_ID_KEY, legacy);
      return legacy;
    }
  } catch {
    // ignore
  }
  const id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  safeSetItem(PLAYER_ID_KEY, id);
  return id;
}

export function setPersistentPlayerId(playerId: string): void {
  if (!playerId) return;
  safeSetItem(PLAYER_ID_KEY, playerId);
}

// === PLAYER SESSION ===

export function savePlayerSession(session: Omit<SavedPlayerSession, 'role' | 'updatedAt'>): void {
  const payload: SavedPlayerSession = {
    role: 'player',
    roomCode: session.roomCode.trim().toUpperCase(),
    playerId: session.playerId,
    name: session.name.trim(),
    avatar: session.avatar,
    lastScore: session.lastScore,
    updatedAt: Date.now(),
  };
  safeSetItem(PLAYER_SESSION_KEY, JSON.stringify(payload));
}

export function loadPlayerSession(): SavedPlayerSession | null {
  const raw = safeGetItem(PLAYER_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedPlayerSession>;
    if (
      parsed &&
      parsed.role === 'player' &&
      typeof parsed.roomCode === 'string' &&
      parsed.roomCode.length > 0 &&
      typeof parsed.playerId === 'string' &&
      typeof parsed.name === 'string' &&
      parsed.name.length > 0 &&
      isFresh(parsed.updatedAt)
    ) {
      return {
        role: 'player',
        roomCode: parsed.roomCode.toUpperCase(),
        playerId: parsed.playerId,
        name: parsed.name,
        avatar: typeof parsed.avatar === 'string' ? parsed.avatar : '🎤',
        lastScore: typeof parsed.lastScore === 'number' ? parsed.lastScore : undefined,
        updatedAt: parsed.updatedAt as number,
      };
    }
  } catch {
    // ignore malformed json
  }
  safeRemoveItem(PLAYER_SESSION_KEY);
  return null;
}

export function clearPlayerSession(): void {
  safeRemoveItem(PLAYER_SESSION_KEY);
}

// === DIRECTOR SESSION ===

export function saveDirectorSession(session: Omit<SavedDirectorSession, 'role' | 'updatedAt'>): void {
  const payload: SavedDirectorSession = {
    role: 'director',
    roomCode: session.roomCode.trim().toUpperCase(),
    pin: session.pin.trim(),
    updatedAt: Date.now(),
  };
  safeSetItem(DIRECTOR_SESSION_KEY, JSON.stringify(payload));
}

export function loadDirectorSession(): SavedDirectorSession | null {
  const raw = safeGetItem(DIRECTOR_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedDirectorSession>;
    if (
      parsed &&
      parsed.role === 'director' &&
      typeof parsed.roomCode === 'string' &&
      parsed.roomCode.length > 0 &&
      typeof parsed.pin === 'string' &&
      parsed.pin.length >= 4 &&
      isFresh(parsed.updatedAt)
    ) {
      return {
        role: 'director',
        roomCode: parsed.roomCode.toUpperCase(),
        pin: parsed.pin,
        updatedAt: parsed.updatedAt as number,
      };
    }
  } catch {
    // ignore
  }
  safeRemoveItem(DIRECTOR_SESSION_KEY);
  return null;
}

export function clearDirectorSession(): void {
  safeRemoveItem(DIRECTOR_SESSION_KEY);
}

// === HOST SESSION ===

export function saveHostSession(session: Omit<SavedHostSession, 'role' | 'updatedAt'>): void {
  const payload: SavedHostSession = {
    role: 'host',
    ...session,
    roomCode: session.roomCode.trim().toUpperCase(),
    // Persist players cleanly without volatile ping values
    players: session.players.map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      avatar: p.avatar,
      score: p.score,
      connected: false,
    })),
    updatedAt: Date.now(),
  };
  safeSetItem(HOST_SESSION_KEY, JSON.stringify(payload));
}

export function loadHostSession(): SavedHostSession | null {
  const raw = safeGetItem(HOST_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedHostSession>;
    if (
      parsed &&
      parsed.role === 'host' &&
      typeof parsed.roomCode === 'string' &&
      parsed.roomCode.length > 0 &&
      typeof parsed.directorPin === 'string' &&
      parsed.directorPin.length >= 4 &&
      Array.isArray(parsed.players) &&
      isFresh(parsed.updatedAt)
    ) {
      // Restore active transient phases into safe paused equivalents
      let restoredPhase: GamePhase = parsed.phase || 'lobby';
      if (
        restoredPhase === 'playing' ||
        restoredPhase === 'buzzed' ||
        restoredPhase === 'wrong_pause' ||
        restoredPhase === 'all_wrong'
      ) {
        restoredPhase = 'ready';
      } else if (restoredPhase === '7x30_active') {
        restoredPhase = '7x30_ready';
      }

      return {
        role: 'host',
        roomCode: parsed.roomCode.toUpperCase(),
        directorPin: parsed.directorPin,
        players: parsed.players.map((p) => ({ ...p, connected: false, pingMs: undefined })),
        trackIndex: typeof parsed.trackIndex === 'number' && parsed.trackIndex >= 0 ? parsed.trackIndex : 0,
        controlMode: parsed.controlMode === 'auto' ? 'auto' : 'host',
        gameMode:
          parsed.gameMode &&
          ['classic', 'progressive', 'one_shot', 'chorus_rush', 'roulette', 'custom'].includes(parsed.gameMode)
            ? parsed.gameMode
            : 'classic',
        scoringMode:
          parsed.scoringMode &&
          ['standard', 'penalty', 'speed_bonus', 'streak', 'comeback', 'first_try'].includes(parsed.scoringMode)
            ? parsed.scoringMode
            : 'standard',
        scoringModes: Array.isArray(parsed.scoringModes) ? parsed.scoringModes : undefined,
        basePoints: typeof parsed.basePoints === 'number' && parsed.basePoints >= 25 ? parsed.basePoints : 100,
        playbackRate:
          parsed.playbackRate && [0.5, 1, 1.5, 2].includes(parsed.playbackRate) ? parsed.playbackRate : 1,
        clipDuration:
          parsed.clipDuration === null || parsed.clipDuration === 5 || parsed.clipDuration === 15 || parsed.clipDuration === 30
            ? parsed.clipDuration
            : 15,
        phase: restoredPhase,
        lockedPlayerIds: Array.isArray(parsed.lockedPlayerIds) ? parsed.lockedPlayerIds : [],
        finalistId: typeof parsed.finalistId === 'string' ? parsed.finalistId : null,
        finalistName: typeof parsed.finalistName === 'string' ? parsed.finalistName : 'Finalista',
        slots7x30: Array.isArray(parsed.slots7x30) ? parsed.slots7x30 : [],
        currentSlot7x30: typeof parsed.currentSlot7x30 === 'number' ? parsed.currentSlot7x30 : 0,
        time7x30Ms: typeof parsed.time7x30Ms === 'number' ? parsed.time7x30Ms : 30000,
        showVideoOnReveal: parsed.showVideoOnReveal !== false,
        passAudioToTvOnReveal: Boolean(parsed.passAudioToTvOnReveal),
        updatedAt: parsed.updatedAt as number,
      };
    }
  } catch {
    // ignore
  }
  safeRemoveItem(HOST_SESSION_KEY);
  return null;
}

export function clearHostSession(): void {
  safeRemoveItem(HOST_SESSION_KEY);
}

/** Returns all currently resumable sessions, most recent first */
export function getResumableSessions(): AnySavedSession[] {
  const list: AnySavedSession[] = [];
  const host = loadHostSession();
  const player = loadPlayerSession();
  const director = loadDirectorSession();
  if (host) list.push(host);
  if (player) list.push(player);
  if (director) list.push(director);
  return list.sort((a, b) => b.updatedAt - a.updatedAt);
}

