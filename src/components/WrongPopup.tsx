import { Eye, Play, SkipForward } from 'lucide-react';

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
  onRevealVideo,
}: WrongPopupProps) {
  const isAllWrong = variant === 'all_wrong';

  return (
    <div className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-4 overflow-hidden">
      {/* Rotating Comic Sunburst Background */}
      <div
        className="pointer-events-none fixed left-1/2 top-1/2 w-[150vmax] h-[150vmax] cartoon-sunburst opacity-80"
        aria-hidden="true"
      />

      {/* Main Cartoon Comic Card */}
      <div
        className={`relative w-full max-w-xl rounded-[2rem] cartoon-card cartoon-halftone animate-cartoon-pop p-6 sm:p-8 text-center ${
          isAllWrong
            ? 'bg-gradient-to-br from-purple-600 via-rose-600 to-amber-500'
            : 'bg-gradient-to-br from-rose-600 via-red-600 to-orange-500'
        }`}
      >
        {/* Floating Comic Stickers */}
        <span
          className="pointer-events-none select-none absolute -top-7 -left-5 text-5xl sm:text-6xl animate-cartoon-float drop-shadow-[4px_4px_0_#12081f]"
          aria-hidden="true"
        >
          {isAllWrong ? '😵' : '💥'}
        </span>
        <span
          className="pointer-events-none select-none absolute -top-7 -right-4 text-5xl sm:text-6xl animate-cartoon-float drop-shadow-[4px_4px_0_#12081f]"
          style={{ animationDelay: '0.45s' }}
          aria-hidden="true"
        >
          {isAllWrong ? '🙈' : '❌'}
        </span>
        <span
          className="pointer-events-none select-none absolute -bottom-6 -left-3 text-4xl sm:text-5xl animate-cartoon-float drop-shadow-[4px_4px_0_#12081f]"
          style={{ animationDelay: '0.8s' }}
          aria-hidden="true"
        >
          {isAllWrong ? '💔' : '😱'}
        </span>
        <span
          className="pointer-events-none select-none absolute -bottom-6 -right-3 text-4xl sm:text-5xl animate-cartoon-float drop-shadow-[4px_4px_0_#12081f]"
          style={{ animationDelay: '1.1s' }}
          aria-hidden="true"
        >
          {isAllWrong ? '💣' : '⚡'}
        </span>

        {/* Comic Ribbon Header */}
        <div className="animate-cartoon-shake">
          <div className="inline-block rounded-2xl bg-yellow-300 border-4 border-[#12081f] px-4 py-1 text-xs sm:text-sm font-black uppercase tracking-[0.2em] text-[#12081f] shadow-[4px_4px_0_#12081f] -rotate-2 mb-3">
            {isAllWrong
              ? 'TUTTI BLOCCATI! ROUND PERSO!'
              : info?.isTimeout
              ? 'TEMPO SCADUTO!'
              : 'AHI AHI AHI!'}
          </div>

          <h2
            className={`font-display font-black uppercase tracking-tight leading-none text-yellow-300 cartoon-title ${
              isAllWrong ? 'text-4xl sm:text-6xl' : 'text-5xl sm:text-7xl'
            }`}
          >
            {isAllWrong ? 'NESSUNO HA INDOVINATO' : '!! SBAGLIATO !!'}
          </h2>
        </div>

        {/* Culprit Comic Speech Bubble */}
        {info?.playerName && (
          <div className="mt-5 inline-flex items-center gap-3 rounded-2xl bg-white border-4 border-[#12081f] px-4 py-2.5 shadow-[5px_5px_0_#12081f] text-[#12081f] rotate-1">
            {info.playerAvatar && (
              <span
                className="w-11 h-11 rounded-full flex items-center justify-center text-2xl border-3 border-[#12081f] shrink-0"
                style={{ backgroundColor: `${info.playerColor || '#ec4899'}35` }}
              >
                {info.playerAvatar}
              </span>
            )}
            <div className="text-left">
              <div className="font-display text-lg sm:text-xl font-black leading-tight">
                {info.playerName}
              </div>
              <div className="text-xs font-extrabold text-rose-700">
                {info.isTimeout
                  ? 'Non ha risposto in tempo!'
                  : isAllWrong
                  ? 'Ha sbagliato anche l’ultimo tentativo!'
                  : 'Turno bloccato per questo brano!'}
              </div>
            </div>
          </div>
        )}

        {/* Remaining players hint OR Revealed track on All Wrong */}
        {isAllWrong && revealedTrack ? (
          <div className="mt-5 rounded-2xl bg-[#12081f]/90 border-4 border-yellow-300 px-5 py-3.5 shadow-[6px_6px_0_#12081f]">
            <div className="text-[11px] font-black uppercase tracking-[0.22em] text-yellow-300">
              LA CANZONE ERA
            </div>
            <div className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-0.5 leading-tight">
              {revealedTrack.title}
            </div>
            <div className="text-base sm:text-lg font-bold text-amber-300">{revealedTrack.artist}</div>
          </div>
        ) : !isAllWrong ? (
          <div className="mt-4 text-sm sm:text-base font-extrabold text-white drop-shadow-[2px_2px_0_#12081f]">
            {info && info.remainingPlayersCount > 0
              ? info.remainingPlayersCount === 1
                ? 'Resta ancora 1 giocatore in gara!'
                : `Restano ancora ${info.remainingPlayersCount} giocatori in gara!`
              : 'Premi il pulsante qui sotto per riprendere la musica!'}
          </div>
        ) : null}

        {/* Big Juicy Cartoon Action Buttons */}
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          {!isAllWrong ? (
            <button
              type="button"
              onClick={onResume}
              className="w-full sm:w-auto min-w-[260px] inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-b from-lime-300 to-emerald-400 hover:brightness-105 text-[#12081f] px-7 py-4 font-display text-xl sm:text-2xl font-black uppercase tracking-wide cartoon-btn cursor-pointer"
            >
              <Play className="w-6 h-6 fill-current" /> RIPRENDI PARTITA
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onNextTrack}
                className="w-full sm:w-auto min-w-[260px] inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-b from-yellow-300 to-amber-400 hover:brightness-105 text-[#12081f] px-7 py-4 font-display text-xl sm:text-2xl font-black uppercase tracking-wide cartoon-btn cursor-pointer"
              >
                PROSSIMO BRANO <SkipForward className="w-6 h-6 fill-current" />
              </button>
              {onRevealVideo && (
                <button
                  type="button"
                  onClick={onRevealVideo}
                  className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-white/95 hover:bg-white text-[#12081f] px-4 py-3.5 text-xs sm:text-sm font-black uppercase cartoon-btn cursor-pointer"
                >
                  <Eye className="w-4 h-4" /> Ascolta brano
                </button>
              )}
            </>
          )}
        </div>

        <div className="mt-3 text-[11px] font-bold uppercase tracking-widest text-white/85 drop-shadow-[1px_1px_0_#12081f]">
          {isAllWrong ? 'Premi Invio o Spazio per passare alla prossima' : 'Premi Spazio o Invio per riprendere'}
        </div>
      </div>
    </div>
  );
}
