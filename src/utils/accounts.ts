import type { Track } from '../types/game';
import { setPersistentPlayerId } from './session';
import {
  checkRateLimit,
  clearRateLimit,
  hashPasswordStrong,
  isValidYouTubeId,
  recordRateLimitFailure,
  sanitizeAvatarInput,
  sanitizeDisplayText,
  verifyPasswordStrong,
} from './cryptoSecurity';

const ACCOUNTS_KEY = 'sarabanda_accounts_v1';
const ACTIVE_ACCOUNT_KEY = 'sarabanda_active_account_v1';
const MAX_HISTORY_ITEMS = 30;

export interface SavedUserPlaylist {
  id: string;
  name: string;
  tracks: Track[];
  updatedAt: number;
}

export interface MatchHistoryEntry {
  id: string;
  date: number;
  roomCode: string;
  role: 'player' | 'host';
  score: number;
  correctCount: number;
  wrongCount: number;
  bestReactionMs: number | null;
  won7x30?: boolean;
  rank?: number;
  totalPlayers?: number;
}

export interface UserStats {
  gamesPlayed: number;
  totalScore: number;
  bestScore: number;
  correctAnswers: number;
  wrongAnswers: number;
  fastestReactionMs: number | null;
  played7x30: number;
  won7x30: number;
  currentStreak: number;
  bestStreak: number;
  xp: number;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  passwordHash: string;
  createdAt: number;
  lastLoginAt: number;
  stats: UserStats;
  savedPlaylists: SavedUserPlaylist[];
  history: MatchHistoryEntry[];
}

export interface UserBadge {
  id: string;
  icon: string;
  label: string;
  description: string;
  unlocked: boolean;
}

export interface LevelInfo {
  level: number;
  title: string;
  currentXp: number;
  nextLevelXp: number;
  progressPct: number;
}

const DEFAULT_STATS: UserStats = {
  gamesPlayed: 0,
  totalScore: 0,
  bestScore: 0,
  correctAnswers: 0,
  wrongAnswers: 0,
  fastestReactionMs: null,
  played7x30: 0,
  won7x30: 0,
  currentStreak: 0,
  bestStreak: 0,
  xp: 0,
};

const LEVEL_TITLES: Array<{ minLevel: number; title: string }> = [
  { minLevel: 12, title: 'Leggenda Musicale' },
  { minLevel: 9, title: 'Leggenda del 7x30' },
  { minLevel: 7, title: 'Maestro del Buzzer' },
  { minLevel: 5, title: 'Campione di Puntata' },
  { minLevel: 3, title: 'Cacciatore di Note' },
  { minLevel: 2, title: 'Orecchio Fino' },
  { minLevel: 1, title: 'Ospite in Studio' },
];

export function computeLevelInfo(xp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  const level = Math.floor(Math.sqrt(safeXp / 100)) + 1;
  const prevThreshold = Math.pow(level - 1, 2) * 100;
  const nextThreshold = Math.pow(level, 2) * 100;
  const span = Math.max(1, nextThreshold - prevThreshold);
  const progressPct = Math.min(100, Math.max(0, Math.round(((safeXp - prevThreshold) / span) * 100)));
  const title = LEVEL_TITLES.find((t) => level >= t.minLevel)?.title || 'Ospite in Studio';
  return {
    level,
    title,
    currentXp: safeXp,
    nextLevelXp: nextThreshold,
    progressPct,
  };
}

export function computeUserBadges(profile: UserProfile): UserBadge[] {
  const s = profile.stats;
  return [
    {
      id: 'first_note',
      icon: '🎵',
      label: 'Prima Nota',
      description: 'Indovina almeno 1 canzone',
      unlocked: s.correctAnswers >= 1,
    },
    {
      id: 'lightning',
      icon: '⚡',
      label: 'Riflessi Fulminei',
      description: 'Prenotazione vincente sotto i 1.500 ms',
      unlocked: s.fastestReactionMs !== null && s.fastestReactionMs < 1500,
    },
    {
      id: 'streak_3',
      icon: '🔥',
      label: 'Serie Vincente',
      description: '3 risposte esatte consecutive',
      unlocked: s.bestStreak >= 3,
    },
    {
      id: 'score_1000',
      icon: '🏆',
      label: 'Mille Punti',
      description: 'Raggiungi 1.000 punti totali in carriera',
      unlocked: s.totalScore >= 1000,
    },
    {
      id: 'king_7x30',
      icon: '👑',
      label: 'Re del 7x30',
      description: 'Vinci almeno una finale 7x30',
      unlocked: s.won7x30 >= 1,
    },
    {
      id: 'dj_playlist',
      icon: '📻',
      label: 'DJ di Studio',
      description: 'Salva almeno una scaletta nel profilo',
      unlocked: profile.savedPlaylists.length >= 1,
    },
  ];
}

// === CRYPTO / STORAGE HELPERS (PBKDF2-SHA256 120k iterations) ===

function readAccounts(): UserProfile[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((u): u is UserProfile => Boolean(u && typeof u.id === 'string' && typeof u.username === 'string'))
      .map((u) => ({
        ...u,
        stats: { ...DEFAULT_STATS, ...(u.stats || {}) },
        savedPlaylists: Array.isArray(u.savedPlaylists) ? u.savedPlaylists : [],
        history: Array.isArray(u.history) ? u.history : [],
      }));
  } catch {
    return [];
  }
}

function writeAccounts(accounts: UserProfile[]): void {
  try {
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
  } catch {
    // ignore storage quota errors
  }
  notifyAccountListeners();
}

const accountListeners = new Set<() => void>();

export function subscribeAccountChanges(listener: () => void): () => void {
  accountListeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === ACCOUNTS_KEY || e.key === ACTIVE_ACCOUNT_KEY) {
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    accountListeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

function notifyAccountListeners() {
  accountListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
}

function sanitizeTracksForStorage(tracks: Track[]): Track[] {
  return tracks
    .filter((t) => t.source === 'youtube' && isValidYouTubeId(t.youtubeId))
    .slice(0, 120)
    .map((t) => ({
      id: sanitizeDisplayText(t.id, 40, `tr_${Date.now().toString(36)}`),
      title: sanitizeDisplayText(t.title, 120, 'Senza titolo'),
      artist: sanitizeDisplayText(t.artist, 80, 'Artista'),
      source: 'youtube' as const,
      youtubeId: t.youtubeId,
      youtubeUrl: `https://www.youtube.com/watch?v=${t.youtubeId}`,
      startTime: Math.max(0, Math.min(3600, Math.round(Number(t.startTime) || 0))),
      playStyle:
        t.playStyle === 'instrumental' || t.playStyle === 'reverse' ? t.playStyle : undefined,
      pointsMultiplier:
        t.pointsMultiplier === 2 || t.pointsMultiplier === 3 ? t.pointsMultiplier : undefined,
      embedStatus: t.embedStatus,
    }));
}

// === AUTH API ===

export function listAccountSummaries(): Array<{
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  level: number;
  totalScore: number;
}> {
  return readAccounts()
    .sort((a, b) => b.lastLoginAt - a.lastLoginAt)
    .map((u) => ({
      id: u.id,
      username: u.username,
      displayName: u.displayName,
      avatar: u.avatar,
      level: computeLevelInfo(u.stats.xp).level,
      totalScore: u.stats.totalScore,
    }));
}

export function getActiveAccount(): UserProfile | null {
  try {
    const id = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
    if (!id) return null;
    return readAccounts().find((u) => u.id === id) ?? null;
  } catch {
    return null;
  }
}

export async function registerAccount(input: {
  username: string;
  password: string;
  displayName?: string;
  avatar?: string;
}): Promise<UserProfile> {
  const cleanUsername = input.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24);
  if (cleanUsername.length < 3) {
    throw new Error('Lo username deve avere almeno 3 caratteri (lettere, numeri, . _ -).');
  }
  if (input.password.trim().length < 6) {
    throw new Error('La password deve avere almeno 6 caratteri per proteggere il tuo profilo.');
  }

  const accounts = readAccounts();
  if (accounts.some((u) => u.username.toLowerCase() === cleanUsername)) {
    throw new Error(`Lo username "@${cleanUsername}" esiste già su questo dispositivo. Accedi oppure scegline un altro.`);
  }

  const id = `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const passwordHash = await hashPasswordStrong(input.password.trim());
  const now = Date.now();
  const displayName = sanitizeDisplayText(input.displayName || input.username, 18, cleanUsername);

  const profile: UserProfile = {
    id,
    username: cleanUsername,
    displayName,
    avatar: sanitizeAvatarInput(input.avatar, '🎤'),
    passwordHash,
    createdAt: now,
    lastLoginAt: now,
    stats: { ...DEFAULT_STATS },
    savedPlaylists: [],
    history: [],
  };

  accounts.push(profile);
  try {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, profile.id);
  } catch {
    // ignore
  }
  setPersistentPlayerId(profile.id);
  writeAccounts(accounts);
  return profile;
}

export async function loginAccount(username: string, password: string): Promise<UserProfile> {
  const cleanUsername = username.trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9._-]/g, '');
  const rlScope = `login_${cleanUsername || 'anon'}`;
  const rl = checkRateLimit(rlScope);
  if (!rl.allowed) {
    throw new Error(`Troppi tentativi falliti. Riprova tra ${rl.waitSec} secondi.`);
  }

  const accounts = readAccounts();
  const found = accounts.find((u) => u.username.toLowerCase() === cleanUsername);
  if (!found) {
    recordRateLimitFailure(rlScope, 5, 45);
    throw new Error('Credenziali non valide o account non presente su questo dispositivo.');
  }
  const { ok, needsUpgrade } = await verifyPasswordStrong(
    password.trim(),
    found.passwordHash,
    `${found.id}::sarabanda::`
  );
  if (!ok) {
    const { lockedSec } = recordRateLimitFailure(rlScope, 5, 45);
    if (lockedSec > 0) {
      throw new Error(`Troppi tentativi errati: accesso temporaneamente bloccato per ${lockedSec}s.`);
    }
    throw new Error('Password / PIN errati.');
  }

  clearRateLimit(rlScope);
  if (needsUpgrade) {
    found.passwordHash = await hashPasswordStrong(password.trim());
  }
  found.lastLoginAt = Date.now();
  try {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, found.id);
  } catch {
    // ignore
  }
  setPersistentPlayerId(found.id);
  writeAccounts(accounts);
  return found;
}

export async function changeActiveAccountPassword(currentPassword: string, newPassword: string): Promise<void> {
  const active = getActiveAccount();
  if (!active) throw new Error('Nessun account attivo.');
  if (newPassword.trim().length < 6) {
    throw new Error('La nuova password deve avere almeno 6 caratteri.');
  }
  const { ok } = await verifyPasswordStrong(
    currentPassword.trim(),
    active.passwordHash,
    `${active.id}::sarabanda::`
  );
  if (!ok) throw new Error('Password attuale errata.');
  const nextHash = await hashPasswordStrong(newPassword.trim());
  mutateActiveAccount((p) => {
    p.passwordHash = nextHash;
  });
}

export function logoutAccount(): void {
  try {
    localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
  } catch {
    // ignore
  }
  notifyAccountListeners();
}

export function updateActiveAccountProfile(patch: { displayName?: string; avatar?: string }): UserProfile | null {
  const active = getActiveAccount();
  if (!active) return null;
  const accounts = readAccounts();
  const idx = accounts.findIndex((u) => u.id === active.id);
  if (idx < 0) return null;

  const next: UserProfile = {
    ...accounts[idx],
    displayName: patch.displayName
      ? sanitizeDisplayText(patch.displayName, 18, accounts[idx].displayName)
      : accounts[idx].displayName,
    avatar: patch.avatar ? sanitizeAvatarInput(patch.avatar, accounts[idx].avatar) : accounts[idx].avatar,
  };
  accounts[idx] = next;
  writeAccounts(accounts);
  return next;
}

// === PROGRESS & STATS RECORDING ===

function mutateActiveAccount(mutator: (profile: UserProfile) => void): UserProfile | null {
  const active = getActiveAccount();
  if (!active) return null;
  const accounts = readAccounts();
  const idx = accounts.findIndex((u) => u.id === active.id);
  if (idx < 0) return null;
  mutator(accounts[idx]);
  writeAccounts(accounts);
  return accounts[idx];
}

function getOrCreateMatchEntry(
  profile: UserProfile,
  roomCode: string,
  role: 'player' | 'host'
): MatchHistoryEntry {
  const cleanRoom = roomCode.trim().toUpperCase();
  const recentCutoff = Date.now() - 1000 * 60 * 60 * 4; // same room within 4h = same match
  let entry = profile.history.find(
    (h) => h.roomCode === cleanRoom && h.role === role && h.date >= recentCutoff
  );
  if (!entry) {
    entry = {
      id: `m_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      date: Date.now(),
      roomCode: cleanRoom,
      role,
      score: 0,
      correctCount: 0,
      wrongCount: 0,
      bestReactionMs: null,
    };
    profile.history = [entry, ...profile.history].slice(0, MAX_HISTORY_ITEMS);
    profile.stats.gamesPlayed += 1;
  } else {
    entry.date = Date.now();
  }
  return entry;
}

export function recordPlayerRoundOutcome(params: {
  roomCode: string;
  type: 'correct' | 'wrong' | 'timeout';
  pointsDelta?: number;
  reactionMs?: number;
  currentScore: number;
  rank?: number;
  totalPlayers?: number;
}): { xpEarned: number; isNewReactionRecord: boolean } | null {
  let xpEarned = 0;
  let isNewReactionRecord = false;

  const updated = mutateActiveAccount((profile) => {
    const entry = getOrCreateMatchEntry(profile, params.roomCode, 'player');
    entry.score = Math.max(entry.score, params.currentScore);
    if (params.rank !== undefined) entry.rank = params.rank;
    if (params.totalPlayers !== undefined) entry.totalPlayers = params.totalPlayers;

    if (params.type === 'correct') {
      const pts = Math.max(0, params.pointsDelta ?? 100);
      profile.stats.correctAnswers += 1;
      profile.stats.totalScore += pts;
      profile.stats.bestScore = Math.max(profile.stats.bestScore, params.currentScore);
      profile.stats.currentStreak += 1;
      profile.stats.bestStreak = Math.max(profile.stats.bestStreak, profile.stats.currentStreak);
      entry.correctCount += 1;

      xpEarned = 50;
      if (typeof params.reactionMs === 'number' && Number.isFinite(params.reactionMs) && params.reactionMs >= 0) {
        if (params.reactionMs < 2000) xpEarned += 25;
        if (entry.bestReactionMs === null || params.reactionMs < entry.bestReactionMs) {
          entry.bestReactionMs = params.reactionMs;
        }
        if (profile.stats.fastestReactionMs === null || params.reactionMs < profile.stats.fastestReactionMs) {
          profile.stats.fastestReactionMs = params.reactionMs;
          isNewReactionRecord = true;
        }
      }
      profile.stats.xp += xpEarned;
    } else {
      profile.stats.wrongAnswers += 1;
      profile.stats.currentStreak = 0;
      entry.wrongCount += 1;
      xpEarned = 10;
      profile.stats.xp += xpEarned;
    }
  });

  return updated ? { xpEarned, isNewReactionRecord } : null;
}

export function recordPlayer7x30Result(params: {
  roomCode: string;
  won: boolean;
  guessedCount: number;
  currentScore: number;
}): { xpEarned: number } | null {
  let xpEarned = 0;
  const updated = mutateActiveAccount((profile) => {
    const entry = getOrCreateMatchEntry(profile, params.roomCode, 'player');
    profile.stats.played7x30 += 1;
    if (params.won) {
      profile.stats.won7x30 += 1;
      entry.won7x30 = true;
      xpEarned = 250;
      profile.stats.totalScore += 500;
    } else {
      xpEarned = Math.max(20, params.guessedCount * 20);
      profile.stats.totalScore += params.guessedCount * 50;
    }
    profile.stats.bestScore = Math.max(profile.stats.bestScore, params.currentScore);
    entry.score = Math.max(entry.score, params.currentScore);
    profile.stats.xp += xpEarned;
  });

  return updated ? { xpEarned } : null;
}

export function recordHostSessionActivity(params: {
  roomCode: string;
  totalPlayers: number;
  topScore: number;
}): void {
  mutateActiveAccount((profile) => {
    const entry = getOrCreateMatchEntry(profile, params.roomCode, 'host');
    entry.totalPlayers = Math.max(entry.totalPlayers ?? 0, params.totalPlayers);
    entry.score = Math.max(entry.score, params.topScore);
    if (entry.correctCount === 0 && params.totalPlayers > 0) {
      entry.correctCount = 1;
      profile.stats.xp += 30;
    }
  });
}

// === PER-USER SAVED PLAYLISTS ===

export function savePlaylistToActiveAccount(name: string, tracks: Track[], existingId?: string): SavedUserPlaylist | null {
  const cleanName = name.trim().slice(0, 40);
  if (!cleanName) return null;
  const sanitized = sanitizeTracksForStorage(tracks);
  if (sanitized.length === 0) {
    throw new Error('La scaletta deve contenere almeno 1 brano YouTube per essere salvata nel profilo.');
  }

  let saved: SavedUserPlaylist | null = null;
  mutateActiveAccount((profile) => {
    const now = Date.now();
    const targetIdx = existingId
      ? profile.savedPlaylists.findIndex((p) => p.id === existingId)
      : profile.savedPlaylists.findIndex((p) => p.name.toLowerCase() === cleanName.toLowerCase());

    if (targetIdx >= 0) {
      saved = {
        ...profile.savedPlaylists[targetIdx],
        name: cleanName,
        tracks: sanitized,
        updatedAt: now,
      };
      profile.savedPlaylists[targetIdx] = saved;
    } else {
      saved = {
        id: `upl_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: cleanName,
        tracks: sanitized,
        updatedAt: now,
      };
      profile.savedPlaylists = [saved, ...profile.savedPlaylists];
      profile.stats.xp += 25;
    }
  });
  return saved;
}

export function deletePlaylistFromActiveAccount(playlistId: string): void {
  mutateActiveAccount((profile) => {
    profile.savedPlaylists = profile.savedPlaylists.filter((p) => p.id !== playlistId);
  });
}

// === BACKUP EXPORT / IMPORT (CROSS-DEVICE SYNC) ===

export function exportActiveAccountBackup(): string | null {
  const active = getActiveAccount();
  if (!active) return null;
  return JSON.stringify(
    {
      format: 'songuess-account-backup-v1',
      exportedAt: new Date().toISOString(),
      profile: active,
    },
    null,
    2
  );
}

export function importAccountBackup(jsonText: string): UserProfile {
  const parsed = JSON.parse(jsonText) as { format?: string; profile?: Partial<UserProfile> };
  const p = parsed?.profile;
  if (
    (parsed?.format !== 'songuess-account-backup-v1' && parsed?.format !== 'sarabanda-account-backup-v1') ||
    !p ||
    typeof p.id !== 'string' ||
    typeof p.username !== 'string' ||
    typeof p.passwordHash !== 'string'
  ) {
    throw new Error('File backup profilo non valido.');
  }

  const normalized: UserProfile = {
    id: sanitizeDisplayText(p.id, 48, `usr_${Date.now().toString(36)}`),
    username: p.username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 24) || 'giocatore',
    displayName: sanitizeDisplayText(p.displayName || p.username, 18, 'Giocatore'),
    avatar: sanitizeAvatarInput(p.avatar, '🎤'),
    passwordHash: p.passwordHash.slice(0, 200),
    createdAt: typeof p.createdAt === 'number' ? p.createdAt : Date.now(),
    lastLoginAt: Date.now(),
    stats: { ...DEFAULT_STATS, ...(p.stats || {}) },
    savedPlaylists: Array.isArray(p.savedPlaylists)
      ? p.savedPlaylists.slice(0, 30).map((pl) => ({
          id: sanitizeDisplayText(pl.id, 40, `upl_${Date.now().toString(36)}`),
          name: sanitizeDisplayText(pl.name, 40, 'Scaletta'),
          tracks: sanitizeTracksForStorage(Array.isArray(pl.tracks) ? pl.tracks : []),
          updatedAt: typeof pl.updatedAt === 'number' ? pl.updatedAt : Date.now(),
        }))
      : [],
    history: Array.isArray(p.history) ? p.history.slice(0, MAX_HISTORY_ITEMS) : [],
  };

  const accounts = readAccounts();
  const idx = accounts.findIndex(
    (u) => u.id === normalized.id || u.username.toLowerCase() === normalized.username.toLowerCase()
  );
  if (idx >= 0) {
    accounts[idx] = normalized;
  } else {
    accounts.push(normalized);
  }
  try {
    localStorage.setItem(ACTIVE_ACCOUNT_KEY, normalized.id);
  } catch {
    // ignore
  }
  setPersistentPlayerId(normalized.id);
  writeAccounts(accounts);
  return normalized;
}

