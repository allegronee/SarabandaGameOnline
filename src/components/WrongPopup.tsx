export interface WrongPopupInfo {
  playerName?: string;
  playerAvatar?: string;
  playerColor?: string;
  isTimeout?: boolean;
  remainingPlayersCount: number;
}

interface WrongPopupProps {
  variant: 'wrong' | 'all_wrong';
  info?: WrongPopupInfo | null;
  revealedTrack?: { title: string; artist: string } | null;
  onResume?: () => void;
  onNextTrack?: () => void;
  onRevealVideo?: () => void;
}

export function WrongPopup({ variant, onResume, onNextTrack }: WrongPopupProps) {
  const isAllWrong = variant === 'all_wrong';

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex flex-col items-center justify-center gap-6 p-6 text-center">
      <div
        className={`animate-popup-clean font-display font-black uppercase tracking-wider text-red-500 ${
          isAllWrong ? 'text-4xl sm:text-6xl' : 'text-6xl sm:text-8xl'
        }`}
      >
        {isAllWrong ? 'NESSUNO HA INDOVINATO' : 'ERRORE'}
      </div>

      <button
        type="button"
        onClick={isAllWrong ? onNextTrack : onResume}
        className="rounded-xl bg-white/95 hover:bg-white text-slate-950 px-6 py-3 font-extrabold text-sm sm:text-base cursor-pointer transition"
      >
        {isAllWrong ? 'Prossimo brano' : 'Riprendi'}
      </button>
    </div>
  );
}
