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
        const hasAdminControls = editable && (Boolean(onAdjustScore) || Boolean(onKick));

        return (
          <div
            key={p.id}
            className={`group relative rounded-xl border px-3 py-2.5 transition-all ${
              isBuzzed
                ? 'border-amber-400 bg-amber-500/20 shadow-lg shadow-amber-500/30 scale-[1.01]'
                : isLocked
                ? 'border-rose-500/30 bg-rose-950/30 opacity-65'
                : 'border-white/10 bg-white/[0.04] hover:border-white/20'
            }`}
          >
            {/* Primary Row: Rank + Avatar + Full Uncropped Name + Score */}
            <div className="flex items-center gap-2.5">
              <div className="font-display text-xs font-bold text-white/45 w-5 text-center shrink-0">
                {isLeader ? <Crown className="w-4 h-4 text-amber-400 mx-auto" /> : `#${idx + 1}`}
              </div>

              <div
                className="w-9 h-9 rounded-full flex items-center justify-center text-lg shrink-0 border-2 shadow-md"
                style={{ borderColor: p.color, backgroundColor: `${p.color}26` }}
              >
                {p.avatar}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-1.5">
                  <span className="font-bold text-sm sm:text-[15px] leading-snug break-words text-white">
                    {p.name}
                  </span>
                  <span className="mt-1 shrink-0" title={p.connected ? 'Connesso' : 'Disconnesso'}>
                    {p.connected ? (
                      <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <WifiOff className="w-3.5 h-3.5 text-rose-400" />
                    )}
                  </span>
                </div>
                {(isBuzzed || isLocked || !p.connected) && (
                  <div className="text-[11px] text-white/50 flex items-center gap-2 mt-0.5">
                    {isBuzzed && <span className="text-amber-300 font-bold uppercase tracking-wider">PRENOTATO!</span>}
                    {!isBuzzed && isLocked && <span className="text-rose-300 font-semibold">Bloccato questo turno</span>}
                    {!isBuzzed && !isLocked && !p.connected && <span className="text-rose-300">Disconnesso</span>}
                  </div>
                )}
              </div>

              <div className="font-display text-lg sm:text-xl font-bold text-amber-300 tabular-nums shrink-0 text-right pl-1">
                {p.score}
              </div>
            </div>

            {/* Admin Controls on Dedicated Compact Row (never squishes the player's name!) */}
            {hasAdminControls && (
              <div className="hidden group-hover:flex group-focus-within:flex items-center justify-end gap-1.5 mt-2 pt-2 border-t border-white/10">
                {onAdjustScore && (
                  <>
                    <button
                      type="button"
                      onClick={() => onAdjustScore(p.id, -50)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/10 hover:bg-rose-500/40 text-[11px] font-bold text-white/85 cursor-pointer"
                      title="Togli 50 punti"
                    >
                      <Minus className="w-3 h-3" /> 50
                    </button>
                    <button
                      type="button"
                      onClick={() => onAdjustScore(p.id, 50)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-white/10 hover:bg-emerald-500/40 text-[11px] font-bold text-white/85 cursor-pointer"
                      title="Aggiungi 50 punti"
                    >
                      <Plus className="w-3 h-3" /> 50
                    </button>
                  </>
                )}
                {onKick && (
                  <button
                    type="button"
                    onClick={() => onKick(p.id)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 hover:bg-rose-500/35 text-[11px] font-bold text-rose-200 cursor-pointer ml-1"
                    title="Rimuovi giocatore dalla stanza"
                  >
                    <UserX className="w-3 h-3" /> Rimuovi
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
