import {
  CheckCircle2,
  Clock,
  Flame,
  Loader2,
  Lock,
  Radio,
  SkipForward,
  Timer,
  Trophy,
  Tv,
  Users,
  XCircle,
  Zap,
} from 'lucide-react';
import { PROGRESSIVE_CLIP_STEPS, type PublicGameState } from '../types/game';
import { formatScoringComboLabel, getGameModeMeta } from '../utils/gameModes';
import { PlayerAvatar } from './PlayerAvatar';
import { Scoreboard } from './Scoreboard';

interface PlayerStageMirrorProps {
  gameState: PublicGameState;
  playerId: string;
  nowMs: number;
  canBuzz: boolean;
  isBuzzedByMe: boolean;
  isLocked: boolean;
  isFinalist: boolean;
  onBuzz: () => void;
  onQuizChoice: (choiceId: string) => void;
  onPass7x30: () => void;
}

const EQ_BARS = [0.45, 0.85, 0.6, 1, 0.72, 0.92, 0.5, 0.88, 0.65, 0.96, 0.55, 0.82, 0.7, 0.94, 0.48, 0.78];

export function PlayerStageMirror({
  gameState,
  nowMs,
  canBuzz,
  isBuzzedByMe,
  isLocked,
  isFinalist,
  onBuzz,
  onQuizChoice,
  onPass7x30,
}: PlayerStageMirrorProps) {
  const buzzedPlayer = gameState.players.find((p) => p.id === gameState.buzzedPlayerId) ?? null;
  const is7x30 = gameState.phase.startsWith('7x30_');
  const autoAnswerLeftSec = gameState.answerDeadlineMs
    ? Math.max(0, (gameState.answerDeadlineMs - nowMs) / 1000)
    : null;
  const blitzLeftSec = gameState.blitzDeadlineMs
    ? Math.max(0, (gameState.blitzDeadlineMs - nowMs) / 1000)
    : null;
  const gameModeMeta = getGameModeMeta(gameState.rules?.gameMode ?? 'classic');
  const scoringComboText = formatScoringComboLabel(
    gameState.rules ?? { scoringMode: 'standard', scoringModes: ['standard'] }
  );

  return (
    <div className="w-full max-w-[2200px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-4 xl:gap-6 items-start">
      {/* Main Mirrored Studio Stage + Docked Buzzer */}
      <div className="lg:col-span-8 xl:col-span-9 space-y-4">
        <div className="stage-card rounded-3xl p-4 sm:p-5 lg:p-6 space-y-3.5 sm:space-y-4">
          {/* Stage Top Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-fuchsia-500/20 border border-fuchsia-400/40 px-3 py-1 text-xs font-bold text-fuchsia-200">
                <Tv className="w-3.5 h-3.5" />
                {gameState.phase === 'lobby'
                  ? 'Lobby'
                  : is7x30
                  ? 'Finale 7x30'
                  : `Brano ${gameState.totalTracks > 0 ? gameState.trackIndex + 1 : 0} / ${gameState.totalTracks}`}
              </span>
              <span className="rounded-full bg-white/8 border border-white/10 px-2.5 py-1 text-[11px] font-semibold text-white/75">
                {gameModeMeta.emoji} {gameModeMeta.label} • {scoringComboText}
              </span>
              {gameState.activeRound?.isRoulette && (
                <span className="rounded-full bg-fuchsia-500/25 border border-fuchsia-400/55 px-2.5 py-0.5 text-[11px] font-extrabold text-fuchsia-100">
                  🎲 Roulette
                </span>
              )}
              {gameState.activeRound && gameState.activeRound.pointsMultiplier > 1 && (
                <span className="rounded-full bg-amber-400 text-slate-950 px-2.5 py-0.5 text-[11px] font-black uppercase">
                  ⚡ PUNTI x{gameState.activeRound.pointsMultiplier}!
                </span>
              )}
              {gameState.activeRound && gameState.activeRound.playbackRate !== 1 && (
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
                    gameState.activeRound.playbackRate < 1
                      ? 'bg-violet-500/25 border-violet-400/55 text-violet-100'
                      : 'bg-pink-500/20 border-pink-400/50 text-pink-200'
                  }`}
                >
                  {gameState.activeRound.playbackRate < 1 ? '🐢' : '🚀'} {gameState.activeRound.playbackRate}x
                </span>
              )}
              {gameState.activeRound?.durationSeconds && (
                <span className="rounded-full bg-cyan-500/20 border border-cyan-400/45 px-2.5 py-0.5 text-[11px] font-extrabold text-cyan-200">
                  {gameState.rules?.gameMode === 'progressive'
                    ? `📈 Step ${(gameState.activeRound.progressiveStepIndex ?? 0) + 1}/${PROGRESSIVE_CLIP_STEPS.length} • ${gameState.activeRound.durationSeconds}s`
                    : `⏱️ Clip ${gameState.activeRound.durationSeconds}s`}
                </span>
              )}
            </div>

            {blitzLeftSec !== null && gameState.phase === 'playing' && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-display text-sm font-extrabold tabular-nums ${
                  blitzLeftSec <= 5
                    ? 'bg-rose-500/25 border-rose-400 text-rose-200 animate-pulse'
                    : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                }`}
              >
                <Clock className="w-3.5 h-3.5" /> {blitzLeftSec.toFixed(1)}s
              </span>
            )}
          </div>

          {/* ZERO YouTube player / ZERO song audio on Player smartphones (audio exclusively from Regia!) */}

          {/* === 7x30 MIRRORED BOARD === */}
          {is7x30 && gameState.state7x30 ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#060417] border border-white/15 p-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-widest text-amber-300">
                    <Flame className="w-4 h-4" /> Sfida Finale 7x30
                  </div>
                  <div className="text-sm text-white/75 mt-0.5">
                    Finalista: <strong className="text-white">{gameState.state7x30.finalistName}</strong>
                  </div>
                </div>
                <div className="font-display text-4xl sm:text-5xl font-extrabold tabular-nums text-white neon-gold">
                  {(gameState.state7x30.timeRemainingMs / 1000).toFixed(1)}s
                </div>
              </div>

              <div className="w-full h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-fuchsia-500 to-amber-400 transition-all duration-100"
                  style={{ width: `${Math.min(100, Math.max(0, (gameState.state7x30.timeRemainingMs / 30000) * 100))}%` }}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-2">
                {gameState.state7x30.slots.map((s, i) => {
                  const isCurrent = gameState.phase === '7x30_active' && i === gameState.state7x30?.currentSlotIndex;
                  return (
                    <div
                      key={i}
                      className={`rounded-xl border-2 p-2.5 min-h-[84px] flex flex-col justify-between transition ${
                        s.status === 'guessed'
                          ? 'border-emerald-400 bg-emerald-500/20'
                          : isCurrent
                          ? 'border-amber-400 bg-amber-500/20 scale-[1.03]'
                          : s.status === 'passed'
                          ? 'border-fuchsia-400/50 bg-fuchsia-500/15'
                          : 'border-white/15 bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-display font-bold text-white/75">
                        <span>#{i + 1}</span>
                        {s.status === 'guessed' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                      </div>
                      {s.revealedTitle ? (
                        <div className="mt-1">
                          <div className="text-[11px] font-bold text-white leading-tight line-clamp-2">
                            {s.revealedTitle}
                          </div>
                          {s.revealedArtist && (
                            <div className="text-[10px] text-white/60 truncate">{s.revealedArtist}</div>
                          )}
                        </div>
                      ) : (
                        <div className="text-center font-display text-xl font-bold text-white/25">?</div>
                      )}
                    </div>
                  );
                })}
              </div>

              {gameState.phase === '7x30_won' && (
                <div className="rounded-2xl border border-emerald-400/50 bg-emerald-500/15 p-4 text-center">
                  <Trophy className="w-8 h-8 text-amber-300 mx-auto mb-1" />
                  <div className="font-display text-2xl font-extrabold text-amber-300">7 SU 7! VITTORIA!</div>
                </div>
              )}
              {gameState.phase === '7x30_lost' && (
                <div className="rounded-2xl border border-rose-400/50 bg-rose-950/40 p-4 text-center">
                  <XCircle className="w-8 h-8 text-rose-400 mx-auto mb-1" />
                  <div className="font-display text-xl font-extrabold text-rose-300">
                    Tempo scaduto ({gameState.state7x30.guessedCount}/7)
                  </div>
                </div>
              )}

              {gameState.phase === '7x30_active' && isFinalist && gameState.controlMode === 'auto' && gameState.quizChoices && (
                <div className="space-y-2 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {gameState.quizChoices.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onQuizChoice(c.id)}
                        className="text-left rounded-xl border border-white/20 bg-white/10 active:bg-fuchsia-500/40 px-3.5 py-3 transition cursor-pointer"
                      >
                        <div className="font-bold text-sm leading-tight">{c.label}</div>
                        {c.sublabel && <div className="text-xs text-white/65 mt-0.5">{c.sublabel}</div>}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={onPass7x30}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-fuchsia-600 active:bg-fuchsia-500 py-3 text-sm font-extrabold cursor-pointer"
                  >
                    <SkipForward className="w-4 h-4" /> PASSO!
                  </button>
                </div>
              )}
            </div>
          ) : (
            /* === MAIN TV VIEWPORT MIRROR === */
            <>
              <div className="relative rounded-2xl border border-white/15 bg-[#060417] overflow-hidden min-h-[clamp(230px,44vh,580px)] p-4 sm:p-6 flex flex-col items-center justify-between text-center">
                {/* Top Status Pill */}
                <div className="flex items-center gap-2">
                  {gameState.isAudioBuffering && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/25 border border-amber-400/50 px-3 py-1 text-xs font-bold text-amber-200">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" /> Caricamento audio...
                    </span>
                  )}
                  {!gameState.isAudioBuffering && gameState.phase === 'playing' && (
                    <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-1 text-xs font-extrabold uppercase tracking-widest text-emerald-300">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" /> BUZZER APERTI!
                    </span>
                  )}
                  {gameState.phase === 'ready' && (
                    <span className="rounded-full bg-white/10 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-white/70">
                      Pronto — in attesa del Play
                    </span>
                  )}
                  {gameState.phase === 'lobby' && (
                    <span className="rounded-full bg-cyan-500/20 border border-cyan-400/40 px-3.5 py-1 text-xs font-bold uppercase tracking-widest text-cyan-200">
                      In attesa dell’inizio partita
                    </span>
                  )}
                </div>

                {/* Center Focal Display */}
                <div className="flex-1 w-full flex flex-col items-center justify-center py-4">
                  {gameState.phase === 'wrong_pause' ? (
                    <div className="animate-popup-clean font-display text-5xl sm:text-6xl font-black uppercase tracking-wider text-red-500">
                      ERRORE
                    </div>
                  ) : gameState.phase === 'all_wrong' ? (
                    <div className="animate-popup-clean font-display text-3xl sm:text-5xl font-black uppercase tracking-wider text-red-500">
                      NESSUNO HA INDOVINATO
                    </div>
                  ) : gameState.phase === 'buzzed' && buzzedPlayer ? (
                    <div className="flex flex-col items-center gap-2.5">
                      <div
                        className="rounded-full shadow-2xl"
                        style={{ boxShadow: `0 0 36px ${buzzedPlayer.color}88` }}
                      >
                        <PlayerAvatar
                          avatar={buzzedPlayer.avatar}
                          name={buzzedPlayer.name}
                          color={buzzedPlayer.color}
                          className="w-20 h-20 text-4xl border-4"
                        />
                      </div>
                      <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-amber-300">
                        {isBuzzedByMe ? 'TOCCA A TE!' : 'SI È PRENOTATO'}
                      </div>
                      <div className="font-display text-3xl sm:text-4xl font-extrabold text-white neon-gold">
                        {buzzedPlayer.name}
                      </div>
                      {gameState.buzzedReactionMs !== null && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-cyan-500/20 border border-cyan-400/45 px-3 py-0.5 font-display text-xs font-extrabold text-cyan-200 tabular-nums">
                          <Timer className="w-3.5 h-3.5 text-amber-300" />
                          {gameState.buzzedReactionMs.toLocaleString('it-IT')} ms
                        </span>
                      )}
                    </div>
                  ) : gameState.phase === 'revealed' && gameState.revealedTrack ? (
                    <div className="flex flex-col sm:flex-row items-center gap-4 max-w-lg w-full justify-center">
                      {gameState.revealedTrack.youtubeId && (
                        <img
                          src={`https://i.ytimg.com/vi/${gameState.revealedTrack.youtubeId}/hqdefault.jpg`}
                          alt={gameState.revealedTrack.title}
                          className="w-36 sm:w-44 aspect-video rounded-xl object-cover border-2 border-fuchsia-400/50 shadow-lg shrink-0"
                        />
                      )}
                      <div className="space-y-1 text-center sm:text-left min-w-0">
                        <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-emerald-300">
                          LA CANZONE ERA
                        </div>
                        <div className="font-display text-2xl sm:text-3xl font-extrabold text-white neon-pink leading-tight">
                          {gameState.revealedTrack.title}
                        </div>
                        <div className="text-base sm:text-lg font-semibold text-amber-300">
                          {gameState.revealedTrack.artist}
                        </div>
                      </div>
                    </div>
                  ) : gameState.phase === 'lobby' ? (
                    <div className="space-y-2 max-w-sm">
                      <div className="font-display text-2xl sm:text-3xl font-extrabold text-white">
                        Stanza <span className="text-cyan-300">{gameState.roomCode}</span>
                      </div>
                      <p className="text-xs text-white/65">
                        {gameModeMeta.emoji} <strong>{gameModeMeta.label}</strong> — {gameModeMeta.shortDesc}
                      </p>
                      <p className="text-xs text-white/60">
                        <strong>{scoringComboText}</strong> ({gameState.rules?.basePoints ?? 100} pt base)
                      </p>
                    </div>
                  ) : (
                    /* Synced Live Equalizer Visual */
                    <div className="flex items-end justify-center gap-1.5 h-28 w-full max-w-md px-4">
                      {EQ_BARS.map((scale, i) => (
                        <div
                          key={i}
                          className={`flex-1 rounded-t-full origin-bottom will-change-transform transition-colors duration-300 ${
                            gameState.isAudioPlaying
                              ? 'bg-gradient-to-t from-fuchsia-600 via-pink-400 to-cyan-300 eq-bar-smooth'
                              : 'bg-white/15'
                          }`}
                          style={{
                            height: gameState.isAudioPlaying ? `${Math.round(scale * 100)}%` : '18%',
                            animationDuration: gameState.isAudioPlaying
                              ? `${1.05 + (i % 5) * 0.22}s`
                              : undefined,
                            animationDelay: gameState.isAudioPlaying ? `${-(i * 0.13).toFixed(2)}s` : undefined,
                          }}
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Bottom subtle status */}
                <div className="text-[11px] text-white/45">
                  Modalità View • Stato palco sincronizzato (audio dalla Regia in studio)
                </div>
              </div>

              {/* Outcome Banner */}
              {gameState.lastOutcome?.message &&
                gameState.phase !== 'wrong_pause' &&
                gameState.phase !== 'all_wrong' && (
                  <div
                    className={`rounded-2xl border px-4 py-2.5 text-center text-xs sm:text-sm font-bold ${
                      gameState.lastOutcome.type === 'correct'
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                        : gameState.lastOutcome.type === 'wrong' || gameState.lastOutcome.type === 'timeout'
                        ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                        : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200'
                    }`}
                  >
                    {gameState.lastOutcome.message}
                  </div>
                )}

              {/* === DOCKED QUIZ CHOICES OR BUZZER BAR === */}
              {gameState.controlMode === 'auto' &&
              gameState.quizChoices &&
              ((gameState.phase === 'playing' && !isLocked) || isBuzzedByMe) ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-extrabold uppercase tracking-wider text-amber-300">
                    <span>{isBuzzedByMe ? 'Scegli la risposta ora!' : '🤖 Quiz Automatico — Scegli subito!'}</span>
                    {autoAnswerLeftSec !== null && isBuzzedByMe && (
                      <span className="font-display text-lg text-cyan-300 tabular-nums">
                        {autoAnswerLeftSec.toFixed(1)}s
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {gameState.quizChoices.map((c, idx) => {
                      const quizColors = [
                        'border-rose-300/60 border-b-rose-800 bg-rose-600 active:bg-rose-500 text-white',
                        'border-blue-300/60 border-b-blue-800 bg-blue-600 active:bg-blue-500 text-white',
                        'border-amber-200/70 border-b-amber-800 bg-amber-500 active:bg-amber-400 text-slate-950',
                        'border-emerald-200/70 border-b-emerald-800 bg-emerald-500 active:bg-emerald-400 text-slate-950',
                      ];
                      const letters = ['A', 'B', 'C', 'D'];
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => onQuizChoice(c.id)}
                          className={`text-left rounded-2xl border-2 border-b-4 active:scale-[0.98] px-4 py-3.5 shadow-lg transition cursor-pointer flex items-center gap-3 ${
                            quizColors[idx % 4]
                          }`}
                        >
                          <span className="w-8 h-8 rounded-xl bg-black/25 font-display text-sm font-black flex items-center justify-center shrink-0">
                            {letters[idx] ?? idx + 1}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-sm sm:text-base leading-tight truncate">{c.label}</div>
                            {c.sublabel && <div className="text-xs opacity-85 mt-0.5 truncate">{c.sublabel}</div>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!canBuzz}
                  onPointerDown={(e) => {
                    if (canBuzz) {
                      e.preventDefault();
                      onBuzz();
                    }
                  }}
                  className={`buzzer-3d w-full py-5 sm:py-6 rounded-2xl border-4 flex items-center justify-center gap-3 font-display font-extrabold tracking-wider transition cursor-pointer disabled:cursor-not-allowed ${
                    isBuzzedByMe
                      ? 'border-amber-200 bg-gradient-to-r from-amber-400 via-amber-500 to-orange-500 text-slate-950'
                      : isLocked
                      ? 'border-rose-900 bg-gradient-to-r from-rose-950 to-slate-950 text-rose-300/70'
                      : canBuzz
                      ? 'border-pink-200 bg-gradient-to-r from-fuchsia-600 via-pink-600 to-rose-600 text-white hover:brightness-110'
                      : 'border-white/15 bg-gradient-to-r from-slate-800/80 to-slate-900/90 text-white/45'
                  }`}
                >
                  {isBuzzedByMe ? (
                    <>
                      <CheckCircle2 className="w-8 h-8" />
                      <span className="text-2xl">TI SEI PRENOTATO!</span>
                    </>
                  ) : isLocked ? (
                    <>
                      <Lock className="w-7 h-7" />
                      <span className="text-xl">TURNO BLOCCATO</span>
                    </>
                  ) : canBuzz ? (
                    <>
                      <Radio className="w-8 h-8 animate-pulse" />
                      <span className="text-2xl sm:text-3xl">BUZZ! LA SO!</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-7 h-7 opacity-60" />
                      <span className="text-xl">ATTENDI LA MUSICA</span>
                    </>
                  )}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Right Column: Live Room Scoreboard */}
      <aside className="lg:col-span-4 xl:col-span-3 stage-card rounded-3xl p-4 sm:p-5 space-y-3 lg:sticky lg:top-[74px]">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-amber-300">
            <Users className="w-4 h-4" /> Classifica Live ({gameState.players.length})
          </h3>
          <span className="text-[11px] text-white/50">
            {gameState.players.filter((p) => p.connected).length} online
          </span>
        </div>
        <div className="lg:max-h-[calc(100dvh-13rem)] lg:overflow-y-auto lg:pr-1">
          <Scoreboard
            players={gameState.players}
            buzzedPlayerId={gameState.buzzedPlayerId}
            lockedPlayerIds={gameState.lockedPlayerIds}
            compact
          />
        </div>
      </aside>
    </div>
  );
}
