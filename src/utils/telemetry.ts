import type { ControlMode, GamePhase } from '../types/game';
import { DEFAULT_OWNER_ADMIN, verifyAdminAccountCredentials } from './accounts';
import {
  checkRateLimit,
  clearRateLimit,
  hashPasswordStrong,
  recordRateLimitFailure,
  verifyPasswordStrong,
} from './cryptoSecurity';

const TELEMETRY_KEY = 'sarabanda_admin_telemetry_v1';
const ADMIN_HASH_KEY = 'sarabanda_admin_pass_hash_v1';
const ADMIN_AUTH_SESSION_KEY = 'sarabanda_admin_unlocked_v1';
const ADMIN_RESET_VERSION_KEY = 'songuess_admin_reset_v2';
const ADMIN_SESSION_TTL_MS = 30 * 60 * 1000; // 30-minute idle session timeout
const ADMIN_CLOSE_CMD_KEY = 'sarabanda_admin_close_cmd_v1';
const STALE_ROOM_MS = 45 * 1000;
const MAX_ROOMS_LOG = 150;
const MAX_EVENTS_LOG = 400;

/**
 * PBKDF2-SHA256 hash of the freshly provisioned Owner Admin password.
 */
const INITIAL_ADMIN_PBKDF2_HASH = DEFAULT_OWNER_ADMIN.passwordHash;

function ensureAdminResetV2(): void {
  try {
    if (localStorage.getItem(ADMIN_RESET_VERSION_KEY) === '2') return;
    localStorage.removeItem(ADMIN_HASH_KEY);
    sessionStorage.removeItem(ADMIN_AUTH_SESSION_KEY);
    localStorage.setItem(ADMIN_RESET_VERSION_KEY, '2');
  } catch {
    // ignore
  }
}

export type RoomLifecycleStatus = 'waiting' | 'playing' | 'closed';

export interface TelemetryRoomRecord {
  id: string;
  roomCode: string;
  status: RoomLifecycleStatus;
  phase: GamePhase;
  controlMode: ControlMode;
  createdAt: number;
  lastHeartbeatAt: number;
  closedAt?: number;
  closedReason?: 'manual' | 'inactivity' | 'stale' | 'admin';
  connectedPlayers: number;
  totalPlayersJoined: number;
  tracksCount: number;
  roundsPlayed: number;
  correctAnswers: number;
  wrongAnswers: number;
  played7x30: number;
  won7x30: number;
  hostUsername?: string;
}

export interface TelemetryEvent {
  id: string;
  at: number;
  type:
    | 'room_created'
    | 'game_started'
    | 'player_joined'
    | 'buzz'
    | 'correct'
    | 'wrong'
    | '7x30_started'
    | '7x30_won'
    | '7x30_lost'
    | 'room_closed_manual'
    | 'room_closed_inactivity'
    | 'room_closed_admin'
    | 'youtube_search';
  sessionId?: string;
  roomCode?: string;
  detail: string;
}

export interface DailyActivityBucket {
  day: string; // YYYY-MM-DD
  rooms: number;
  rounds: number;
  buzzes: number;
}

export interface TelemetryStore {
  totals: {
    roomsCreated: number;
    roomsClosedInactivity: number;
    totalPlayerJoins: number;
    totalBuzzes: number;
    totalCorrect: number;
    totalWrong: number;
    total7x30Played: number;
    total7x30Won: number;
    totalYouTubeSearches: number;
    reactionSumMs: number;
    reactionSamples: number;
    fastestReactionMs: number | null;
    fastestReactionPlayer: string | null;
    hostModeRooms: number;
    autoModeRooms: number;
  };
  rooms: TelemetryRoomRecord[];
  events: TelemetryEvent[];
  daily: DailyActivityBucket[];
  updatedAt: number;
}

const DEFAULT_STORE: TelemetryStore = {
  totals: {
    roomsCreated: 0,
    roomsClosedInactivity: 0,
    totalPlayerJoins: 0,
    totalBuzzes: 0,
    totalCorrect: 0,
    totalWrong: 0,
    total7x30Played: 0,
    total7x30Won: 0,
    totalYouTubeSearches: 0,
    reactionSumMs: 0,
    reactionSamples: 0,
    fastestReactionMs: null,
    fastestReactionPlayer: null,
    hostModeRooms: 0,
    autoModeRooms: 0,
  },
  rooms: [],
  events: [],
  daily: [],
  updatedAt: Date.now(),
};

const listeners = new Set<() => void>();
const adminCloseListeners = new Set<(cmd: { sessionId?: string; roomCode: string; reason: string }) => void>();
let broadcastChannel: BroadcastChannel | null = null;

try {
  if (typeof BroadcastChannel !== 'undefined') {
    broadcastChannel = new BroadcastChannel('sarabanda_telemetry_v1');
    broadcastChannel.onmessage = (event) => {
      const data = event.data as { type?: string; sessionId?: string; roomCode?: string; reason?: string } | null;
      if (data?.type === 'admin_close_room' && data.roomCode) {
        const cmd = {
          sessionId: data.sessionId,
          roomCode: data.roomCode,
          reason: data.reason || "La stanza è stata chiusa dall'amministratore.",
        };
        adminCloseListeners.forEach((fn) => fn(cmd));
      }
      listeners.forEach((fn) => fn());
    };
  }
} catch {
  // ignore unsupported BroadcastChannel
}

function notify() {
  listeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
  try {
    broadcastChannel?.postMessage({ type: 'updated', at: Date.now() });
  } catch {
    // ignore
  }
}

export function subscribeTelemetry(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === TELEMETRY_KEY) listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function todayKey(ts = Date.now()): string {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function readStore(): TelemetryStore {
  try {
    const raw = localStorage.getItem(TELEMETRY_KEY);
    if (!raw) return structuredClone(DEFAULT_STORE);
    const parsed = JSON.parse(raw) as Partial<TelemetryStore>;
    return {
      totals: { ...DEFAULT_STORE.totals, ...(parsed.totals || {}) },
      rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      daily: Array.isArray(parsed.daily) ? parsed.daily : [],
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return structuredClone(DEFAULT_STORE);
  }
}

function writeStore(store: TelemetryStore): void {
  store.updatedAt = Date.now();
  try {
    localStorage.setItem(TELEMETRY_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
  notify();
}

function getOrCreateDailyBucket(store: TelemetryStore, day = todayKey()): DailyActivityBucket {
  let bucket = store.daily.find((d) => d.day === day);
  if (!bucket) {
    bucket = { day, rooms: 0, rounds: 0, buzzes: 0 };
    store.daily.push(bucket);
    store.daily = store.daily.slice(-30);
  }
  return bucket;
}

function pushEvent(store: TelemetryStore, ev: Omit<TelemetryEvent, 'id' | 'at'>) {
  store.events.unshift({
    id: `te_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    ...ev,
  });
  if (store.events.length > MAX_EVENTS_LOG) {
    store.events = store.events.slice(0, MAX_EVENTS_LOG);
  }
}

/** Returns store with stale rooms (heartbeat > 45s old) cleanly normalized to closed */
export function getTelemetrySnapshot(): TelemetryStore {
  const store = readStore();
  const now = Date.now();
  let changed = false;
  for (const r of store.rooms) {
    if (r.status !== 'closed' && now - r.lastHeartbeatAt > STALE_ROOM_MS) {
      r.status = 'closed';
      r.closedAt = r.lastHeartbeatAt;
      r.closedReason = r.closedReason ?? 'stale';
      changed = true;
    }
  }
  if (changed) {
    writeStore(store);
  }
  return store;
}

export function telemetryRegisterRoom(params: {
  sessionId: string;
  roomCode: string;
  controlMode: ControlMode;
  tracksCount: number;
  hostUsername?: string;
}): void {
  const store = readStore();
  const existing = store.rooms.find((r) => r.id === params.sessionId);
  const now = Date.now();

  if (existing) {
    existing.roomCode = params.roomCode;
    existing.lastHeartbeatAt = now;
    existing.tracksCount = params.tracksCount;
    existing.controlMode = params.controlMode;
    if (existing.status === 'closed') existing.status = 'waiting';
  } else {
    store.totals.roomsCreated += 1;
    if (params.controlMode === 'auto') store.totals.autoModeRooms += 1;
    else store.totals.hostModeRooms += 1;

    const bucket = getOrCreateDailyBucket(store);
    bucket.rooms += 1;

    store.rooms.unshift({
      id: params.sessionId,
      roomCode: params.roomCode,
      status: 'waiting',
      phase: 'lobby',
      controlMode: params.controlMode,
      createdAt: now,
      lastHeartbeatAt: now,
      connectedPlayers: 0,
      totalPlayersJoined: 0,
      tracksCount: params.tracksCount,
      roundsPlayed: 0,
      correctAnswers: 0,
      wrongAnswers: 0,
      played7x30: 0,
      won7x30: 0,
      hostUsername: params.hostUsername,
    });
    if (store.rooms.length > MAX_ROOMS_LOG) {
      store.rooms = store.rooms.slice(0, MAX_ROOMS_LOG);
    }

    pushEvent(store, {
      type: 'room_created',
      sessionId: params.sessionId,
      roomCode: params.roomCode,
      detail: `Stanza ${params.roomCode} aperta (${params.tracksCount} brani${params.hostUsername ? ` • @${params.hostUsername}` : ''})`,
    });
  }

  writeStore(store);
}

export function telemetryHeartbeatRoom(params: {
  sessionId: string;
  roomCode: string;
  phase: GamePhase;
  controlMode: ControlMode;
  connectedPlayers: number;
  totalPlayers: number;
  tracksCount: number;
}): void {
  const store = readStore();
  const room = store.rooms.find((r) => r.id === params.sessionId);
  if (!room) return;
  const prevStatus = room.status;
  const nextStatus: RoomLifecycleStatus = params.phase === 'lobby' ? 'waiting' : 'playing';
  room.roomCode = params.roomCode;
  room.status = nextStatus;
  room.phase = params.phase;
  room.controlMode = params.controlMode;
  room.connectedPlayers = params.connectedPlayers;
  room.totalPlayersJoined = Math.max(room.totalPlayersJoined, params.totalPlayers);
  room.tracksCount = params.tracksCount;
  room.lastHeartbeatAt = Date.now();
  room.closedAt = undefined;
  room.closedReason = undefined;

  if (prevStatus === 'waiting' && nextStatus === 'playing') {
    pushEvent(store, {
      type: 'game_started',
      sessionId: params.sessionId,
      roomCode: params.roomCode,
      detail: `Partita avviata in stanza ${params.roomCode} (${params.connectedPlayers} giocatori)`,
    });
  }
  writeStore(store);
}

export function telemetryCloseRoom(sessionId: string, reason: 'manual' | 'inactivity' | 'admin'): void {
  const store = readStore();
  const room = store.rooms.find((r) => r.id === sessionId);
  if (!room || room.status === 'closed') return;
  room.status = 'closed';
  room.connectedPlayers = 0;
  room.closedAt = Date.now();
  room.closedReason = reason;
  if (reason === 'inactivity') {
    store.totals.roomsClosedInactivity += 1;
  }
  pushEvent(store, {
    type:
      reason === 'inactivity'
        ? 'room_closed_inactivity'
        : reason === 'admin'
        ? 'room_closed_admin'
        : 'room_closed_manual',
    sessionId,
    roomCode: room.roomCode,
    detail:
      reason === 'inactivity'
        ? `Stanza ${room.roomCode} chiusa automaticamente per inattività`
        : reason === 'admin'
        ? `Stanza ${room.roomCode} chiusa forzatamente dall'Admin`
        : `Stanza ${room.roomCode} chiusa dall'Host`,
  });
  writeStore(store);
}

/** Force-closes an active room from the Admin Console (updates telemetry + broadcasts cross-tab close command) */
export function telemetryAdminCloseRoom(sessionId: string, roomCode: string): void {
  const cleanCode = roomCode.trim().toUpperCase();
  const reason = "La stanza è stata chiusa dall'amministratore.";
  const store = readStore();
  const room = store.rooms.find((r) => r.id === sessionId) ?? store.rooms.find((r) => r.roomCode === cleanCode && r.status !== 'closed');
  if (room && room.status !== 'closed') {
    room.status = 'closed';
    room.connectedPlayers = 0;
    room.closedAt = Date.now();
    room.closedReason = 'admin';
  }
  pushEvent(store, {
    type: 'room_closed_admin',
    sessionId: room?.id ?? sessionId,
    roomCode: cleanCode,
    detail: `Stanza ${cleanCode} chiusa forzatamente dall'Admin`,
  });
  writeStore(store);

  const cmd = {
    type: 'admin_close_room',
    sessionId: room?.id ?? sessionId,
    roomCode: cleanCode,
    reason,
    at: Date.now(),
  };
  try {
    broadcastChannel?.postMessage(cmd);
  } catch {
    // ignore
  }
  try {
    localStorage.setItem(ADMIN_CLOSE_CMD_KEY, JSON.stringify(cmd));
  } catch {
    // ignore
  }
  adminCloseListeners.forEach((fn) => fn(cmd));
}

/** Subscribes an active Host room to cross-tab Admin force-close commands */
export function subscribeAdminCloseCommand(
  sessionId: string,
  roomCode: string,
  onForceClose: (reason: string) => void
): () => void {
  const cleanCode = roomCode.trim().toUpperCase();
  const handleCmd = (cmd: { sessionId?: string; roomCode: string; reason: string }) => {
    if (cmd.sessionId === sessionId || cmd.roomCode.trim().toUpperCase() === cleanCode) {
      onForceClose(cmd.reason || "La stanza è stata chiusa dall'amministratore.");
    }
  };
  adminCloseListeners.add(handleCmd);

  const onStorage = (e: StorageEvent) => {
    if (e.key !== ADMIN_CLOSE_CMD_KEY || !e.newValue) return;
    try {
      const parsed = JSON.parse(e.newValue) as { sessionId?: string; roomCode?: string; reason?: string };
      if (parsed?.roomCode) {
        handleCmd({
          sessionId: parsed.sessionId,
          roomCode: parsed.roomCode,
          reason: parsed.reason || "La stanza è stata chiusa dall'amministratore.",
        });
      }
    } catch {
      // ignore
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    adminCloseListeners.delete(handleCmd);
    window.removeEventListener('storage', onStorage);
  };
}

/** Filters events belonging to a specific room record (supports both sessionId and legacy roomCode-only logs) */
export function getEventsForRoom(store: TelemetryStore, room: TelemetryRoomRecord): TelemetryEvent[] {
  const cleanCode = room.roomCode.trim().toUpperCase();
  return store.events.filter((ev) => {
    if (ev.sessionId) return ev.sessionId === room.id;
    return ev.roomCode?.trim().toUpperCase() === cleanCode;
  });
}

/** Deletes all event logs without resetting aggregate totals or room list */
export function telemetryClearAllEvents(): void {
  const store = readStore();
  store.events = [];
  writeStore(store);
}

/** Deletes all event logs belonging to a specific room */
export function telemetryClearRoomEvents(sessionId: string, roomCode: string): void {
  const cleanCode = roomCode.trim().toUpperCase();
  const store = readStore();
  store.events = store.events.filter((ev) => {
    if (ev.sessionId) return ev.sessionId !== sessionId;
    return ev.roomCode?.trim().toUpperCase() !== cleanCode;
  });
  writeStore(store);
}

/** Deletes a single event log entry */
export function telemetryDeleteEvent(eventId: string): void {
  const store = readStore();
  store.events = store.events.filter((ev) => ev.id !== eventId);
  writeStore(store);
}

/** Removes a closed room record from the room registry */
export function telemetryDeleteClosedRoom(sessionId: string): void {
  const store = readStore();
  store.rooms = store.rooms.filter((r) => !(r.id === sessionId && r.status === 'closed'));
  writeStore(store);
}

export function telemetryRecordPlayerJoin(sessionId: string, roomCode: string, playerName: string): void {
  const store = readStore();
  store.totals.totalPlayerJoins += 1;
  const room = store.rooms.find((r) => r.id === sessionId);
  if (room) {
    room.totalPlayersJoined += 1;
    room.lastHeartbeatAt = Date.now();
  }
  pushEvent(store, {
    type: 'player_joined',
    sessionId,
    roomCode,
    detail: `${playerName} è entrato in stanza ${roomCode}`,
  });
  writeStore(store);
}

export function telemetryRecordBuzz(sessionId: string, roomCode: string, playerName: string, reactionMs: number): void {
  const store = readStore();
  store.totals.totalBuzzes += 1;
  if (Number.isFinite(reactionMs) && reactionMs >= 0 && reactionMs < 120000) {
    store.totals.reactionSumMs += reactionMs;
    store.totals.reactionSamples += 1;
    if (store.totals.fastestReactionMs === null || reactionMs < store.totals.fastestReactionMs) {
      store.totals.fastestReactionMs = reactionMs;
      store.totals.fastestReactionPlayer = playerName;
    }
  }
  const bucket = getOrCreateDailyBucket(store);
  bucket.buzzes += 1;

  const room = store.rooms.find((r) => r.id === sessionId);
  if (room) room.lastHeartbeatAt = Date.now();

  pushEvent(store, {
    type: 'buzz',
    sessionId,
    roomCode,
    detail: `${playerName} si è prenotato in ${reactionMs.toLocaleString('it-IT')} ms`,
  });
  writeStore(store);
}

export function telemetryRecordOutcome(
  sessionId: string,
  roomCode: string,
  correct: boolean,
  playerName?: string
): void {
  const store = readStore();
  if (correct) store.totals.totalCorrect += 1;
  else store.totals.totalWrong += 1;

  const bucket = getOrCreateDailyBucket(store);
  bucket.rounds += 1;

  const room = store.rooms.find((r) => r.id === sessionId);
  if (room) {
    room.roundsPlayed += 1;
    if (correct) room.correctAnswers += 1;
    else room.wrongAnswers += 1;
    room.lastHeartbeatAt = Date.now();
  }

  pushEvent(store, {
    type: correct ? 'correct' : 'wrong',
    sessionId,
    roomCode,
    detail: correct
      ? `${playerName || 'Concorrente'} ha indovinato il brano`
      : `${playerName || 'Concorrente'} ha sbagliato`,
  });
  writeStore(store);
}

export function telemetryRecord7x30(
  sessionId: string,
  roomCode: string,
  stage: 'started' | 'won' | 'lost',
  finalistName: string,
  guessedCount?: number
): void {
  const store = readStore();
  const room = store.rooms.find((r) => r.id === sessionId);
  if (stage === 'started') {
    store.totals.total7x30Played += 1;
    if (room) room.played7x30 += 1;
    pushEvent(store, {
      type: '7x30_started',
      sessionId,
      roomCode,
      detail: `Finale 7x30 avviata per ${finalistName}`,
    });
  } else if (stage === 'won') {
    store.totals.total7x30Won += 1;
    if (room) room.won7x30 += 1;
    pushEvent(store, {
      type: '7x30_won',
      sessionId,
      roomCode,
      detail: `${finalistName} ha VINTO il 7x30 (7/7)!`,
    });
  } else {
    pushEvent(store, {
      type: '7x30_lost',
      sessionId,
      roomCode,
      detail: `7x30 terminato per ${finalistName} (${guessedCount ?? 0}/7)`,
    });
  }
  writeStore(store);
}

export function telemetryRecordYouTubeSearch(query: string): void {
  const store = readStore();
  store.totals.totalYouTubeSearches += 1;
  pushEvent(store, {
    type: 'youtube_search',
    detail: `Ricerca YouTube: "${query.slice(0, 48)}"`,
  });
  writeStore(store);
}

export function resetTelemetryStore(): void {
  writeStore(structuredClone(DEFAULT_STORE));
}

// === ADMIN AUTH HELPERS (PBKDF2-SHA256 + Rate Limit + Session TTL) ===

export function isAdminSessionUnlocked(): boolean {
  ensureAdminResetV2();
  try {
    const raw = sessionStorage.getItem(ADMIN_AUTH_SESSION_KEY);
    if (!raw) return false;
    const exp = Number(raw);
    if (!Number.isFinite(exp) || exp < Date.now()) {
      sessionStorage.removeItem(ADMIN_AUTH_SESSION_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function lockAdminSession(): void {
  try {
    sessionStorage.removeItem(ADMIN_AUTH_SESSION_KEY);
  } catch {
    // ignore
  }
}

export async function verifyAdminPassword(
  inputPassword: string,
  adminIdentifier?: string
): Promise<boolean> {
  ensureAdminResetV2();
  const rlScope = 'admin_console_auth';
  const rl = checkRateLimit(rlScope);
  if (!rl.allowed) {
    throw new Error(`Troppi tentativi falliti. Riprova tra ${rl.waitSec} secondi.`);
  }

  let ok = false;
  let needsUpgrade = false;

  // 1. If username or email is provided, validate against Admin user accounts first
  if (adminIdentifier && adminIdentifier.trim()) {
    const adminProfile = await verifyAdminAccountCredentials(adminIdentifier, inputPassword);
    if (adminProfile) {
      ok = true;
    }
  }

  // 2. Also validate against the master Admin Console password hash (supports password-only or matching master password)
  if (!ok && (!adminIdentifier || !adminIdentifier.trim())) {
    let storedHash = '';
    try {
      storedHash = localStorage.getItem(ADMIN_HASH_KEY) || '';
    } catch {
      // ignore
    }
    const expectedHash = storedHash || INITIAL_ADMIN_PBKDF2_HASH;
    const res = await verifyPasswordStrong(inputPassword.trim(), expectedHash);
    ok = res.ok;
    needsUpgrade = res.needsUpgrade;
  }

  if (!ok) {
    const { lockedSec } = recordRateLimitFailure(rlScope, 5, 60);
    if (lockedSec > 0) {
      throw new Error(`Accesso bloccato per ${lockedSec} secondi dopo troppi tentativi errati.`);
    }
    return false;
  }

  clearRateLimit(rlScope);
  if (needsUpgrade) {
    try {
      const upgraded = await hashPasswordStrong(inputPassword.trim());
      localStorage.setItem(ADMIN_HASH_KEY, upgraded);
    } catch {
      // ignore
    }
  }

  try {
    sessionStorage.setItem(ADMIN_AUTH_SESSION_KEY, String(Date.now() + ADMIN_SESSION_TTL_MS));
  } catch {
    // ignore
  }
  return true;
}

export async function updateAdminPassword(newPassword: string): Promise<void> {
  if (newPassword.trim().length < 6) {
    throw new Error('La nuova password Admin deve avere almeno 6 caratteri.');
  }
  const hash = await hashPasswordStrong(newPassword.trim());
  try {
    localStorage.setItem(ADMIN_HASH_KEY, hash);
  } catch {
    // ignore
  }
}
