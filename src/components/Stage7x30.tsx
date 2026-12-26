import { CheckCircle2, Flame, Loader2, Maximize2, Minimize2, Play, RotateCcw, SkipForward, Trophy, XCircle } from 'lucide-react';
import type { ControlMode, GamePhase, Slot7x30 } from '../types/game';
import type { AudioEngine } from '../audio/AudioEngine';
import { Equalizer } from './Equalizer';

interface Stage7x30Props {
  phase: GamePhase;
  controlMode: ControlMode;
  finalistName: string;
  timeRemainingMs: number;
  isBuffering: boolean;
  isAudioPlaying: boolean;
  slots: Slot7x30[];
  currentSlotIndex: number;
  engine: AudioEngine;
  showSecretTitles: boolean;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  onStart: () => void;
  onCorrect: () => void;
  onPass: () => void;
  onExit: () => void;
}

export function Stage7x30({
  phase,
  controlMode,
  finalistName,
  timeRemainingMs,
  isBuffering,
  isAudioPlaying,
  slots,
  currentSlotIndex,
  engine,
  showSecretTitles,
  isFullscreen = false,
  onToggleFullscreen,
  onStart,
  onCorrect,
  onPass,
  onExit,
}: Stage7x30Props) {
  const seconds = Math.max(0, timeRemainingMs / 1000);
  const urgent = phase === '7x30_active' && seconds <= 10;
  const guessedCount = slots.filter((s) => s.status === 'guessed').length;
  const activeSlot = slots[currentSlotIndex];
  const pct = Math.min(100, Math.max(0, (timeRemainingMs / 30000) * 100));

  return (
    <div className="stage-card rounded-3xl p-4 sm:p-6 xl:p-8 flex flex-col gap-4 sm:gap-5 relative overflow-hidden">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-amber-500/20 border border-amber-400/40 px-3 py-1 text-xs font-bold uppercase tracking-widest text-amber-300">
            <Flame className="w-3.5 h-3.5" /> Finale Leggendaria
          </div>
          <h2 className="font-display text-3xl sm:text-4xl font-bold mt-1.5 neon-gold text-amber-300">
            SFIDA FINALE 7x30
          </h2>
          <p className="text-sm text-white/75 mt-0.5">
            Finalista al microfono: <span className="font-bold text-white">{finalistName}</span> • 7 brani in 30 secondi!
          </p>
        </div>

        {/* Big Countdown Clock & Fullscreen Toggle */}
        <div className="flex items-center gap-3">
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="p-2.5 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 text-white/85 hover:text-white cursor-pointer transition"
              title={isFullscreen ? 'Esci da schermo intero [F]' : 'Schermo intero [F]'}
            >
              {isFullscreen ? <Minimize2 className="w-5 h-5" /> : <Maximize2 className="w-5 h-5" />}
            </button>
          )}
          <div
            className={`relative rounded-2xl border-2 px-6 py-3 text-center transition-all ${
              phase === '7x30_won'
                ? 'border-emerald-400 bg-emerald-500/20'
                : phase === '7x30_lost'
                ? 'border-rose-500 bg-rose-500/20'
                : urgent
                ? 'border-rose-500 bg-rose-500/20 animate-pulse shadow-lg shadow-rose-500/40'
                : 'border-cyan-400/50 bg-cyan-500/10'
            }`}
          >
            <div className="text-[11px] uppercase tracking-widest text-white/60 font-semibold">Tempo</div>
            <div
              className={`font-display font-bold tabular-nums ${
                isFullscreen ? 'text-5xl sm:text-7xl' : 'text-4xl sm:text-5xl'
              } ${
                urgent ? 'text-rose-300' : phase === '7x30_won' ? 'text-emerald-300' : 'text-white'
              }`}
            >
              {seconds.toFixed(1)}s
            </div>
            {isBuffering && phase === '7x30_active' && (
              <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <Loader2 className="w-3 h-3 animate-spin" /> Buffering (tempo in pausa)
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Timer Bar */}
      <div className="w-full h-3 rounded-full bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-all duration-100 rounded-full ${
            urgent ? 'bg-gradient-to-r from-rose-600 to-amber-400' : 'bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-amber-400'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* 7 Song Slots Grid */}
      <div
        className={`grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3 ${
          isFullscreen ? 'xl:grid-cols-7' : '2xl:grid-cols-7'
        }`}
      >
        {slots.map((slot, idx) => {
          const isCurrent = phase === '7x30_active' && idx === currentSlotIndex;
          const isGuessed = slot.status === 'guessed';
          const isPassed = slot.status === 'passed';
          const revealInfo = isGuessed || phase === '7x30_won' || phase === '7x30_lost' || showSecretTitles;

          return (
            <div
              key={`${slot.trackId}-${idx}`}
              className={`relative rounded-2xl border-2 p-3 flex flex-col justify-between min-h-[116px] transition-all ${
                isGuessed
                  ? 'border-emerald-400 bg-emerald-500/20 shadow-lg shadow-emerald-500/20'
                  : isCurrent
                  ? 'border-amber-400 bg-amber-500/20 scale-[1.04] shadow-xl shadow-amber-500/30'
                  : isPassed
                  ? 'border-fuchsia-400/50 bg-fuchsia-500/10'
                  : 'border-white/15 bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-lg font-bold text-white/80">#{idx + 1}</span>
                {isGuessed && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
                {isCurrent && !isGuessed && (
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-amber-400 text-slate-950">
                    IN ONDA
                  </span>
                )}
                {isPassed && !isCurrent && (
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-fuchsia-500/30 text-fuchsia-200">
                    PASSO
                  </span>
                )}
              </div>

              <div className="mt-2">
                {revealInfo ? (
                  <>
                    <div className="font-bold text-xs sm:text-sm leading-tight line-clamp-2 text-white">
                      {slot.title}
                    </div>
                    <div className="text-[11px] text-white/65 truncate mt-0.5">{slot.artist}</div>
                  </>
                ) : (
                  <div className="text-center py-2 font-display text-2xl font-bold text-white/25">?</div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Equalizer / Result Banner */}
      {phase === '7x30_won' ? (
        <div className="rounded-2xl border border-emerald-400/60 bg-gradient-to-r from-emerald-600/30 via-amber-500/25 to-emerald-600/30 p-6 text-center">
          <Trophy className="w-12 h-12 text-amber-300 mx-auto mb-2" />
          <div className="font-display text-3xl sm:text-4xl font-extrabold text-amber-300 neon-gold">
            CAMPIONE DI SONGUESS! 7 SU 7!
          </div>
          <p className="text-white/85 mt-1">
            {finalistName} ha completato il 7x30 con ancora <span className="font-bold">{seconds.toFixed(1)}s</span> sul cronometro! (+500 punti)
          </p>
        </div>
      ) : phase === '7x30_lost' ? (
        <div className="rounded-2xl border border-rose-500/50 bg-rose-950/40 p-6 text-center">
          <XCircle className="w-12 h-12 text-rose-400 mx-auto mb-2" />
          <div className="font-display text-3xl font-extrabold text-rose-300">TEMPO SCADUTO!</div>
          <p className="text-white/80 mt-1">
            {finalistName} ha indovinato <span className="font-bold text-amber-300">{guessedCount} brani su 7</span>! (+{guessedCount * 50} punti)
          </p>
        </div>
      ) : (
        <div
          className={`rounded-2xl bg-black/35 border border-white/10 p-3 flex flex-col justify-center ${
            isFullscreen ? 'h-[clamp(130px,22vh,240px)]' : 'h-[clamp(92px,15vh,150px)]'
          }`}
        >
          <Equalizer engine={engine} isPlaying={isAudioPlaying} isBuffering={isBuffering} />
        </div>
      )}

      {/* Action Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        {phase === '7x30_ready' && (
          <button
            type="button"
            onClick={onStart}
            className="flex-1 min-w-[220px] inline-flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-amber-500 via-pink-500 to-fuchsia-600 hover:brightness-110 px-6 py-4 text-lg font-extrabold shadow-xl shadow-pink-500/30 cursor-pointer transition"
          >
            <Play className="w-6 h-6 fill-current" /> VIA AL 7x30! (30 SECONDI)
          </button>
        )}

        {phase === '7x30_active' && (
          <div className="flex-1 flex flex-wrap items-center gap-3">
            {controlMode === 'host' ? (
              <>
                <button
                  type="button"
                  onClick={onCorrect}
                  className="flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-6 py-4 text-lg font-extrabold shadow-lg shadow-emerald-500/30 cursor-pointer transition"
                >
                  <CheckCircle2 className="w-6 h-6" /> INDOVINATA! [Invio]
                </button>
                <button
                  type="button"
                  onClick={onPass}
                  className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 rounded-2xl bg-fuchsia-600 hover:bg-fuchsia-500 text-white px-6 py-4 text-lg font-extrabold shadow-lg shadow-fuchsia-500/30 cursor-pointer transition"
                >
                  <SkipForward className="w-6 h-6" /> PASSO! [Spazio / P]
                </button>
              </>
            ) : (
              <div className="flex-1 rounded-2xl border border-cyan-400/40 bg-cyan-500/10 px-5 py-3.5 text-center text-sm text-cyan-200">
                Modalità Automatica attiva: <strong>{finalistName}</strong> sta rispondendo direttamente dal proprio smartphone!
                {activeSlot && <span className="block text-xs text-white/50 mt-0.5">Brano corrente #{currentSlotIndex + 1} di 7</span>}
              </div>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 hover:bg-white/15 px-4 py-3 text-sm font-semibold cursor-pointer transition"
        >
          <RotateCcw className="w-4 h-4" /> Torna al Palco
        </button>
      </div>
    </div>
  );
}
