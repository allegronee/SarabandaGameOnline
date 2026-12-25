import type { GameModeId, RoomRules, ScoringModeId, Track, TrackPlayStyle } from '../types/game';

export type GameModeCategory = 'standard' | 'audio' | 'challenge' | 'custom';

export interface GameModeOption {
  id: GameModeId;
  category: GameModeCategory;
  label: string;
  emoji: string;
  shortDesc: string;
  suggestedScoringModes: ScoringModeId[];
  /** Optional round time limit in seconds */
  timeLimitSec?: number;
  isInstrumental?: boolean;
  isReverse?: boolean;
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
    shortDesc: 'Regole TV standard: 1 tentativo a giocatore per brano',
    suggestedScoringModes: ['standard'],
  },
  {
    id: 'custom',
    category: 'custom',
    label: 'Personalizzata (Mix)',
    emoji: '🎛️',
    shortDesc: 'Decidi brano per brano: Normale, Punti x2/x3, Strumentale o Reverse!',
    suggestedScoringModes: ['speed_bonus'],
  },
  {
    id: 'instrumental',
    category: 'audio',
    label: 'Strumentale',
    emoji: '🎹',
    shortDesc: 'Il programma rimuove la voce in DSP da qualsiasi canzone YT/MP3 (originale al reveal)',
    suggestedScoringModes: ['first_try'],
    isInstrumental: true,
  },
  {
    id: 'reverse',
    category: 'audio',
    label: 'Reverse',
    emoji: '⏪',
    shortDesc: 'Il programma inverte l’audio in Reverse PCM reale da qualsiasi canzone YT/MP3',
    suggestedScoringModes: ['first_try'],
    isReverse: true,
  },
  {
    id: 'speed',
    category: 'challenge',
    label: 'Lampo (Speed)',
    emoji: '⚡',
    shortDesc: 'Sfida sui riflessi: più sei rapido al buzzer, più punti guadagni',
    suggestedScoringModes: ['speed_bonus'],
  },
  {
    id: 'hardcore',
    category: 'challenge',
    label: 'Hardcore',
    emoji: '💀',
    shortDesc: 'Alta tensione: chi sbaglia perde metà punti base',
    suggestedScoringModes: ['penalty'],
  },
  {
    id: 'blitz',
    category: 'challenge',
    label: 'Blitz 15s',
    emoji: '⏱️',
    shortDesc: 'Solo 15 secondi per riconoscere ogni canzone prima del KO',
    suggestedScoringModes: ['speed_bonus'],
    timeLimitSec: 15,
  },
  {
    id: 'flash',
    category: 'challenge',
    label: 'Flash 5s',
    emoji: '💥',
    shortDesc: 'Sfida estrema: solo 5 secondi di musica per indovinare!',
    suggestedScoringModes: ['speed_bonus', 'first_try'],
    timeLimitSec: 5,
  },
  {
    id: 'one_shot',
    category: 'challenge',
    label: 'Colpo Secco',
    emoji: '🎯',
    shortDesc: 'Al primo errore il round finisce subito: nessuna seconda chance!',
    suggestedScoringModes: ['penalty', 'first_try'],
  },
  {
    id: 'chorus_rush',
    category: 'challenge',
    label: 'Solo Ritornello',
    emoji: '🔥',
    shortDesc: 'Ritmo serrato da 12s partendo dal cuore/ritornello del brano',
    suggestedScoringModes: ['speed_bonus', 'streak'],
    timeLimitSec: 12,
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
    shortDesc: 'Extra fino a +100% se ti prenoti in <2s / <4s / <7s',
    badgeText: 'fino a +100%',
  },
  {
    id: 'streak',
    label: 'Serie (Streak)',
    emoji: '📈',
    shortDesc: '+50% extra per ogni risposta esatta consecutiva',
    badgeText: '+50% / serie',
  },
  {
    id: 'comeback',
    label: 'Rimonta',
    emoji: '🚀',
    shortDesc: '+50% extra se chi indovina non è 1° in classifica',
    badgeText: '+50% underdog',
  },
  {
    id: 'first_try',
    label: 'Primo Colpo',
    emoji: '💎',
    shortDesc: '+35% bonus se indovini al primo tentativo del round',
    badgeText: '+35% 1° tiro',
  },
];

export const QUICK_RULE_PRESETS: QuickRulePreset[] = [
  {
    id: 'tv_classic',
    label: 'Serata TV',
    emoji: '🎵',
    gameMode: 'classic',
    scoringModes: ['standard'],
    basePoints: 100,
  },
  {
    id: 'custom_party',
    label: 'Mix Personalizzato',
    emoji: '🎛️',
    gameMode: 'custom',
    scoringModes: ['speed_bonus', 'comeback'],
    basePoints: 100,
  },
  {
    id: 'pro_challenge',
    label: 'Sfida Pro',
    emoji: '⚡',
    gameMode: 'speed',
    scoringModes: ['speed_bonus', 'penalty', 'streak'],
    basePoints: 100,
  },
  {
    id: 'instrumental_night',
    label: 'Solo Strumentali',
    emoji: '🎹',
    gameMode: 'instrumental',
    scoringModes: ['first_try', 'comeback'],
    basePoints: 100,
  },
  {
    id: 'reverse_madness',
    label: 'Reverse Challenge',
    emoji: '⏪',
    gameMode: 'reverse',
    scoringModes: ['first_try', 'streak'],
    basePoints: 200,
  },
];

export function normalizeScoringModes(modes?: ScoringModeId[] | null, fallback?: ScoringModeId): ScoringModeId[] {
  const validIds = new Set<string>(SCORING_MODE_OPTIONS.map((o) => o.id));
  const raw = Array.isArray(modes) && modes.length > 0 ? modes : fallback ? [fallback] : ['standard'];
  const unique = Array.from(new Set(raw.filter((m): m is ScoringModeId => validIds.has(m))));
  if (unique.length === 0) return ['standard'];
  if (unique.length > 1 && unique.includes('standard')) {
    return unique.filter((m) => m !== 'standard');
  }
  return unique;
}

export function toggleScoringModeInList(current: ScoringModeId[], target: ScoringModeId): ScoringModeId[] {
  const normalized = normalizeScoringModes(current);
  if (target === 'standard') {
    return ['standard'];
  }
  const withoutStandard = normalized.filter((m) => m !== 'standard');
  if (withoutStandard.includes(target)) {
    const next = withoutStandard.filter((m) => m !== target);
    return next.length > 0 ? next : ['standard'];
  }
  return [...withoutStandard, target];
}

export function getActiveScoringModes(rules: Pick<RoomRules, 'scoringMode' | 'scoringModes'>): ScoringModeId[] {
  return normalizeScoringModes(rules.scoringModes, rules.scoringMode);
}

export function getGameModeMeta(id: GameModeId): GameModeOption {
  return GAME_MODE_OPTIONS.find((m) => m.id === id) ?? GAME_MODE_OPTIONS[0];
}

export function getScoringModeMeta(id: ScoringModeId): ScoringModeOption {
  return SCORING_MODE_OPTIONS.find((m) => m.id === id) ?? SCORING_MODE_OPTIONS[0];
}

export function formatScoringComboLabel(rules: Pick<RoomRules, 'scoringMode' | 'scoringModes'>): string {
  const active = getActiveScoringModes(rules);
  return active
    .map((id) => {
      const meta = getScoringModeMeta(id);
      return `${meta.emoji} ${meta.label}`;
    })
    .join(' + ');
}

export function getModeTimeLimitSec(gameMode: GameModeId): number | null {
  const meta = getGameModeMeta(gameMode);
  return typeof meta.timeLimitSec === 'number' && meta.timeLimitSec > 0 ? meta.timeLimitSec : null;
}

/**
 * Resolves the effective play style and points multiplier for a given track without any rule conflicts.
 * - Room modes 'instrumental' / 'reverse' apply globally (unless track explicitly overrides in 'custom').
 * - In 'custom' (or any normal mode where user set per-track overrides), track.playStyle & track.pointsMultiplier apply cleanly.
 */
export function resolveEffectiveTrackRound(
  gameMode: GameModeId,
  track: Pick<Track, 'playStyle' | 'pointsMultiplier'> | null | undefined
): { playStyle: TrackPlayStyle; pointsMultiplier: 1 | 2 | 3 } {
  const mult: 1 | 2 | 3 =
    track?.pointsMultiplier === 3 ? 3 : track?.pointsMultiplier === 2 ? 2 : 1;

  if (gameMode === 'instrumental') {
    return { playStyle: 'instrumental', pointsMultiplier: mult };
  }
  if (gameMode === 'reverse') {
    return { playStyle: 'reverse', pointsMultiplier: mult };
  }
  const style: TrackPlayStyle =
    track?.playStyle === 'instrumental' || track?.playStyle === 'reverse'
      ? track.playStyle
      : 'normal';
  return { playStyle: style, pointsMultiplier: mult };
}

/** Assigns a fun TV-show Custom Mix across a playlist (Normal, Punti x2, Instrumental, Reverse, Finale x2) */
export function buildRandomCustomMix<T extends { playStyle?: TrackPlayStyle; pointsMultiplier?: 1 | 2 | 3 }>(
  tracks: T[]
): T[] {
  if (tracks.length === 0) return tracks;
  const pattern: Array<{ playStyle: TrackPlayStyle; pointsMultiplier: 1 | 2 | 3 }> = [
    { playStyle: 'normal', pointsMultiplier: 1 },
    { playStyle: 'normal', pointsMultiplier: 2 },
    { playStyle: 'instrumental', pointsMultiplier: 1 },
    { playStyle: 'normal', pointsMultiplier: 1 },
    { playStyle: 'reverse', pointsMultiplier: 2 },
    { playStyle: 'normal', pointsMultiplier: 2 },
    { playStyle: 'reverse', pointsMultiplier: 1 },
    { playStyle: 'instrumental', pointsMultiplier: 2 },
  ];

  // Shuffle pattern lightly for freshness while keeping track #1 approachable (Normal) and last track x2
  const shuffled = [...pattern].sort(() => Math.random() - 0.5);

  return tracks.map((t, idx) => {
    if (idx === 0) {
      return { ...t, playStyle: 'normal' as TrackPlayStyle, pointsMultiplier: 1 as const };
    }
    if (idx === tracks.length - 1 && tracks.length >= 3) {
      return {
        ...t,
        playStyle: (Math.random() < 0.35 ? 'reverse' : 'normal') as TrackPlayStyle,
        pointsMultiplier: 2 as const,
      };
    }
    const slot = shuffled[(idx - 1) % shuffled.length];
    return {
      ...t,
      playStyle: slot.playStyle,
      pointsMultiplier: slot.pointsMultiplier,
    };
  });
}

export interface ScoringContext {
  isUnderdog?: boolean;
  isFirstTryOfRound?: boolean;
  pointsMultiplier?: 1 | 2 | 3;
}

export function calculateCorrectPoints(
  rules: RoomRules,
  reactionMs: number | null,
  previousStreak: number,
  context: ScoringContext = {}
): { total: number; bonusLabel?: string } {
  const base = Math.max(25, rules.basePoints || 100);
  const activeModes = new Set(getActiveScoringModes(rules));
  let extra = 0;
  const tags: string[] = [];

  if (activeModes.has('speed_bonus')) {
    if (reactionMs !== null && Number.isFinite(reactionMs)) {
      if (reactionMs < 2000) {
        extra += base;
        tags.push('Lampo +100%');
      } else if (reactionMs < 4000) {
        extra += Math.round(base * 0.5);
        tags.push('Veloce +50%');
      } else if (reactionMs < 7000) {
        extra += Math.round(base * 0.25);
        tags.push('Rapido +25%');
      }
    }
  }

  if (activeModes.has('streak') && previousStreak > 0) {
    const mult = Math.min(5, previousStreak);
    extra += mult * Math.round(base * 0.5);
    tags.push(`Serie x${previousStreak + 1}!`);
  }

  if (activeModes.has('comeback') && context.isUnderdog) {
    extra += Math.round(base * 0.5);
    tags.push('Rimonta +50%');
  }

  if (activeModes.has('first_try') && context.isFirstTryOfRound) {
    extra += Math.round(base * 0.35);
    tags.push('Primo Colpo +35%');
  }

  const trackMult = context.pointsMultiplier === 3 ? 3 : context.pointsMultiplier === 2 ? 2 : 1;
  if (trackMult > 1) {
    tags.unshift(`Punti x${trackMult}!`);
  }

  return {
    total: (base + extra) * trackMult,
    bonusLabel: tags.length > 0 ? tags.join(' • ') : undefined,
  };
}

export function calculateWrongPenalty(rules: RoomRules, pointsMultiplier: 1 | 2 | 3 = 1): number {
  const activeModes = new Set(getActiveScoringModes(rules));
  if (activeModes.has('penalty')) {
    const basePenalty = Math.round(Math.max(25, rules.basePoints || 100) * 0.5);
    return basePenalty * (pointsMultiplier > 1 ? pointsMultiplier : 1);
  }
  return 0;
}

/** Preview string for the redesigned Lobby scoring panel */
export function describeScoringSimulation(rules: RoomRules): {
  minCorrect: number;
  maxCorrect: number;
  wrongPenalty: number;
} {
  const base = Math.max(25, rules.basePoints || 100);
  const active = new Set(getActiveScoringModes(rules));
  let maxExtra = 0;
  if (active.has('speed_bonus')) maxExtra += base;
  if (active.has('streak')) maxExtra += Math.round(base * 0.5);
  if (active.has('comeback')) maxExtra += Math.round(base * 0.5);
  if (active.has('first_try')) maxExtra += Math.round(base * 0.35);
  return {
    minCorrect: base,
    maxCorrect: base + maxExtra,
    wrongPenalty: calculateWrongPenalty(rules),
  };
}
