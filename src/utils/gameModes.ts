import type { GameModeId, RoomRules, ScoringModeId } from '../types/game';

export interface GameModeOption {
  id: GameModeId;
  label: string;
  emoji: string;
  shortDesc: string;
  suggestedScoringModes: ScoringModeId[];
  /** Optional round time limit in seconds (null = unlimited) */
  timeLimitSec?: number;
  /** True when the mode focuses on instrumental / karaoke versions */
  isInstrumental?: boolean;
}

export interface ScoringModeOption {
  id: ScoringModeId;
  label: string;
  emoji: string;
  shortDesc: string;
}

export const GAME_MODE_OPTIONS: GameModeOption[] = [
  {
    id: 'classic',
    label: 'Classica',
    emoji: '🎵',
    shortDesc: 'Regole TV standard: 1 tentativo a giocatore per brano',
    suggestedScoringModes: ['standard'],
  },
  {
    id: 'instrumental',
    label: 'Strumentale',
    emoji: '🎹',
    shortDesc: 'Estrae in automatico la base strumentale senza voce da qualsiasi brano YouTube o MP3!',
    suggestedScoringModes: ['first_try'],
    isInstrumental: true,
  },
  {
    id: 'speed',
    label: 'Lampo (Speed)',
    emoji: '⚡',
    shortDesc: 'Premia i riflessi: più sei rapido al buzzer, più punti guadagni',
    suggestedScoringModes: ['speed_bonus'],
  },
  {
    id: 'hardcore',
    label: 'Hardcore',
    emoji: '💀',
    shortDesc: 'Alta tensione: chi sbaglia perde subito metà dei punti base',
    suggestedScoringModes: ['penalty'],
  },
  {
    id: 'blitz',
    label: 'Blitz 15s',
    emoji: '⏱️',
    shortDesc: 'Solo 15 secondi per riconoscere ogni canzone prima del KO',
    suggestedScoringModes: ['speed_bonus'],
    timeLimitSec: 15,
  },
  {
    id: 'flash',
    label: 'Flash 5s',
    emoji: '💥',
    shortDesc: 'Sfida estrema: solo 5 secondi di musica per indovinare!',
    suggestedScoringModes: ['speed_bonus', 'first_try'],
    timeLimitSec: 5,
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
    shortDesc: 'Punti fissi puliti per risposta esatta, nessun modificatore',
  },
  {
    id: 'penalty',
    label: 'Rischio (Malus)',
    emoji: '🔥',
    shortDesc: 'Malus -50% punti base se sbagli la risposta',
  },
  {
    id: 'speed_bonus',
    label: 'Bonus Velocità',
    emoji: '⚡',
    shortDesc: 'Fino a +100% se ti prenoti nei primi secondi (<2s / <4s / <7s)',
  },
  {
    id: 'streak',
    label: 'Serie (Streak)',
    emoji: '📈',
    shortDesc: '+50% extra per ogni risposta esatta consecutiva',
  },
  {
    id: 'comeback',
    label: 'Rimonta',
    emoji: '🚀',
    shortDesc: '+50% extra se chi indovina insegue e non è 1° in classifica',
  },
  {
    id: 'first_try',
    label: 'Primo Colpo',
    emoji: '💎',
    shortDesc: '+35% bonus se indovini prima che qualcuno sbagli sul brano',
  },
];

export function normalizeScoringModes(modes?: ScoringModeId[] | null, fallback?: ScoringModeId): ScoringModeId[] {
  const validIds = new Set<string>(SCORING_MODE_OPTIONS.map((o) => o.id));
  const raw = Array.isArray(modes) && modes.length > 0 ? modes : fallback ? [fallback] : ['standard'];
  const unique = Array.from(new Set(raw.filter((m): m is ScoringModeId => validIds.has(m))));
  if (unique.length === 0) return ['standard'];
  // If any modifier is active alongside 'standard', drop redundant 'standard'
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
  return active.map((id) => {
    const meta = getScoringModeMeta(id);
    return `${meta.emoji} ${meta.label}`;
  }).join(' + ');
}

export function getModeTimeLimitSec(gameMode: GameModeId): number | null {
  const meta = getGameModeMeta(gameMode);
  return typeof meta.timeLimitSec === 'number' && meta.timeLimitSec > 0 ? meta.timeLimitSec : null;
}

export interface ScoringContext {
  isUnderdog?: boolean;
  isFirstTryOfRound?: boolean;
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

  if (activeModes.has('speed_bonus') || rules.gameMode === 'speed') {
    if (reactionMs !== null && Number.isFinite(reactionMs)) {
      if (reactionMs < 2000) {
        extra += base;
        tags.push('Lampo x2!');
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

  return {
    total: base + extra,
    bonusLabel: tags.length > 0 ? tags.join(' • ') : undefined,
  };
}

export function calculateWrongPenalty(rules: RoomRules): number {
  const activeModes = new Set(getActiveScoringModes(rules));
  if (activeModes.has('penalty') || rules.gameMode === 'hardcore') {
    return Math.round(Math.max(25, rules.basePoints || 100) * 0.5);
  }
  return 0;
}
