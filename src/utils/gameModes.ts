import type {
  GameModeId,
  PlaybackRate,
  RoomRules,
  ScoringModeId,
  Track,
} from '../types/game';

export type GameModeCategory = 'standard' | 'speed' | 'challenge' | 'custom';

export interface GameModeOption {
  id: GameModeId;
  category: GameModeCategory;
  label: string;
  emoji: string;
  shortDesc: string;
  suggestedScoringModes: ScoringModeId[];
  /** Optional round clip duration limit in seconds (auto-stops Regia YouTube player) */
  timeLimitSec?: number;
  /** Default native YouTube IFrame API playbackRate during guessing (reset to 1 at Reveal) */
  defaultPlaybackRate?: PlaybackRate;
}

export interface ScoringModeOption {
  id: ScoringModeId;
  label: string;
  emoji: string;
  shortDesc: string;
  badgeText: string;
}

export interface QuickRulePreset {
  id: string;
  label: string;
  emoji: string;
  gameMode: GameModeId;
  scoringModes: ScoringModeId[];
  basePoints: number;
}

export const GAME_MODE_OPTIONS: GameModeOption[] = [
  {
    id: 'classic',
    category: 'standard',
    label: 'Classica',
    emoji: '🎵',
    shortDesc: 'Regole classiche: 1 tentativo a giocatore per brano a velocità normale',
    suggestedScoringModes: ['standard'],
    defaultPlaybackRate: 1,
  },
  {
    id: 'custom',
    category: 'custom',
    label: 'Personalizzata (Mix)',
    emoji: '🎛️',
    shortDesc: 'Imposta per ogni brano velocità (0.5x–2x), durata clip e bonus x2/x3',
    suggestedScoringModes: ['speed_bonus'],
  },
  {
    id: 'slow',
    category: 'speed',
    label: 'Slow Motion (0.5x)',
    emoji: '🐢',
    shortDesc: 'Brani rallentati a 0.5x durante il turno — velocità normale 1x alla rivelazione',
    suggestedScoringModes: ['first_try'],
    defaultPlaybackRate: 0.5,
  },
  {
    id: 'turbo',
    category: 'speed',
    label: 'Turbo (1.5x)',
    emoji: '🚀',
    shortDesc: 'Brani accelerati a 1.5x durante il turno — velocità normale 1x alla rivelazione',
    suggestedScoringModes: ['speed_bonus'],
    defaultPlaybackRate: 1.5,
  },
  {
    id: 'speed',
    category: 'challenge',
    label: 'Lampo (Speed)',
    emoji: '⚡',
    shortDesc: 'Sfida sui riflessi: più sei rapido al buzzer, più punti guadagni',
    suggestedScoringModes: ['speed_bonus'],
    defaultPlaybackRate: 1,
  },
  {
    id: 'hardcore',
    category: 'challenge',
    label: 'Hardcore',
    emoji: '💀',
    shortDesc: 'Alta tensione: chi sbaglia perde metà punti base',
    suggestedScoringModes: ['penalty'],
    defaultPlaybackRate: 1,
  },
  {
    id: 'blitz',
    category: 'challenge',
    label: 'Blitz 15s',
    emoji: '⏱️',
    shortDesc: 'Clip automatica di 15 secondi per riconoscere la canzone prima dello stop',
    suggestedScoringModes: ['speed_bonus'],
    timeLimitSec: 15,
    defaultPlaybackRate: 1,
  },
  {
    id: 'flash',
    category: 'challenge',
    label: 'Flash 5s',
    emoji: '💥',
    shortDesc: 'Sfida estrema: solo 5 secondi di musica prima dello stop automatico!',
    suggestedScoringModes: ['speed_bonus', 'first_try'],
    timeLimitSec: 5,
    defaultPlaybackRate: 1,
  },
  {
    id: 'one_shot',
    category: 'challenge',
    label: 'Colpo Secco',
    emoji: '🎯',
    shortDesc: 'Al primo errore il round finisce subito: nessuna seconda chance!',
    suggestedScoringModes: ['penalty', 'first_try'],
    defaultPlaybackRate: 1,
  },
  {
    id: 'chorus_rush',
    category: 'challenge',
    label: 'Solo Ritornello',
    emoji: '🔥',
    shortDesc: 'Ritmo serrato da 12s partendo dal cuore del brano',
    suggestedScoringModes: ['speed_bonus', 'streak'],
    timeLimitSec: 12,
    defaultPlaybackRate: 1,
  },
];

export const SCORING_MODE_OPTIONS: ScoringModeOption[] = [
  {
    id: 'standard',
    label: 'Base Fissa',
    emoji: '🏆',
    shortDesc: 'Punti fissi puliti senza bonus né malus',
    badgeText: '1x fisso',
  },
  {
    id: 'penalty',
    label: 'Rischio (Malus)',
    emoji: '🔥',
    shortDesc: 'Se sbagli perdi metà dei punti base del round',
    badgeText: '-50% errore',
  },
  {
    id: 'speed_bonus',
    label: 'Bonus Velocità',
    emoji: '⚡',
    shortDesc: 'Fino al +100% di punti extra se prenoti nei primi secondi',
    badgeText: 'fino a +100%',
  },
  {
    id: 'streak',
    label: 'Serie (Streak)',
    emoji: '🎯',
    shortDesc: 'Risposte esatte consecutive moltiplicano il punteggio (+50% / serie)',
    badgeText: '+50% / serie',
  },
  {
    id: 'comeback',
    label: 'Rimonta',
    emoji: '🚀',
    shortDesc: 'Chi è staccato dal leader guadagna fino a +50% per ribaltare la partita',
    badgeText: '+50% rimonta',
  },
  {
    id: 'first_try',
    label: 'Primo Colpo',
    emoji: '💎',
    shortDesc: '+35% extra se indovini al primo tentativo prima di qualsiasi errore',
    badgeText: '+35% 1° tiro',
  },
];

export const QUICK_RULE_PRESETS: QuickRulePreset[] = [
  {
    id: 'party',
    label: 'Serata Amici',
    emoji: '🎉',
    gameMode: 'classic',
    scoringModes: ['speed_bonus', 'streak'],
    basePoints: 100,
  },
  {
    id: 'custom_mix',
    label: 'Mix Personalizzato',
    emoji: '🎛️',
    gameMode: 'custom',
    scoringModes: ['speed_bonus', 'first_try'],
    basePoints: 100,
  },
  {
    id: 'slow_challenge',
    label: 'Sfida Slow 0.5x',
    emoji: '🐢',
    gameMode: 'slow',
    scoringModes: ['first_try', 'streak'],
    basePoints: 150,
  },
  {
    id: 'turbo_challenge',
    label: 'Sfida Turbo 1.5x',
    emoji: '🚀',
    gameMode: 'turbo',
    scoringModes: ['speed_bonus', 'first_try'],
    basePoints: 150,
  },
  {
    id: 'flash_pro',
    label: 'Flash 5s Pro',
    emoji: '💥',
    gameMode: 'flash',
    scoringModes: ['speed_bonus', 'penalty', 'first_try'],
    basePoints: 150,
  },
  {
    id: 'comeback_chaos',
    label: 'Rimonta Folle',
    emoji: '🔥',
    gameMode: 'blitz',
    scoringModes: ['streak', 'comeback', 'penalty'],
    basePoints: 100,
  },
];

export function normalizeScoringModes(modes?: ScoringModeId[], fallbackPrimary?: ScoringModeId): ScoringModeId[] {
  const validIds = new Set<ScoringModeId>(SCORING_MODE_OPTIONS.map((o) => o.id));
  const raw = Array.isArray(modes) ? modes.filter((m): m is ScoringModeId => validIds.has(m)) : [];
  const unique = Array.from(new Set(raw));
  if (unique.length === 0) {
    return [fallbackPrimary && validIds.has(fallbackPrimary) ? fallbackPrimary : 'standard'];
  }
  const nonStandard = unique.filter((m) => m !== 'standard');
  return nonStandard.length > 0 ? nonStandard : ['standard'];
}

export function getActiveScoringModes(rules: Pick<RoomRules, 'scoringMode' | 'scoringModes'>): ScoringModeId[] {
  return normalizeScoringModes(rules.scoringModes, rules.scoringMode);
}

export function toggleScoringModeInList(current: ScoringModeId[], id: ScoringModeId): ScoringModeId[] {
  if (id === 'standard') return ['standard'];
  const withoutStandard = current.filter((m) => m !== 'standard');
  if (withoutStandard.includes(id)) {
    const next = withoutStandard.filter((m) => m !== id);
    return next.length > 0 ? next : ['standard'];
  }
  return [...withoutStandard, id];
}

export function getModeTimeLimitSec(mode: GameModeId): number | null {
  return GAME_MODE_OPTIONS.find((m) => m.id === mode)?.timeLimitSec ?? null;
}

export function getDefaultRoomRules(gameMode: GameModeId = 'classic'): RoomRules {
  const meta = getGameModeMeta(gameMode);
  const scoringModes = normalizeScoringModes(meta.suggestedScoringModes);
  return {
    gameMode,
    scoringMode: scoringModes[0],
    scoringModes,
    basePoints: 100,
    blitzSeconds: meta.timeLimitSec ?? 15,
  };
}

export function getGameModeMeta(id: GameModeId): GameModeOption {
  return GAME_MODE_OPTIONS.find((m) => m.id === id) ?? GAME_MODE_OPTIONS[0];
}

export function getScoringModeMeta(id: ScoringModeId): ScoringModeOption {
  return SCORING_MODE_OPTIONS.find((m) => m.id === id) ?? SCORING_MODE_OPTIONS[0];
}

export function formatScoringComboLabel(rules: Pick<RoomRules, 'scoringMode' | 'scoringModes'>): string {
  const active = getActiveScoringModes(rules);
  if (active.length === 1) return getScoringModeMeta(active[0]).label;
  return active.map((id) => getScoringModeMeta(id).label).join(' + ');
}

/**
 * Resolves effective playbackRate, clip durationSeconds, and pointsMultiplier for a track.
 * Always uses native YouTube IFrame API parameters (`0.5 | 0.75 | 1 | 1.25 | 1.5 | 2`).
 */
export function resolveTrackRoundModifiers(
  track: Pick<Track, 'playbackRate' | 'durationSeconds' | 'pointsMultiplier'> | null | undefined,
  rules: Pick<RoomRules, 'gameMode'>
): { playbackRate: PlaybackRate; durationSeconds?: number; pointsMultiplier: 1 | 2 | 3 } {
  const modeMeta = getGameModeMeta(rules.gameMode);
  const multiplier: 1 | 2 | 3 = track?.pointsMultiplier === 3 ? 3 : track?.pointsMultiplier === 2 ? 2 : 1;

  let playbackRate: PlaybackRate = 1;
  if (rules.gameMode === 'slow') {
    playbackRate = track?.playbackRate && track.playbackRate < 1 ? track.playbackRate : 0.5;
  } else if (rules.gameMode === 'turbo') {
    playbackRate = track?.playbackRate && track.playbackRate > 1 ? track.playbackRate : 1.5;
  } else if (track?.playbackRate) {
    playbackRate = track.playbackRate;
  } else if (modeMeta.defaultPlaybackRate) {
    playbackRate = modeMeta.defaultPlaybackRate;
  }

  const durationSeconds =
    track?.durationSeconds && track.durationSeconds > 0
      ? track.durationSeconds
      : modeMeta.timeLimitSec;

  return { playbackRate, durationSeconds, pointsMultiplier: multiplier };
}

/** Assigns a fun Custom Mix across a playlist using ONLY native YouTube speed, clip duration & x2/x3 multipliers */
export function buildRandomCustomMix(tracks: Track[]): Track[] {
  return tracks.map((t, idx) => {
    const mod = idx % 6;
    if (idx === tracks.length - 1 && tracks.length >= 4) {
      return { ...t, playbackRate: 1, pointsMultiplier: 3 as const, durationSeconds: undefined };
    }
    if (mod === 1) {
      return { ...t, playbackRate: 1, pointsMultiplier: 2 as const };
    }
    if (mod === 2) {
      return { ...t, playbackRate: 0.5, pointsMultiplier: 2 as const };
    }
    if (mod === 4) {
      return { ...t, playbackRate: 1.5, pointsMultiplier: 2 as const };
    }
    if (mod === 5) {
      return { ...t, playbackRate: 1, durationSeconds: 10, pointsMultiplier: 2 as const };
    }
    return { ...t, playbackRate: 1, pointsMultiplier: 1 as const, durationSeconds: undefined };
  });
}

export function describeScoringSimulation(rules: RoomRules): {
  minCorrect: number;
  maxCorrect: number;
  wrongPenalty: number;
} {
  const active = getActiveScoringModes(rules);
  const base = Math.max(10, rules.basePoints || 100);
  let maxPts = base;
  if (active.includes('speed_bonus') || rules.gameMode === 'speed') maxPts += base;
  if (active.includes('streak')) maxPts = Math.round(maxPts * 2);
  if (active.includes('first_try')) maxPts += Math.round(base * 0.35);
  if (active.includes('comeback')) maxPts += Math.round(base * 0.5);

  const hasPenalty = active.includes('penalty') || rules.gameMode === 'hardcore';
  return {
    minCorrect: base,
    maxCorrect: maxPts,
    wrongPenalty: hasPenalty ? Math.round(base * 0.5) : 0,
  };
}

export function computeCorrectPoints(params: {
  rules: RoomRules;
  reactionMs: number | null;
  streakBefore: number;
  playerScoreBefore: number;
  leaderScoreBefore: number;
  wrongAttemptsThisRound: number;
  pointsMultiplier?: 1 | 2 | 3;
}): { total: number; breakdown: string } {
  const {
    rules,
    reactionMs,
    streakBefore,
    playerScoreBefore,
    leaderScoreBefore,
    wrongAttemptsThisRound,
    pointsMultiplier = 1,
  } = params;
  const active = getActiveScoringModes(rules);
  const base = Math.max(10, rules.basePoints || 100);
  const parts: string[] = [];
  let total = base;

  if (active.includes('speed_bonus') || rules.gameMode === 'speed') {
    const sec = reactionMs !== null ? Math.max(0, reactionMs / 1000) : 8;
    const speedRatio = Math.max(0, Math.min(1, 1 - sec / 14));
    const bonus = Math.round(base * speedRatio);
    if (bonus > 0) {
      total += bonus;
      parts.push(`⚡+${bonus}`);
    }
  }

  if (active.includes('first_try') && wrongAttemptsThisRound === 0) {
    const bonus = Math.round(base * 0.35);
    total += bonus;
    parts.push(`💎+${bonus}`);
  }

  if (active.includes('comeback') && leaderScoreBefore > playerScoreBefore) {
    const gap = leaderScoreBefore - playerScoreBefore;
    const ratio = Math.min(1, gap / Math.max(base * 2, 200));
    const bonus = Math.round(base * 0.5 * ratio);
    if (bonus >= 10) {
      total += bonus;
      parts.push(`🚀+${bonus}`);
    }
  }

  if (active.includes('streak') && streakBefore > 0) {
    const nextStreak = streakBefore + 1;
    const mult = Math.min(3, 1 + (nextStreak - 1) * 0.5);
    total = Math.round(total * mult);
    parts.push(`🎯x${mult.toFixed(1).replace('.0', '')}`);
  }

  if (pointsMultiplier > 1) {
    total = Math.round(total * pointsMultiplier);
    parts.push(`${pointsMultiplier === 3 ? '🔥' : '⚡'}x${pointsMultiplier}`);
  }

  return {
    total,
    breakdown: parts.length > 0 ? `${parts.join(' ')} = +${total} pt` : `+${total} pt`,
  };
}

export function computeWrongPenalty(rules: RoomRules): number {
  const active = getActiveScoringModes(rules);
  const base = Math.max(10, rules.basePoints || 100);
  if (active.includes('penalty') || rules.gameMode === 'hardcore') {
    return Math.round(base * 0.5);
  }
  return 0;
}
