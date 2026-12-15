import { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  Home,
  Loader2,
  Lock,
  Radio,
  SkipForward,
  Trophy,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import type { Player, PublicGameState } from '../types/game';
import { ClientPeerManager, type ClientConnectionStatus } from '../net/clientPeer';
import { PLAYER_AVATARS } from '../utils/room';

interface PlayerViewProps {
  initialRoomCode?: string;
  onExitHome: () => void;
}

function getOrCreatePlayerId(): string {
  const key = 'sarabanda_player_id';
  let id = sessionStorage.getItem(key);
  if (!id) {
    id = `pl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    sessionStorage.setItem(key, id);
  }
  return id;
}

function vibrate(pattern: number | number[]) {
  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore
  }
}

export function PlayerView({ initialRoomCode = '', onExitHome }: PlayerViewProps) {
  const [roomCode, setRoomCode] = useState(initialRoomCode.toUpperCase());
  const [name, setName] = useState(() => sessionStorage.getItem('sarabanda_player_name') || '');
  const [avatar, setAvatar] = useState(() => sessionStorage.getItem('sarabanda_player_avatar') || PLAYER_AVATARS[0]);
  const [playerId] = useState(() => getOrCreatePlayerId());

  const [status, setStatus] = useState<ClientConnectionStatus>('idle');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [me, setMe] = useState<Player | null>(null);
  const [gameState, setGameState] = useState<PublicGameState | null>(null);
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const clientRef = useRef<ClientPeerManager | null>(null);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);

  // Request Screen Wake Lock while connected so phone doesn't sleep mid-round
  useEffect(() => {
    if (status !== 'connected') return;
    let cancelled = false;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (nav.wakeLock) {
      nav.wakeLock
        .request('screen')
        .then((sentinel) => {
          if (cancelled) sentinel.release().catch(() => {});
          else wakeLockRef.current = sentinel;
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      wakeLockRef.current?.release().catch(() => {});
      wakeLockRef.current = null;
    };
  }, [status]);

  // Update countdown smoothly when auto-mode answer deadline is active
  useEffect(() => {
    if (!gameState?.answerDeadlineMs) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 100);
    return () => window.clearInterval(timer);
  }, [gameState?.answerDeadlineMs]);

  useEffect(() => {
    return () => {
      clientRef.current?.disconnect();
    };
  }, []);

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = roomCode.trim().toUpperCase();
    const cleanName = name.trim();
    if (!cleanCode || !cleanName) return;

    sessionStorage.setItem('sarabanda_player_name', cleanName);
    sessionStorage.setItem('sarabanda_player_avatar', avatar);

    clientRef.current?.disconnect();
    const client = new ClientPeerManager({
      onStatusChange: (st, msg) => {
        setStatus(st);
        setStatusMsg(msg ?? null);
      },
      onWelcomePlayer: (player, state) => {
        setMe(player);
        setGameState(state);
        vibrate(50);
      },
      onStateUpdate: (state) => {
        setGameState(state);
        const updatedMe = state.players.find((p) => p.id === playerId);
        if (updatedMe) setMe(updatedMe);
      },
      onBuzzAck: (accepted) => {
        if (accepted) {
          vibrate([70, 40, 140]);
        } else {
          vibrate(40);
        }
      },
      onPingUpdate: (rtt) => setRttMs(rtt),
    });

    clientRef.current = client;
    client.connectAsPlayer(cleanCode, playerId, cleanName, avatar);
  };

  const handleBuzzPress = () => {
    if (!gameState || gameState.phase !== 'playing') return;
    if (gameState.lockedPlayerIds.includes(playerId)) return;
    vibrate(35);
    clientRef.current?.sendBuzz(playerId);
  };

  const handleQuizChoice = (choiceId: string) => {
    vibrate(30);
    clientRef.current?.sendQuizAnswer(playerId, choiceId);
  };

  const handlePass7x30 = () => {
    vibrate(25);
    clientRef.current?.send7x30Pass(playerId);
  };

  // === JOIN FORM SCREEN ===
  if (status === 'idle' || status === 'error' || status === 'kicked' || !gameState) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-4">
        <div className="stage-card rounded-3xl p-6 max-w-sm w-full space-y-5 relative">
          <button
            type="button"
            onClick={() => {
              clientRef.current?.disconnect();
              onExitHome();
            }}
            className="absolute top-4 left-4 p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title="Home"
          >
            <Home className="w-4 h-4" />
          </button>

          <div className="text-center pt-2">
            <div className="font-display text-2xl font-extrabold tracking-wider bg-gradient-to-r from-amber-300 via-fuchsia-400 to-cyan-300 bg-clip-text text-transparent">
              BUZZER SARABANDA
            </div>
            <p className="text-xs text-white/65 mt-1">Usa lo smartphone per prenotarti in diretta</p>
          </div>

          <form onSubmit={handleJoin} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Codice Stanza
              </label>
              <input
                type="text"
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.toUpperCase().slice(0, 6))}
                placeholder="ES. K7M2"
                required
                className="w-full rounded-2xl bg-black/45 border border-white/20 px-4 py-3 text-center font-display text-2xl font-bold tracking-[0.25em] text-cyan-200 placeholder:text-white/25 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Il tuo Nome
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 18))}
                placeholder="Es. Uomo Gatto"
                required
                className="w-full rounded-2xl bg-black/45 border border-white/20 px-4 py-3 text-base font-bold text-white placeholder:text-white/30 focus:outline-none focus:border-fuchsia-400"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-white/70 mb-1.5">
                Scegli Avatar
              </label>
              <div className="grid grid-cols-6 gap-2">
                {PLAYER_AVATARS.map((av) => (
                  <button
                    key={av}
                    type="button"
                    onClick={() => setAvatar(av)}
                    className={`h-10 rounded-xl text-xl flex items-center justify-center border transition cursor-pointer ${
                      avatar === av
                        ? 'border-fuchsia-400 bg-fuchsia-500/25 scale-105'
                        : 'border-white/10 bg-white/5 hover:bg-white/15'
                    }`}
                  >
                    {av}
                  </button>
                ))}
              </div>
            </div>

            {statusMsg && (
              <div
                className={`rounded-xl px-3.5 py-2.5 text-xs font-semibold text-center ${
                  status === 'error' || status === 'kicked'
                    ? 'bg-rose-500/20 border border-rose-400/40 text-rose-200'
                    : 'bg-cyan-500/15 border border-cyan-400/30 text-cyan-200'
                }`}
              >
                {statusMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={status === 'connecting' || !roomCode.trim() || !name.trim()}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-fuchsia-600 via-pink-500 to-amber-500 hover:brightness-110 disabled:opacity-45 py-4 text-base font-extrabold shadow-xl shadow-fuchsia-500/30 cursor-pointer transition"
            >
              {status === 'connecting' ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" /> Connessione...
                </>
              ) : (
                <>
                  <Zap className="w-5 h-5 fill-current" /> ENTRA IN STUDIO
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // === CONNECTED GAME SCREEN ===
  const isBuzzedByMe = gameState.phase === 'buzzed' && gameState.buzzedPlayerId === playerId;
  const isBuzzedByOther = gameState.phase === 'buzzed' && !!gameState.buzzedPlayerId && !isBuzzedByMe;
  const buzzedOtherName = gameState.players.find((p) => p.id === gameState.buzzedPlayerId)?.name || 'Un concorrente';
  const isLocked = gameState.lockedPlayerIds.includes(playerId);
  const canBuzz = gameState.phase === 'playing' && !isLocked;

  const is7x30 = gameState.phase.startsWith('7x30_');
  const isFinalist = is7x30 && (!gameState.state7x30?.finalistId || gameState.state7x30.finalistId === playerId);
  const autoAnswerLeftSec =
    gameState.answerDeadlineMs ? Math.max(0, (gameState.answerDeadlineMs - nowMs) / 1000) : null;

  return (
    <div className="min-h-dvh flex flex-col select-none touch-manipulation">
      {/* Compact Top Bar */}
      <header className="px-4 py-3 border-b border-white/10 bg-black/35 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div
            className="w-9 h-9 rounded-full flex items-center justify-center text-xl border-2 shrink-0"
            style={{
              borderColor: me?.color || '#ec4899',
              backgroundColor: `${me?.color || '#ec4899'}26`,
            }}
          >
            {me?.avatar || avatar}
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm truncate">{me?.name || name}</div>
            <div className="flex items-center gap-1.5 text-[11px] text-white/55">
              {status === 'connected' ? (
                <Wifi className="w-3 h-3 text-emerald-400" />
              ) : (
                <WifiOff className="w-3 h-3 text-amber-400 animate-pulse" />
              )}
              <span>Stanza {gameState.roomCode}</span>
              {rttMs !== null && <span>• {rttMs}ms</span>}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="rounded-xl bg-amber-500/15 border border-amber-400/35 px-3 py-1.5 flex items-center gap-1.5">
            <Trophy className="w-3.5 h-3.5 text-amber-400" />
            <span className="font-display font-bold text-amber-300 tabular-nums">{me?.score ?? 0}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              clientRef.current?.disconnect();
              onExitHome();
            }}
            className="p-2 rounded-xl bg-white/8 hover:bg-white/15 cursor-pointer"
            title="Esci"
          >
            <Home className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Mobile Interactive Area */}
      <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 gap-5 max-w-md w-full mx-auto">
        {status === 'reconnecting' && (
          <div className="w-full rounded-xl bg-amber-500/20 border border-amber-400/40 px-4 py-2 text-center text-xs font-bold text-amber-200 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" /> Riconnessione in corso...
          </div>
        )}

        {/* === 7x30 MODE === */}
        {is7x30 && gameState.state7x30 ? (
          <div className="w-full space-y-5 text-center">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 border border-amber-400/40 px-3.5 py-1 text-xs font-extrabold uppercase tracking-widest text-amber-300">
              <Flame className="w-3.5 h-3.5" /> Finale 7x30
            </div>

            <div className="font-display text-5xl font-extrabold tabular-nums text-white neon-gold">
              {(gameState.state7x30.timeRemainingMs / 1000).toFixed(1)}s
            </div>

            {/* 7 Mini Slot Indicators */}
            <div className="flex items-center justify-center gap-2">
              {gameState.state7x30.slots.map((s, i) => (
                <div
                  key={i}
                  className={`w-9 h-9 rounded-xl font-display font-bold text-sm flex items-center justify-center border-2 ${
                    s.status === 'guessed'
                      ? 'border-emerald-400 bg-emerald-500/30 text-emerald-200'
                      : i === gameState.state7x30?.currentSlotIndex && gameState.phase === '7x30_active'
                      ? 'border-amber-400 bg-amber-500/30 text-amber-100 scale-110'
                      : s.status === 'passed'
                      ? 'border-fuchsia-400/50 bg-fuchsia-500/15 text-fuchsia-200'
                      : 'border-white/15 bg-white/5 text-white/40'
                  }`}
                >
                  {s.status === 'guessed' ? '✓' : i + 1}
                </div>
              ))}
            </div>

            {gameState.phase === '7x30_active' && isFinalist && gameState.controlMode === 'auto' && gameState.quizChoices ? (
              <div className="space-y-2.5 pt-2">
                <div className="text-xs font-bold uppercase tracking-widest text-cyan-300">
                  Scegli il titolo velocemente!
                </div>
                {gameState.quizChoices.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleQuizChoice(c.id)}
                    className="w-full text-left rounded-2xl border border-white/20 bg-white/10 active:bg-fuchsia-500/40 active:scale-[0.98] px-4 py-3.5 transition cursor-pointer"
                  >
                    <div className="font-bold text-base leading-tight">{c.label}</div>
                    {c.sublabel && <div className="text-xs text-white/65 mt-0.5">{c.sublabel}</div>}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handlePass7x30}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-fuchsia-600 active:bg-fuchsia-500 py-3.5 text-base font-extrabold cursor-pointer mt-2"
                >
                  <SkipForward className="w-5 h-5" /> PASSO!
                </button>
              </div>
            ) : (
              <div className="stage-card rounded-2xl p-5 text-sm text-white/80">
                {gameState.phase === '7x30_won' && (
                  <span className="font-display text-xl font-bold text-emerald-300">
                    7 SU 7! VITTORIA LEGGENDARIA!
                  </span>
                )}
                {gameState.phase === '7x30_lost' && (
                  <span className="font-display text-lg font-bold text-rose-300">
                    Tempo scaduto! ({gameState.state7x30.guessedCount}/7 indovinate)
                  </span>
                )}
                {gameState.phase === '7x30_ready' && (
                  <span>
                    Finalista: <strong className="text-amber-300">{gameState.state7x30.finalistName}</strong>. Preparati al via!
                  </span>
                )}
                {gameState.phase === '7x30_active' && (
                  <span>
                    {isFinalist
                      ? 'Ascolta la musica e urla titolo e artista — oppure di’ "PASSO!"'
                      : `Fai il tifo per ${gameState.state7x30.finalistName}!`}
                  </span>
                )}
              </div>
            )}
          </div>
        ) : /* === AUTO-MODE QUIZ CHOICES WHEN YOU BUZZED === */
        isBuzzedByMe && gameState.controlMode === 'auto' && gameState.quizChoices ? (
          <div className="w-full space-y-3">
            <div className="text-center space-y-1">
              <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-amber-300">
                TI SEI PRENOTATO! SCEGLI ORA
              </div>
              {autoAnswerLeftSec !== null && (
                <div className="font-display text-3xl font-extrabold text-cyan-300 tabular-nums">
                  {autoAnswerLeftSec.toFixed(1)}s
                </div>
              )}
            </div>

            <div className="space-y-2.5">
              {gameState.quizChoices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleQuizChoice(c.id)}
                  className="w-full text-left rounded-2xl border-2 border-cyan-400/40 bg-indigo-950/70 hover:bg-indigo-900/80 active:scale-[0.98] px-4 py-4 shadow-lg transition cursor-pointer"
                >
                  <div className="font-bold text-base leading-tight text-white">{c.label}</div>
                  {c.sublabel && <div className="text-xs text-cyan-200/75 mt-0.5">{c.sublabel}</div>}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* === CLASSIC GIANT BUZZER === */
          <>
            {/* Status Heading */}
            <div className="text-center space-y-1 min-h-[58px]">
              {gameState.phase === 'lobby' && (
                <>
                  <div className="font-display text-2xl font-bold text-cyan-300">Sei in Studio!</div>
                  <p className="text-xs text-white/65">Attendi che la partita inizi sullo schermo principale...</p>
                </>
              )}
              {gameState.phase === 'ready' && (
                <>
                  <div className="font-display text-2xl font-bold text-white/90">
                    Brano {gameState.trackIndex + 1} / {gameState.totalTracks}
                  </div>
                  <p className="text-xs text-white/65">Tieni il dito pronto... la musica sta per partire!</p>
                </>
              )}
              {gameState.phase === 'playing' && !isLocked && (
                <>
                  <div className="font-display text-2xl font-extrabold text-emerald-300 animate-pulse">
                    ASCOLTA E PRENOTATI!
                  </div>
                  <p className="text-xs text-white/70">Premi il pulsante appena riconosci la canzone!</p>
                </>
              )}
              {gameState.phase === 'playing' && isLocked && (
                <>
                  <div className="font-display text-xl font-bold text-rose-300">TURNO BLOCCATO</div>
                  <p className="text-xs text-white/65">Hai già provato su questo brano. Attendi il prossimo!</p>
                </>
              )}
              {isBuzzedByMe && (
                <>
                  <div className="font-display text-3xl font-extrabold text-amber-300 neon-gold">
                    TOCCA A TE!
                  </div>
                  <p className="text-sm text-white/85 font-semibold">Di’ titolo e artista della canzone!</p>
                </>
              )}
              {isBuzzedByOther && (
                <>
                  <div className="font-display text-2xl font-bold text-amber-200">
                    {buzzedOtherName} si è prenotato!
                  </div>
                  <p className="text-xs text-white/65">Se sbaglia, il buzzer si riapre subito...</p>
                </>
              )}
              {gameState.phase === 'revealed' && gameState.revealedTrack && (
                <div className="stage-card rounded-2xl px-4 py-3 text-center">
                  <div className="text-[10px] font-bold uppercase tracking-widest text-emerald-300">Soluzione</div>
                  <div className="font-display text-xl font-extrabold text-white mt-0.5">
                    {gameState.revealedTrack.title}
                  </div>
                  <div className="text-sm text-amber-300 font-semibold">{gameState.revealedTrack.artist}</div>
                </div>
              )}
            </div>

            {/* THE MASSIVE 3D BUZZER BUTTON */}
            <div className="relative flex items-center justify-center my-2">
              {canBuzz && (
                <div className="absolute inset-0 rounded-full border-4 border-fuchsia-400/70 animate-pulse-ring pointer-events-none" />
              )}

              <button
                type="button"
                disabled={!canBuzz}
                onPointerDown={(e) => {
                  if (canBuzz) {
                    e.preventDefault();
                    handleBuzzPress();
                  }
                }}
                className={`buzzer-3d relative w-64 h-64 sm:w-72 sm:h-72 rounded-full border-8 flex flex-col items-center justify-center gap-2 font-display font-extrabold tracking-wider transition cursor-pointer disabled:cursor-not-allowed ${
                  isBuzzedByMe
                    ? 'border-amber-200 bg-gradient-to-b from-amber-400 via-amber-500 to-orange-600 text-slate-950 scale-105'
                    : isLocked
                    ? 'border-rose-900 bg-gradient-to-b from-rose-900/80 to-slate-950 text-rose-300/70'
                    : canBuzz
                    ? 'border-pink-200 bg-gradient-to-b from-fuchsia-500 via-pink-600 to-rose-700 text-white hover:brightness-110'
                    : 'border-white/15 bg-gradient-to-b from-slate-700/70 to-slate-900/90 text-white/45'
                }`}
              >
                {isBuzzedByMe ? (
                  <>
                    <CheckCircle2 className="w-14 h-14" />
                    <span className="text-2xl">PRIMO!</span>
                  </>
                ) : isLocked ? (
                  <>
                    <Lock className="w-12 h-12" />
                    <span className="text-xl">BLOCCATO</span>
                  </>
                ) : canBuzz ? (
                  <>
                    <Radio className="w-14 h-14" />
                    <span className="text-3xl">BUZZ!</span>
                    <span className="text-xs font-sans font-bold uppercase tracking-widest opacity-85">
                      LA SO!
                    </span>
                  </>
                ) : (
                  <>
                    <Zap className="w-12 h-12 opacity-60" />
                    <span className="text-xl">ATTENDI</span>
                  </>
                )}
              </button>
            </div>

            {gameState.lastOutcome?.message && (
              <div
                className={`w-full rounded-2xl border px-4 py-2.5 text-center text-xs font-bold ${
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
          </>
        )}
      </main>
    </div>
  );
}
