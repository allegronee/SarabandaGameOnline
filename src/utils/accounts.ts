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
const ACCOUNTS_RESET_VERSION_KEY = 'songuess_accounts_reset_v2';
const ACCOUNTS_RESET_VERSION = '2';
const MAX_HISTORY_ITEMS = 30;

/**
 * Default Owner Admin seed (password is NEVER stored in plaintext — PBKDF2-SHA256 120k iterations).
 */
export const DEFAULT_OWNER_ADMIN = {
  id: 'usr_admin_songuess_owner',
  username: 'admin_songuess',
  email: 'admin@songuess.app',
  displayName: 'Admin SONGSHOT',
  avatar: '👑',
  passwordHash:
    'pbkdf2_v1$1be26cd46a4421ea9cf0478798de0b98$9fba3440df1b8643669151f7540d7e9edbff774b79a755f78d25b6f523fa8a66',
} as const;

export type UserRole = 'admin' | 'user';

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
  email: string;
  role: UserRole;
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

const EMAIL_REGEX = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i;

export function normalizeUsername(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^@/, '')
    .replace(/[^a-z0-9._-]/g, '')
    .slice(0, 24);
}

export function normalizeAndValidateEmail(raw: string): string {
  const clean = raw.trim().toLowerCase().slice(0, 120);
  if (!clean || !EMAIL_REGEX.test(clean)) {
    throw new Error('Inserisci un indirizzo email valido (es. nome@dominio.it).');
  }
  return clean;
}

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

function buildOwnerAdminProfile(): UserProfile {
  const now = Date.now();
  return {
    id: DEFAULT_OWNER_ADMIN.id,
    username: DEFAULT_OWNER_ADMIN.username,
    email: DEFAULT_OWNER_ADMIN.email,
    role: 'admin',
    displayName: DEFAULT_OWNER_ADMIN.displayName,
    avatar: DEFAULT_OWNER_ADMIN.avatar,
    passwordHash: DEFAULT_OWNER_ADMIN.passwordHash,
    createdAt: now,
    lastLoginAt: now,
    stats: { ...DEFAULT_STATS },
    savedPlaylists: [],
    history: [],
  };
}

/**
 * Runs a clean one-time reset migration on v2 launch:
 * removes legacy users/admin state and seeds the fresh Owner Admin profile.
 */
function ensureAccountsInitialized(): void {
  try {
    if (localStorage.getItem(ACCOUNTS_RESET_VERSION_KEY) === ACCOUNTS_RESET_VERSION) {
      return;
    }
    // Reset all legacy user accounts, active session, and rate limits
    localStorage.removeItem(ACCOUNTS_KEY);
    localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
    localStorage.removeItem('sarabanda_admin_pass_hash_v1');
    sessionStorage.removeItem('sarabanda_admin_unlocked_v1');
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('sarabanda_rl_v1_')) keysToRemove.push(k);
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));

    const seeded = [buildOwnerAdminProfile()];
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded));
    localStorage.setItem(ACCOUNTS_RESET_VERSION_KEY, ACCOUNTS_RESET_VERSION);
  } catch {
    // ignore storage restrictions
  }
}

// === STORAGE HELPERS ===

function readAccounts(): UserProfile[] {
  ensureAccountsInitialized();
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) {
      const seeded = [buildOwnerAdminProfile()];
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [buildOwnerAdminProfile()];
    const list = parsed
      .filter((u): u is UserProfile => Boolean(u && typeof u.id === 'string' && typeof u.username === 'string'))
      .map((u) => ({
        ...u,
        username: normalizeUsername(u.username) || 'giocatore',
        email:
          typeof u.email === 'string' && u.email.trim()
            ? u.email.trim().toLowerCase()
            : `${normalizeUsername(u.username) || 'user'}@songuess.local`,
        role: (u.role === 'admin' ? 'admin' : 'user') as UserRole,
        stats: { ...DEFAULT_STATS, ...(u.stats || {}) },
        savedPlaylists: Array.isArray(u.savedPlaylists) ? u.savedPlaylists : [],
        history: Array.isArray(u.history) ? u.history : [],
      }));
    if (!list.some((u) => u.role === 'admin')) {
      list.unshift(buildOwnerAdminProfile());
    }
    return list;
  } catch {
    return [buildOwnerAdminProfile()];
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
    .filter((t) => isValidYouTubeId(t.youtubeId))
    .slice(0, 120)
    .map((t) => ({
      id: sanitizeDisplayText(t.id, 40, `tr_${Date.now().toString(36)}`),
      title: sanitizeDisplayText(t.title, 120, 'Senza titolo'),
      artist: sanitizeDisplayText(t.artist, 80, 'Artista'),
      youtubeId: t.youtubeId,
      youtubeUrl: `https://www.youtube.com/watch?v=${t.youtubeId}`,
      startTime: Math.max(0, Math.min(3600, Math.round(Number(t.startTime) || 0))),
      durationSeconds:
        t.durationSeconds && t.durationSeconds > 0
          ? Math.max(3, Math.min(180, Math.round(Number(t.durationSeconds))))
          : undefined,
      playbackRate:
        t.playbackRate === 0.5 ||
        t.playbackRate === 0.75 ||
        t.playbackRate === 1 ||
        t.playbackRate === 1.25 ||
        t.playbackRate === 1.5 ||
        t.playbackRate === 2
          ? t.playbackRate
          : 1,
      pointsMultiplier:
        t.pointsMultiplier === 2 || t.pointsMultiplier === 3 ? t.pointsMultiplier : undefined,
      embedStatus: t.embedStatus,
    }));
}

// === AUTH & UNIQUENESS API ===

export function listAccountSummaries(): Array<{
  id: string;
  username: string;
  email: string;
  role: UserRole;
  displayName: string;
  avatar: string;
  level: number;
  totalScore: number;
  gamesPlayed: number;
  savedPlaylistsCount: number;
  createdAt: number;
  lastLoginAt: number;
}> {
  return readAccounts()
    .sort((a, b) => {
      if (a.role !== b.role) return a.role === 'admin' ? -1 : 1;
      return b.lastLoginAt - a.lastLoginAt;
    })
    .map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      role: u.role,
      displayName: u.displayName,
      avatar: u.avatar,
      level: computeLevelInfo(u.stats.xp).level,
      totalScore: u.stats.totalScore,
      gamesPlayed: u.stats.gamesPlayed,
      savedPlaylistsCount: u.savedPlaylists.length,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
    }));
}

export function isUsernameTaken(username: string, excludeUserId?: string): boolean {
  const clean = normalizeUsername(username);
  if (!clean) return false;
  return readAccounts().some((u) => u.id !== excludeUserId && u.username.toLowerCase() === clean);
}

export function isEmailTaken(email: string, excludeUserId?: string): boolean {
  const clean = email.trim().toLowerCase();
  if (!clean) return false;
  return readAccounts().some((u) => u.id !== excludeUserId && u.email.toLowerCase() === clean);
}

export function getActiveAccount(): UserProfile | null {
  ensureAccountsInitialized();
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
  email: string;
  password: string;
  displayName?: string;
  avatar?: string;
}): Promise<UserProfile> {
  const cleanUsername = normalizeUsername(input.username);
  if (cleanUsername.length < 3) {
    throw new Error('Lo username deve avere almeno 3 caratteri (lettere, numeri, . _ -).');
  }
  const cleanEmail = normalizeAndValidateEmail(input.email);
  if (input.password.trim().length < 6) {
    throw new Error('La password deve avere almeno 6 caratteri.');
  }

  const accounts = readAccounts();
  if (accounts.some((u) => u.username.toLowerCase() === cleanUsername)) {
    throw new Error(`Esiste già un account con lo username "@${cleanUsername}". Scegline un altro.`);
  }
  if (accounts.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error(`L'indirizzo email "${cleanEmail}" è già associato a un altro account.`);
  }

  const id = `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const passwordHash = await hashPasswordStrong(input.password.trim());
  const now = Date.now();
  const displayName = sanitizeDisplayText(input.displayName || cleanUsername, 18, cleanUsername);

  const profile: UserProfile = {
    id,
    username: cleanUsername,
    email: cleanEmail,
    role: 'user',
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

export async function loginAccount(identifier: string, password: string): Promise<UserProfile> {
  const rawIdent = identifier.trim().toLowerCase();
  const cleanUsername = normalizeUsername(rawIdent);
  const rlScope = `login_${rawIdent || 'anon'}`;
  const rl = checkRateLimit(rlScope);
  if (!rl.allowed) {
    throw new Error(`Troppi tentativi falliti. Riprova tra ${rl.waitSec} secondi.`);
  }

  const accounts = readAccounts();
  const found = accounts.find(
    (u) => u.email.toLowerCase() === rawIdent || u.username.toLowerCase() === cleanUsername
  );
  if (!found) {
    recordRateLimitFailure(rlScope, 5, 45);
    throw new Error('Username, email o password non validi.');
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
    throw new Error('Username, email o password non validi.');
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

/** Verifies whether identifier + password matches an existing Admin account */
export async function verifyAdminAccountCredentials(
  identifier: string,
  password: string
): Promise<UserProfile | null> {
  const rawIdent = identifier.trim().toLowerCase();
  const cleanUsername = normalizeUsername(rawIdent);
  const accounts = readAccounts();
  const found = accounts.find(
    (u) =>
      u.role === 'admin' &&
      (u.email.toLowerCase() === rawIdent || u.username.toLowerCase() === cleanUsername)
  );
  if (!found) return null;
  const { ok } = await verifyPasswordStrong(password.trim(), found.passwordHash);
  return ok ? found : null;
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

export function updateActiveAccountProfile(patch: {
  displayName?: string;
  email?: string;
  avatar?: string;
}): UserProfile | null {
  const active = getActiveAccount();
  if (!active) return null;
  const accounts = readAccounts();
  const idx = accounts.findIndex((u) => u.id === active.id);
  if (idx < 0) return null;

  let nextEmail = accounts[idx].email;
  if (typeof patch.email === 'string' && patch.email.trim() !== accounts[idx].email) {
    const validated = normalizeAndValidateEmail(patch.email);
    if (accounts.some((u) => u.id !== active.id && u.email.toLowerCase() === validated)) {
      throw new Error(`L'email "${validated}" è già utilizzata da un altro account.`);
    }
    nextEmail = validated;
  }

  const next: UserProfile = {
    ...accounts[idx],
    displayName: patch.displayName
      ? sanitizeDisplayText(patch.displayName, 18, accounts[idx].displayName)
      : accounts[idx].displayName,
    email: nextEmail,
    avatar: patch.avatar ? sanitizeAvatarInput(patch.avatar, accounts[idx].avatar) : accounts[idx].avatar,
  };
  accounts[idx] = next;
  writeAccounts(accounts);
  return next;
}

// === ADMIN USER MANAGEMENT APIs ===

export async function adminCreateUser(input: {
  username: string;
  email: string;
  password: string;
  displayName?: string;
  role?: UserRole;
  avatar?: string;
}): Promise<UserProfile> {
  const cleanUsername = normalizeUsername(input.username);
  if (cleanUsername.length < 3) {
    throw new Error('Lo username deve avere almeno 3 caratteri.');
  }
  const cleanEmail = normalizeAndValidateEmail(input.email);
  if (input.password.trim().length < 6) {
    throw new Error('La password deve avere almeno 6 caratteri.');
  }

  const accounts = readAccounts();
  if (accounts.some((u) => u.username.toLowerCase() === cleanUsername)) {
    throw new Error(`Username "@${cleanUsername}" già registrato.`);
  }
  if (accounts.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error(`Email "${cleanEmail}" già registrata.`);
  }

  const now = Date.now();
  const profile: UserProfile = {
    id: `usr_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    username: cleanUsername,
    email: cleanEmail,
    role: input.role === 'admin' ? 'admin' : 'user',
    displayName: sanitizeDisplayText(input.displayName || cleanUsername, 18, cleanUsername),
    avatar: sanitizeAvatarInput(input.avatar, input.role === 'admin' ? '👑' : '🎤'),
    passwordHash: await hashPasswordStrong(input.password.trim()),
    createdAt: now,
    lastLoginAt: now,
    stats: { ...DEFAULT_STATS },
    savedPlaylists: [],
    history: [],
  };

  accounts.push(profile);
  writeAccounts(accounts);
  return profile;
}

export function adminDeleteUser(userId: string): void {
  const accounts = readAccounts();
  const target = accounts.find((u) => u.id === userId);
  if (!target) return;
  const adminCount = accounts.filter((u) => u.role === 'admin').length;
  if (target.role === 'admin' && adminCount <= 1) {
    throw new Error('Impossibile eliminare l’unico profilo Admin attivo.');
  }
  const next = accounts.filter((u) => u.id !== userId);
  try {
    if (localStorage.getItem(ACTIVE_ACCOUNT_KEY) === userId) {
      localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
    }
  } catch {
    // ignore
  }
  writeAccounts(next);
}

export function adminToggleUserRole(userId: string): UserRole {
  const accounts = readAccounts();
  const idx = accounts.findIndex((u) => u.id === userId);
  if (idx < 0) throw new Error('Utente non trovato.');
  const current = accounts[idx];
  const adminCount = accounts.filter((u) => u.role === 'admin').length;
  if (current.role === 'admin' && adminCount <= 1) {
    throw new Error('Deve esistere almeno un profilo Admin.');
  }
  const nextRole: UserRole = current.role === 'admin' ? 'user' : 'admin';
  accounts[idx] = { ...current, role: nextRole };
  writeAccounts(accounts);
  return nextRole;
}

export async function adminResetUserPassword(userId: string, newPassword: string): Promise<void> {
  if (newPassword.trim().length < 6) {
    throw new Error('La nuova password deve avere almeno 6 caratteri.');
  }
  const accounts = readAccounts();
  const idx = accounts.findIndex((u) => u.id === userId);
  if (idx < 0) throw new Error('Utente non trovato.');
  accounts[idx] = {
    ...accounts[idx],
    passwordHash: await hashPasswordStrong(newPassword.trim()),
  };
  writeAccounts(accounts);
}

export function adminResetAllStandardUsers(): number {
  const accounts = readAccounts();
  const admins = accounts.filter((u) => u.role === 'admin');
  const removed = accounts.length - admins.length;
  const activeId = localStorage.getItem(ACTIVE_ACCOUNT_KEY);
  if (activeId && !admins.some((a) => a.id === activeId)) {
    localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
  }
  writeAccounts(admins.length > 0 ? admins : [buildOwnerAdminProfile()]);
  return removed;
}

export function adminFactoryResetAllAccounts(): void {
  try {
    localStorage.removeItem(ACTIVE_ACCOUNT_KEY);
    localStorage.removeItem('sarabanda_admin_pass_hash_v1');
  } catch {
    // ignore
  }
  writeAccounts([buildOwnerAdminProfile()]);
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
  const recentCutoff = Date.now() - 1000 * 60 * 60 * 4;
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

// === BACKUP EXPORT / IMPORT ===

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

  const cleanUsername = normalizeUsername(p.username) || 'giocatore';
  const cleanEmail =
    typeof p.email === 'string' && EMAIL_REGEX.test(p.email.trim())
      ? p.email.trim().toLowerCase()
      : `${cleanUsername}@songuess.local`;

  const accounts = readAccounts();
  const sameIdIdx = accounts.findIndex((u) => u.id === p.id);

  // Enforce strict uniqueness of username & email against OTHER accounts
  const usernameCollision = accounts.find(
    (u, idx) => idx !== sameIdIdx && u.username.toLowerCase() === cleanUsername
  );
  if (usernameCollision) {
    throw new Error(`Impossibile importare: lo username "@${cleanUsername}" è già in uso da un altro account.`);
  }
  const emailCollision = accounts.find(
    (u, idx) => idx !== sameIdIdx && u.email.toLowerCase() === cleanEmail
  );
  if (emailCollision) {
    throw new Error(`Impossibile importare: l'email "${cleanEmail}" è già in uso da un altro account.`);
  }

  const preservedRole: UserRole = sameIdIdx >= 0 ? accounts[sameIdIdx].role : 'user';

  const normalized: UserProfile = {
    id: sanitizeDisplayText(p.id, 48, `usr_${Date.now().toString(36)}`),
    username: cleanUsername,
    email: cleanEmail,
    role: preservedRole,
    displayName: sanitizeDisplayText(p.displayName || cleanUsername, 18, 'Giocatore'),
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

  if (sameIdIdx >= 0) {
    accounts[sameIdIdx] = normalized;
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
