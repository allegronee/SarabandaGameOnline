import { Crown, Minus, Plus, Trophy, UserX, Wifi, WifiOff } from 'lucide-react';
import type { Player } from '../types/game';

interface ScoreboardProps {
  players: Player[];
  buzzedPlayerId?: string | null;
  lockedPlayerIds?: string[];
  editable?: boolean;
  onAdjustScore?: (playerId: string, delta: number) => void;
  onKick?: (playerId: string) => void;
  compact?: boolean;
}

export function Scoreboard({
  players,
  buzzedPlayerId,
  lockedPlayerIds = [],
  editable = false,
  onAdjustScore,
  onKick,
  compact = false,
}: ScoreboardProps) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  const topScore = sorted[0]?.score ?? 0;

  if (sorted.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.03] p-6 text-center text-white/60">
        <Trophy className="w-8 h-8 mx-auto mb-2 text-amber-400/50" />
        <p className="text-sm font-medium">Nessun concorrente ancora connesso</p>
        <p className="text-xs text-white/40 mt-1">Fai scansionare il QR Code dagli smartphone!</p>
      </div>
    );
  }

  return (
    <div className={compact ? 'space-y-2' : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5'}>
      {sorted.map((p, idx) => {
        const isBuzzed = buzzedPlayerId === p.id;
        const isLocked = lockedPlayerIds.includes(p.id);
        const isLeader = p.score > 0 && p.score === topScore;

        return (
          <div
            key={p.id}
            className={`group relative flex items-center gap-3 rounded-xl border px-3.5 py-2.5 transition-all ${
              isBuzzed
                ? 'border-amber-400 bg-amber-500/20 shadow-lg shadow-amber-500/30 scale-[1.02]'
                : isLocked
                ? 'border-rose-500/30 bg-rose-950/30 opacity-60'
                : 'border-white/10 bg-white/[0.04] hover:border-white/20'
            }`}
          >
            <div className="font-display text-sm font-bold text-white/45 w-5 text-center">
              {isLeader ? <Crown className="w-4 h-4 text-amber-400 mx-auto" /> : `#${idx + 1}`}
            </div>

            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-xl shrink-0 border-2 shadow-md"
              style={{ borderColor: p.color, backgroundColor: `${p.color}26` }}
            >
              {p.avatar}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <span className="font-bold truncate text-sm sm:text-base">{p.name}</span>
                {p.connected ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                )}
              </div>
              <div className="text-[11px] text-white/50 flex items-center gap-2">
                {isBuzzed && <span className="text-amber-300 font-bold uppercase tracking-wider">PRENOTATO!</span>}
                {!isBuzzed && isLocked && <span className="text-rose-300 font-semibold">Bloccato questo turno</span>}
                {!isBuzzed && !isLocked && !p.connected && <span className="text-rose-300">Disconnesso</span>}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {editable && onAdjustScore && (
                <div className="hidden group-hover:flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onAdjustScore(p.id, -50)}
                    className="p-1 rounded bg-white/10 hover:bg-rose-500/40 text-white/80 cursor-pointer"
                    title="-50 punti"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onAdjustScore(p.id, 50)}
                    className="p-1 rounded bg-white/10 hover:bg-emerald-500/40 text-white/80 cursor-pointer"
                    title="+50 punti"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="font-display text-xl font-bold text-amber-300 tabular-nums min-w-[3.2rem] text-right">
                {p.score}
              </div>

              {editable && onKick && (
                <button
                  type="button"
                  onClick={() => onKick(p.id)}
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-500/30 text-white/50 hover:text-rose-200 transition cursor-pointer"
                  title="Rimuovi giocatore"
                >
                  <UserX className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
