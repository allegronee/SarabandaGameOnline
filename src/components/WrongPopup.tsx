import { Play, SkipForward } from 'lucide-react';

export interface WrongPopupInfo {
  playerName?: string;
  playerAvatar?: string;
  playerColor?: string;
  isTimeout?: boolean;
  remainingPlayersCount: number;
}

interface WrongPopupProps {
  variant: 'wrong' | 'all_wrong';
  info: WrongPopupInfo | null;
  revealedTrack?: { title: string; artist: string } | null;
  onResume?: () => void;
  onNextTrack?: () => void;
  onRevealVideo?: () => void;
}

export function WrongPopup({
  variant,
  info,
  revealedTrack,
  onResume,
  onNextTrack,
}: WrongPopupProps) {
  const isAllWrong = variant === 'all_wrong';

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="animate-popup-clean text-center max-w-xl w-full space-y-5 px-6 py-8 rounded-3xl bg-[#0b071c]/90 border border-rose-500/35 shadow-2xl">
        <h2
          className={`font-display font-black uppercase tracking-wider leading-tight text-red-500 drop-shadow-[0_4px_24px_rgba(239,68,68,0.6)] ${
            isAllWrong ? 'text-4xl sm:text-6xl' : 'text-5xl sm:text-7xl'
          }`}
        >
          {isAllWrong ? 'NESSUNO HA INDOVINATO' : 'ERRORE'}
        </h2>

        {!isAllWrong && info?.playerName && (
          <p className="text-sm sm:text-base font-semibold text-white/80">
            {info.isTimeout ? `${info.playerName}: tempo scaduto` : `${info.playerName} ha sbagliato`}
          </p>
        )}

        {isAllWrong && revealedTrack && (
          <div className="space-y-0.5">
            <div className="text-xs uppercase tracking-widest text-white/50 font-semibold">La canzone era</div>
            <div className="font-display text-xl sm:text-2xl font-bold text-white">
              {revealedTrack.title} <span className="text-white/65 font-normal">— {revealedTrack.artist}</span>
            </div>
          </div>
        )}

        <div className="pt-1 flex justify-center">
          {!isAllWrong ? (
            <button
              type="button"
              onClick={onResume}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white hover:bg-white/90 text-slate-950 px-7 py-3.5 font-extrabold text-base shadow-lg cursor-pointer transition"
            >
              <Play className="w-5 h-5 fill-current" /> Riprendi partita
            </button>
          ) : (
            <button
              type="button"
              onClick={onNextTrack}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-white hover:bg-white/90 text-slate-950 px-7 py-3.5 font-extrabold text-base shadow-lg cursor-pointer transition"
            >
              Prossimo brano <SkipForward className="w-5 h-5 fill-current" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
