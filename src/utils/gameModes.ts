import {
  GLOBAL_CLIP_DURATIONS,
  GLOBAL_PLAYBACK_RATES,
  PROGRESSIVE_CLIP_STEPS,
  PROGRESSIVE_SCORE_FACTORS,
  type GameModeId,
  type GlobalClipDuration,
  type GlobalPlaybackRate,
  type PlaybackRate,
  type RoomRules,
  type RouletteRoll,
  type ScoringModeId,
  type Track,
} from '../types/game';

export interface GameModeOption {
  id: GameModeId;
  label: string;
  emoji: string;
  shortDesc: string;
  suggestedScoringModes: ScoringModeId[];
  badgeText?: string;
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
  playbackRate: GlobalPlaybackRate;
  clipDuration: GlobalClipDuration;
  scoringModes: ScoringModeId[];
  basePoints: number;
}

/** 6 Distinct, Non-Redundant Game Modes (clean 3×2 grid) */
export const GAME_MODE_OPTIONS: GameModeOption[] = [
  {
    id: 'classic',
    label: 'Classica',
    emoji: '🎵',
    shortDesc: 'Regole standard: 1 tentativo a giocatore per brano con i parametri globali scelti sotto',
    suggestedScoringModes: ['standard'],
  },
  {
    id: 'progressive',
    label: 'Progressiva',
    emoji: '📈',
    shortDesc: 'La clip parte brevissima e si sblocca a step (1s → 2s → 4s → 8s → 15s) con punti a scalare',
    suggestedScoringModes: ['standard'],
    badgeText: '1s→15s',
  },
  {
    id: 'one_shot',
    label: 'Colpo Secco',
    emoji: '🎯',
    shortDesc: 'Al primo errore il round finisce subito: nessuna seconda chance!',
    suggestedScoringModes: ['penalty', 'first_try'],
  },
  {
    id: 'chorus_rush',
    label: 'Solo Ritornello',
    emoji: '🔥',
    shortDesc: 'Il brano parte direttamente dal minutaggio del ritornello impostato in scaletta',
    suggestedScoringModes: ['speed_bonus', 'streak'],
  },
  {
    id: 'roulette',
    label: 'Roulette (Caos)',
    emoji: '🎲',
    shortDesc: 'Ogni round applica a sorpresa velocità (0.5x–2x), durata clip o bonus punti casuali',
    suggestedScoringModes: ['comeback', 'streak'],
    badgeText: 'Casuale',
  },
  {
    id: 'custom',
    label: 'Personalizzata (Mix)',
    emoji: '🎛️',
    shortDesc: 'Imposta velocità, durata clip e bonus individualmente per ogni singolo brano in scaletta',
    suggestedScoringModes: ['speed_bonus'],
    badgeText: 'Per brano',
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
    playbackRate: 1,
    clipDuration: 15,
    scoringModes: ['standard'],
    basePoints: 100,
  },
  {
    id: 'custom_mix',
    label: 'Mix Personalizzato',
    emoji: '🎛️',
    gameMode: 'custom',
    playbackRate: 1,
    clipDuration: 15,
    scoringModes: ['speed_bonus'],
    basePoints: 100,
  },
  {
    id: 'slow_challenge',
    label: 'Sfida Slow 0.5x',
    emoji: '🐢',
    gameMode: 'classic',
    playbackRate: 0.5,
    clipDuration: 15,
    scoringModes: ['standard'],
    basePoints: 100,
  },
  {
    id: 'turbo_challenge',
    label: 'Sfida Turbo 1.5x',
    emoji: '🚀',
    gameMode: 'classic',
    playbackRate: 1.5,
    clipDuration: 15,
    scoringModes: ['speed_bonus'],
    basePoints: 100,
  },
  {
    id: 'flash_pro',
    label: 'Flash 5s Pro',
    emoji: '💥',
    gameMode: 'one_shot',
    playbackRate: 1,
    clipDuration: 5,
    scoringModes: ['penalty'],
    basePoints: 150,
  },
  {
    id: 'comeback_chaos',
    label: 'Rimonta Folle',
    emoji: '🔥',
    gameMode: 'roulette',
    playbackRate: 1,
    clipDuration: 15,
    scoringModes: ['comeback', 'streak'],
    basePoints: 100,
  },
];

export function normalizeGlobalPlaybackRate(rate?: number): GlobalPlaybackRate {
  if (rate && (GLOBAL_PLAYBACK_RATES as readonly number[]).includes(rate)) {
    return rate as GlobalPlaybackRate;
  }
  return 1;
}

export function normalizeGlobalClipDuration(dur?: number | null): GlobalClipDuration {
  if (dur === null) return null;
  if (typeof dur === 'number' && (GLOBAL_CLIP_DURATIONS as readonly (number | null)[]).includes(dur)) {
    return dur as GlobalClipDuration;
  }
  return 15;
}

export function normalizeGameModeId(mode?: string): GameModeId {
  const valid = new Set<string>(GAME_MODE_OPTIONS.map((o) => o.id));
  if (mode && valid.has(mode)) return mode as GameModeId;
  return 'classic';
}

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

export function getDefaultRoomRules(gameMode: GameModeId = 'classic'): RoomRules {
  const meta = getGameModeMeta(gameMode);
  const scoringModes = normalizeScoringModes(meta.suggestedScoringModes);
  return {
    gameMode,
    scoringMode: scoringModes[0],
    scoringModes,
    basePoints: 100,
    playbackRate: 1,
    clipDuration: 15,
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

export function formatClipDurationLabel(dur: GlobalClipDuration | undefined): string {
  if (dur === null || dur === undefined) return 'Libera';
  return `${dur}s`;
}

/** Generates a fun random surprise combination for Roulette (Caos) rounds */
export function rollRouletteRound(): RouletteRoll {
  const rates: GlobalPlaybackRate[] = [0.5, 1, 1.5, 2];
  const durations: Array<number | undefined> = [5, 10, 15, undefined];
  const multPool: Array<1 | 2 | 3> = [1, 1, 2, 2, 2, 3];

  const playbackRate = rates[Math.floor(Math.random() * rates.length)];
  const durationSeconds = durations[Math.floor(Math.random() * durations.length)];
  let pointsMultiplier = multPool[Math.floor(Math.random() * multPool.length)];

  // Ensure every Roulette round has at least one noticeable chaos twist
  if (playbackRate === 1 && durationSeconds === undefined && pointsMultiplier === 1) {
    pointsMultiplier = 2;
  }

  return { playbackRate, durationSeconds, pointsMultiplier };
}

/**
 * Resolves effective playbackRate, clip durationSeconds, progressive step & pointsMultiplier for a round.
 * Always uses native YouTube IFrame API parameters (`0.5 | 0.75 | 1 | 1.25 | 1.5 | 2`).
 */
export function resolveTrackRoundModifiers(
  track: Pick<Track, 'playbackRate' | 'durationSeconds' | 'pointsMultiplier'> | null | undefined,
  rules: Pick<RoomRules, 'gameMode' | 'playbackRate' | 'clipDuration'>,
  options?: {
    progressiveStepIndex?: number;
    rouletteRoll?: RouletteRoll | null;
  }
): {
  playbackRate: PlaybackRate;
  durationSeconds?: number;
  pointsMultiplier: 1 | 2 | 3;
  progressiveStepIndex?: number;
  progressiveScoreFactor?: number;
  isRoulette?: boolean;
} {
  const globalRate: PlaybackRate = normalizeGlobalPlaybackRate(rules.playbackRate);
  const globalDur: number | undefined =
    rules.clipDuration && rules.clipDuration > 0 ? rules.clipDuration : undefined;
  const trackMult: 1 | 2 | 3 = track?.pointsMultiplier === 3 ? 3 : track?.pointsMultiplier === 2 ? 2 : 1;

  if (rules.gameMode === 'progressive') {
    const stepIdx = Math.max(
      0,
      Math.min(PROGRESSIVE_CLIP_STEPS.length - 1, options?.progressiveStepIndex ?? 0)
    );
    return {
      playbackRate: globalRate,
      durationSeconds: PROGRESSIVE_CLIP_STEPS[stepIdx],
      pointsMultiplier: trackMult,
      progressiveStepIndex: stepIdx,
      progressiveScoreFactor: PROGRESSIVE_SCORE_FACTORS[stepIdx],
    };
  }

  if (rules.gameMode === 'roulette') {
    const roll = options?.rouletteRoll ?? {
      playbackRate: globalRate,
      durationSeconds: globalDur,
      pointsMultiplier: 2 as const,
    };
    return {
      playbackRate: roll.playbackRate,
      durationSeconds: roll.durationSeconds,
      pointsMultiplier: roll.pointsMultiplier,
      isRoulette: true,
    };
  }

  if (rules.gameMode === 'custom') {
    return {
      playbackRate: track?.playbackRate ?? globalRate,
      durationSeconds:
        track?.durationSeconds && track.durationSeconds > 0 ? track.durationSeconds : globalDur,
      pointsMultiplier: trackMult,
    };
  }

  // classic, one_shot, chorus_rush: obey the global selectors!
  return {
    playbackRate: globalRate,
    durationSeconds: globalDur,
    pointsMultiplier: trackMult,
  };
}

/** Assigns a fun Custom Mix across a playlist using native YouTube speed, clip duration & x2/x3 multipliers */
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
  if (active.includes('speed_bonus')) maxPts += base;
  if (active.includes('streak')) maxPts = Math.round(maxPts * 2);
  if (active.includes('first_try')) maxPts += Math.round(base * 0.35);
  if (active.includes('comeback')) maxPts += Math.round(base * 0.5);

  const hasPenalty = active.includes('penalty');
  const minPts = rules.gameMode === 'progressive' ? Math.round(base * PROGRESSIVE_SCORE_FACTORS[4]) : base;
  return {
    minCorrect: minPts,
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
  progressiveScoreFactor?: number;
}): { total: number; breakdown: string } {
  const {
    rules,
    reactionMs,
    streakBefore,
    playerScoreBefore,
    leaderScoreBefore,
    wrongAttemptsThisRound,
    pointsMultiplier = 1,
    progressiveScoreFactor,
  } = params;
  const active = getActiveScoringModes(rules);
  const rawBase = Math.max(10, rules.basePoints || 100);
  const base =
    typeof progressiveScoreFactor === 'number' && progressiveScoreFactor > 0
      ? Math.max(10, Math.round(rawBase * progressiveScoreFactor))
      : rawBase;
  const parts: string[] = [];
  let total = base;

  if (typeof progressiveScoreFactor === 'number' && progressiveScoreFactor < 1) {
    parts.push(`📈${Math.round(progressiveScoreFactor * 100)}%`);
  }

  if (active.includes('speed_bonus')) {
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
  if (active.includes('penalty')) {
    return Math.round(base * 0.5);
  }
  return 0;
}
