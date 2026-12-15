import type { GameModeId, RoomRules, ScoringModeId } from '../types/game';

export interface GameModeOption {
  id: GameModeId;
  label: string;
  emoji: string;
  shortDesc: string;
  suggestedScoring: ScoringModeId;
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
    suggestedScoring: 'standard',
  },
  {
    id: 'speed',
    label: 'Lampo (Speed)',
    emoji: '⚡',
    shortDesc: 'Premia i riflessi: più sei rapido al buzzer, più punti guadagni',
    suggestedScoring: 'speed_bonus',
  },
  {
    id: 'hardcore',
    label: 'Hardcore',
    emoji: '💀',
    shortDesc: 'Alta tensione: chi sbaglia perde subito metà dei punti base',
    suggestedScoring: 'penalty',
  },
  {
    id: 'blitz',
    label: 'Blitz 15s',
    emoji: '⏱️',
    shortDesc: 'Solo 15 secondi per riconoscere ogni canzone prima del KO',
    suggestedScoring: 'standard',
  },
];

export const SCORING_MODE_OPTIONS: ScoringModeOption[] = [
  {
    id: 'standard',
    label: 'Standard',
    emoji: '🏆',
    shortDesc: 'Punti fissi per risposta esatta, nessun malus errore',
  },
  {
    id: 'penalty',
    label: 'Rischio (Malus)',
    emoji: '🔥',
    shortDesc: 'Punti esatti + malus -50% se sbagli la risposta',
  },
  {
    id: 'speed_bonus',
    label: 'Bonus Velocità',
    emoji: '⚡',
    shortDesc: 'Fino a x2 punti se ti prenoti nei primi secondi (<2s / <4s / <7s)',
  },
  {
    id: 'streak',
    label: 'Serie (Streak)',
    emoji: '📈',
    shortDesc: '+50% extra per ogni risposta esatta consecutiva',
  },
];

export function getGameModeMeta(id: GameModeId): GameModeOption {
  return GAME_MODE_OPTIONS.find((m) => m.id === id) ?? GAME_MODE_OPTIONS[0];
}

export function getScoringModeMeta(id: ScoringModeId): ScoringModeOption {
  return SCORING_MODE_OPTIONS.find((m) => m.id === id) ?? SCORING_MODE_OPTIONS[0];
}

export function calculateCorrectPoints(
  rules: RoomRules,
  reactionMs: number | null,
  previousStreak: number
): { total: number; bonusLabel?: string } {
  const base = Math.max(25, rules.basePoints || 100);
  let extra = 0;
  const tags: string[] = [];

  if (rules.scoringMode === 'speed_bonus' || rules.gameMode === 'speed') {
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

  if (rules.scoringMode === 'streak' && previousStreak > 0) {
    const mult = Math.min(5, previousStreak);
    extra += mult * Math.round(base * 0.5);
    tags.push(`Serie x${previousStreak + 1}!`);
  }

  return {
    total: base + extra,
    bonusLabel: tags.length > 0 ? tags.join(' • ') : undefined,
  };
}

export function calculateWrongPenalty(rules: RoomRules): number {
  if (rules.scoringMode === 'penalty' || rules.gameMode === 'hardcore') {
    return Math.round(Math.max(25, rules.basePoints || 100) * 0.5);
  }
  return 0;
}
